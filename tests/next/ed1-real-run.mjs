import { _electron as electron, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

/**
 * ED-1 REAL PRODUCT RUN — the Owner-style flow through the REAL app.
 *
 * Gate: PROMPTER_ED1_REAL=1. The harness explicitly loads the eval config
 * (PROMPTER_LIVE_LLM_CONFIG or the repo gitignored .live-config.tmp.json);
 * the key is seeded into the PRODUCT's own channel (in-app connection
 * storage) and never printed. The connection model is pinned to
 * glm-5.3-flash — the Owner's requirement (§3), NOT the eval file's model.
 *
 * What is real: the production Electron app, the first-move brain deciding
 * delegate_agent, the native-picker permission boundary (substituted with
 * the same folder selection the Owner would make — the one step Playwright
 * cannot do, because dialog.showOpenDialog is an OS dialog), the contract
 * formation, the real OpenCode worker against D:/Code/FluentMai (read-only),
 * the model-propagation identity check, the executive review, mechanical
 * verification, provenance, and the UI.
 *
 *   PROMPTER_ED1_REAL=1 node tests/next/ed1-real-run.mjs
 */

const ROOT = process.cwd();
const WORKSPACE = process.env.PROMPTER_ED1_WORKSPACE?.trim() || "D:/Code/FluentMai";
const REQUIRED_MODEL = "glm-5.3-flash";
const CONFIG_PATH =
  process.env.PROMPTER_LIVE_LLM_CONFIG?.trim() ||
  path.join(ROOT, ".live-config.tmp.json");
const shots = path.join(ROOT, "docs", "next", "screenshots");
const runRoot = path.join(ROOT, ".p0-local", `ed1-real-${Date.now()}`);
const data = path.join(runRoot, "app-data");

const CONNECTION_KEY = "prompter-next.p0.connection";

function git(args) {
  return execFileSync("git", ["-C", WORKSPACE, ...args.split(/\s+/)], {
    encoding: "utf8",
  });
}

const evalConfig = JSON.parse(await fs.readFile(CONFIG_PATH, "utf8"));
if (!evalConfig.apiKey || evalConfig.apiKey.length < 10)
  throw new Error("eval config has no usable key");

await fs.mkdir(runRoot, { recursive: true });
await fs.mkdir(shots, { recursive: true });

// ---- FluentMai baseline (read-only capture).
const baseline = {
  head: git("rev-parse HEAD").trim(),
  porcelain: git("status --porcelain"),
  tracked: git("ls-files").split("\n").filter(Boolean),
  untracked: git("ls-files --others --exclude-standard").split("\n").filter(Boolean).length,
};
if (baseline.porcelain.trim()) throw new Error("FluentMai working tree is not clean; refusing to start.");

const failures = [];
const app = await electron.launch({
  args: [path.join(ROOT, "dist-electron/electron/next-main.js")],
  cwd: ROOT,
  env: {
    ...process.env,
    PROMPTER_NEXT_DATA_DIR: data,
  },
  timeout: 120_000,
});

const result = {
  testedAt: new Date().toISOString(),
  workspace: WORKSPACE,
  connectionModel: REQUIRED_MODEL,
  evalFileModel: evalConfig.model,
  firstMove: null,
  stagesSeen: [],
  gate: null,
  finalStage: null,
  dev: null,
  provenance: null,
  integrity: null,
  screenshots: [],
};

try {
  const page = await app.firstWindow({ timeout: 120_000 });
  page.on("pageerror", (e) => failures.push(`pageerror: ${e.message}`));
  await page.waitForLoadState("domcontentloaded");
  await page.waitForSelector("textarea", { timeout: 120_000 });
  // Seed the REAL connection through the PRODUCT's own storage channel.
  await page.addInitScript(
    ([key, value]) => {
      window.localStorage.setItem(key, value);
    },
    [
      CONNECTION_KEY,
      JSON.stringify({
        enabled: true,
        provider: "openai-compatible",
        model: REQUIRED_MODEL,
        apiKey: evalConfig.apiKey,
        baseURL: evalConfig.baseURL,
      }),
    ],
  );
  await page.goto(page.url(), { waitUntil: "domcontentloaded" });
  await page.waitForSelector("textarea", { timeout: 120_000 });

  // The one substituted step: the OS folder picker. The harness answers it
  // with exactly the folder the Owner designated (§10 boundary is still the
  // product's own dialog call).
  await app.evaluate(
    ({ dialog }, paths) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: paths,
      });
    },
    [WORKSPACE],
  );

  // ---- the Owner sentence.
  await page
    .getByLabel("你想把什么事情办成？", { exact: true })
    .fill("我想把 FluentMai 做得更好。");
  await page.getByRole("button", { name: "开始处理", exact: true }).click();

  // ---- the brain must choose delegation by itself. A slow provider can
  // exceed the product's 30s first-move budget; like a real user, the
  // harness then uses the product's own 重试这一步 affordance — once.
  const delegateCard = page.locator('[data-move="delegate_agent"]');
  try {
    await delegateCard.waitFor({ state: "visible", timeout: 90_000 });
  } catch {
    const retry = page.getByRole("button", { name: "重试这一步" });
    if ((await retry.count()) === 0) throw new Error("no delegate move and no retry affordance");
    result.firstMoveRetry = true;
    await retry.click();
    await delegateCard.waitFor({ state: "visible", timeout: 90_000 });
  }
  result.firstMove = "delegate_agent";
  await page.screenshot({
    path: path.join(shots, "21-delegate-move.png"),
    fullPage: true,
  });
  result.screenshots.push("21-delegate-move.png");

  // ---- executive loop runs; watch the stage transitions.
  const card = page.getByLabel("执行进度", { exact: true });
  await expect(card).toBeVisible({ timeout: 120_000 });
  await expect(
    page.getByText(/已授权文件夹：FluentMai（只读，未改动）/),
  ).toBeVisible({ timeout: 60_000 });

  let lastStage = "";
  const finalStages = new Set(["done", "human-gate", "stopped", "failed", "blocked"]);
  const deadline = Date.now() + 25 * 60_000;
  let sawWorking = false;
  while (Date.now() < deadline) {
    const stage = await card.getAttribute("data-stage");
    if (stage !== lastStage) {
      result.stagesSeen.push({ stage, at: new Date().toISOString() });
      lastStage = stage;
    }
    if (stage === "working") sawWorking = true;
    if (stage === "working" && !result.screenshots.includes("22-delegation-working.png")) {
      await page.screenshot({
        path: path.join(shots, "22-delegation-working.png"),
        fullPage: true,
      });
      result.screenshots.push("22-delegation-working.png");
    }
    if (finalStages.has(stage)) break;
    await page.waitForTimeout(2000);
  }
  assert.ok(
    finalStages.has(lastStage),
    `executive loop did not finish in time (last stage: ${lastStage})`,
  );
  console.error("STAGES:", JSON.stringify(result.stagesSeen));
  if (!sawWorking) console.error("NOTE: working stage not observed (transitions may have been fast)");

  // ---- human gate: answer like the Owner would (record-only in ED-1).
  if (lastStage === "human-gate") {
    const gateText = await card.textContent();
    result.gate = gateText?.slice(0, 600) ?? null;
    await page.screenshot({
      path: path.join(shots, "23-delegation-gate.png"),
      fullPage: true,
    });
    result.screenshots.push("23-delegation-gate.png");
    const gateButtons = card.getByRole("button");
    const labels = await gateButtons.allTextContents();
    const optionLabels = labels.filter((t) => t.trim() && !/停止|收起/.test(t));
    assert.ok(optionLabels.length >= 1, `gate has no option buttons: ${labels.join("|")}`);
    const preferred =
      optionLabels.find((t) => /发布合规|LICENSE|合规/.test(t)) ?? optionLabels[0];
    await gateButtons.filter({ hasText: preferred }).first().click();
    await expect(page.locator('[data-stage="done"]')).toBeVisible({
      timeout: 120_000,
    });
    lastStage = "done";
  }

  const finalCard = await page.getByLabel("执行进度", { exact: true }).textContent();
  result.finalStage = lastStage;
  await page.screenshot({
    path: path.join(shots, "24-delegation-final.png"),
    fullPage: true,
  });
  result.screenshots.push("24-delegation-final.png");

  // ---- read the resolved dev details from the product state itself.
  const devRaw = await page.evaluate(() =>
    window.prompterNext.delegateState(),
  );
  result.dev = devRaw.dev;
  result.gate = devRaw.gate
    ? { question: devRaw.gate.question, answer: devRaw.gateAnswer }
    : result.gate;

  // §3: propagation must be proven, not assumed.
  assert.equal(devRaw.dev.requestedModel, `bigmodel/${REQUIRED_MODEL}`);
  assert.equal(devRaw.dev.actualModel, REQUIRED_MODEL);
  assert.equal(devRaw.dev.actualProvider, "bigmodel");
  assert.equal(
    devRaw.modelVerified,
    true,
    "worker session could not be independently verified",
  );
  assert.ok(
    (devRaw.dev.sessions ?? []).length >= 1,
    "no worker session recorded",
  );
  if (devRaw.review) {
    assert.ok(devRaw.review.summaryForOwner.length > 20);
    result.reviewCounts = devRaw.review.counts;
    result.reviewSummary = devRaw.review.summaryForOwner;
    result.reviewUncertainty = devRaw.review.uncertaintyForOwner;
    result.findings = devRaw.review.findings;
    result.missedAreas = devRaw.review.missedAreas;
  } else {
    failures.push("no executive review reached the UI");
  }

  // ---- provenance on disk: the record must exist and must not contain the key.
  assert.ok(devRaw.dev.provenancePath, "no provenance path in dev details");
  const provRaw = await fs.readFile(devRaw.dev.provenancePath, "utf8");
  assert.ok(!provRaw.includes(evalConfig.apiKey), "PROVENANCE LEAKS THE KEY");
  const prov = JSON.parse(provRaw);
  result.provenance = {
    runId: prov.runId,
    sessionVerification: prov.sessionVerification,
    requestedModel: prov.connection.requestedModel,
    actualWorkerModel: prov.connection.actualWorkerModel,
    endpoint: prov.connection.endpoint,
    workspace: prov.workspace.canonicalPath,
    stages: prov.stages.length,
    workerRuns: prov.workerRuns.length,
    toolCalls: prov.workerRuns.map((r) => r.tools.length),
    toolNames: prov.workerRuns.map((r) =>
      Object.entries(
        r.tools.reduce((acc, t) => ((acc[t.tool] = (acc[t.tool] ?? 0) + 1), acc), {}),
      ).map(([k, v]) => `${k}:${v}`).join(" "),
    ),
    reviews: prov.reviews.length,
    redelegations: prov.redelegations,
    backend: prov.backend,
    ownerWording: prov.ownerWording,
  };
  assert.equal(prov.sessionVerification, "verified");
  assert.equal(prov.connection.actualWorkerModel, REQUIRED_MODEL);

  // ---- FluentMai must be untouched.
  const after = {
    head: git("rev-parse HEAD").trim(),
    porcelain: git("status --porcelain"),
    tracked: git("ls-files").split("\n").filter(Boolean),
    untracked: git("ls-files --others --exclude-standard").split("\n").filter(Boolean).length,
  };
  result.integrity = {
    headUnchanged: after.head === baseline.head,
    porcelainClean: after.porcelain.trim() === "",
    trackedUnchanged:
      baseline.tracked.length === after.tracked.length &&
      baseline.tracked.every((f, i) => f === after.tracked[i]),
    untrackedBefore: baseline.untracked,
    untrackedAfter: after.untracked,
  };
  assert.ok(result.integrity.headUnchanged, "FluentMai HEAD changed");
  assert.ok(result.integrity.porcelainClean, "FluentMai working tree changed");
  assert.ok(result.integrity.trackedUnchanged, "FluentMai tracked files changed");

  // ---- no OpenCode UI, no execution-level question reached the owner:
  // the transcript never shows raw RPC JSON or event dumps.
  const transcript = await page.locator("body").textContent();
  assert.ok(!/"type":\s*"tool_use"/.test(transcript ?? ""), "raw events leaked into UI");
} finally {
  await app.close();
}

result.failures = failures;
result.fluentMaiHead = baseline.head;
console.log(JSON.stringify(result, null, 2));
if (failures.length) {
  console.error("FAILURES:", failures);
  process.exit(1);
}
