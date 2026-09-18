import { _electron as electron, expect } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

/**
 * AR-0 REAL RUN — the first verified reality, end to end on the REAL model.
 *
 * Gate: PROMPTER_AR0_REAL=1. The harness explicitly loads the eval config
 * (PROMPTER_LIVE_LLM_CONFIG or the repo gitignored .live-config.tmp.json);
 * the key is seeded into the PRODUCT's own channel (in-app connection
 * storage) and never printed. The connection model is pinned to
 * glm-5.3-flash — the Owner's requirement (§3), NOT the eval file's model.
 *
 * What is real: the production Electron app, the first-move brain deciding
 * how to enter a greenfield build goal (ask/delegate by itself), the
 * write-capable delegation with the native picker as the authority boundary
 * (the one substituted step: the harness answers the OS dialog with the
 * temp folder), the REAL OpenCode worker writing into a product-initialized
 * git workspace, the model-propagation identity check, the executive
 * review, the mechanical reality probes, the steward's judged completion,
 * and 恢复 verified against the real filesystem.
 *
 *   PROMPTER_AR0_REAL=1 node tests/next/ar0-real-run.mjs
 */

const ROOT = process.cwd();
const REQUIRED_MODEL = "glm-5.3-flash";
const CONFIG_PATH =
  process.env.PROMPTER_LIVE_LLM_CONFIG?.trim() ||
  path.join(ROOT, ".live-config.tmp.json");
const shots = path.join(ROOT, "docs", "next", "screenshots");
const runRoot = path.join(ROOT, ".p0-local", `ar0-real-${Date.now()}`);
const data = path.join(runRoot, "app-data");
const WORKSPACE = path.join(runRoot, "workspace");

const CONNECTION_KEY = "prompter-next.p0.connection";
const GOAL =
  "帮我做一个最小的贪吃蛇网页。方向已经定了：单个 index.html 文件、零依赖、不联网，键盘方向键控制，双击打开就能玩。";

const evalConfig = JSON.parse(await fs.readFile(CONFIG_PATH, "utf8"));
if (!evalConfig.apiKey || evalConfig.apiKey.length < 10)
  throw new Error("eval config has no usable key");

await fs.mkdir(runRoot, { recursive: true });
await fs.mkdir(WORKSPACE, { recursive: true });
await fs.mkdir(shots, { recursive: true });

const failures = [];
const app = await electron.launch({
  args: [path.join(ROOT, "dist-electron/electron/next-main.js")],
  cwd: ROOT,
  env: { ...process.env, PROMPTER_NEXT_DATA_DIR: data },
  timeout: 120_000,
});

const result = {
  testedAt: new Date().toISOString(),
  workspace: WORKSPACE,
  connectionModel: REQUIRED_MODEL,
  rounds: [],
  stagesSeen: [],
  finalStage: null,
  outcome: null,
  authority: null,
  probes: null,
  changes: null,
  artifactName: null,
  goalStatusAfterDelegation: null,
  ownerAccepted: null,
  goalStatusAfterAcceptance: null,
  stewardMoveAfterAcceptance: null,
  stewardNextStepAfterAcceptance: null,
  acceptanceRecorded: null,
  reverted: false,
  filesAfterRevert: null,
  dev: null,
  provenance: null,
  screenshots: [],
};

try {
  let page = await app.firstWindow({ timeout: 120_000 });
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
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("textarea", { timeout: 120_000 });

  // The one substituted step: the OS folder picker → the temp workspace.
  await app.evaluate(({ dialog }, paths) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: paths,
    });
  }, [WORKSPACE]);

  // ---- the Owner sentence.
  await page
    .getByLabel("你想把什么事情办成？", { exact: true })
    .fill(GOAL);
  await page.getByRole("button", { name: "开始处理", exact: true }).click();

  // ---- the brain enters by itself: delegate directly, or ask up to two
  // direction questions first (like the Owner, the harness answers them).
  const delegateCard = page.locator('[data-move="delegate_agent"]');
  for (let round = 1; round <= 3 && (await delegateCard.count()) === 0; round++) {
    await page.waitForTimeout(2000);
    const retry = page.getByRole("button", { name: "重试这一步" });
    const answerBox = page.getByLabel("接着做这件事", { exact: true });
    if ((await delegateCard.count()) > 0) break;
    if ((await retry.count()) > 0) {
      result.rounds.push({ round, action: "retry" });
      await retry.click();
      try {
        await delegateCard.waitFor({ state: "visible", timeout: 60_000 });
      } catch {
        continue;
      }
      break;
    }
    // no delegate move and no retry: the brain likely asked for a decision —
    // answer it once with the already-decided direction (Owner steering).
    result.rounds.push({ round, action: "answer-direction" });
    await answerBox.fill(
      "不用再问了：就按单文件 index.html、零依赖、键盘方向键控制做，能双击打开就玩。",
    );
    await page.getByRole("button", { name: "开始处理", exact: true }).click();
    try {
      await delegateCard.waitFor({ state: "visible", timeout: 90_000 });
    } catch {
      /* loop again; the steward may need another turn */
    }
  }
  assert.ok(
    (await delegateCard.count()) > 0,
    "the brain never reached a delegation move",
  );
  result.firstMoveReached = "delegate_agent";

  // ---- executive loop runs with WRITE authority; watch the stages.
  const card = page.getByLabel("执行进度", { exact: true });
  await expect(card).toBeVisible({ timeout: 120_000 });
  await expect(page.getByText(/已授权文件夹：workspace（写入授权/)).toBeVisible({
    timeout: 60_000,
  });

  let lastStage = "";
  const finalStages = new Set(["done", "human-gate", "stopped", "failed", "blocked"]);
  const deadline = Date.now() + 25 * 60_000;
  while (Date.now() < deadline) {
    const stage = await card.getAttribute("data-stage");
    if (stage !== lastStage) {
      result.stagesSeen.push({ stage, at: new Date().toISOString() });
      lastStage = stage;
    }
    if (finalStages.has(stage)) break;
    await page.waitForTimeout(3000);
  }
  assert.ok(
    finalStages.has(lastStage),
    `write delegation did not finish in time (last stage: ${lastStage})`,
  );

  // ---- a genuine owner gate is answered like the Owner would (choice A).
  if (lastStage === "human-gate") {
    result.gate = (await card.textContent())?.slice(0, 500) ?? null;
    const gateButtons = card.getByRole("button");
    const labels = await gateButtons.allTextContents();
    const option = labels.find((t) => t.trim() && !/停止|恢复|收起/.test(t));
    if (option) {
      await gateButtons.filter({ hasText: option }).first().click();
      await expect(page.locator('[data-stage="done"]')).toBeVisible({
        timeout: 120_000,
      });
      lastStage = "done";
    }
  }
  result.finalStage = lastStage;
  await page.screenshot({
    path: path.join(shots, "26-ar0-real-final.png"),
    fullPage: true,
  });
  result.screenshots.push("26-ar0-real-final.png");

  // ---- product state: authority, probes, changes, identity.
  const state = await page.evaluate(() => window.prompterNext.delegateState());
  result.authority = state.authority;
  assert.equal(state.authority, "workspace-write", "run must be write-mode");
  result.outcome = state.outcome;
  result.probes = state.probes;
  result.changes = state.changes;
  result.dev = state.dev;
  assert.equal(state.dev.requestedModel, `bigmodel/${REQUIRED_MODEL}`);
  assert.equal(state.dev.actualModel, REQUIRED_MODEL);
  assert.equal(state.dev.actualProvider, "bigmodel");
  assert.equal(state.modelVerified, true, "worker identity not verifiable");

  // §14: reality — artifacts exist on disk, not only in the worker's report.
  const files = await fs.readdir(WORKSPACE);
  const artifacts = files.filter((f) => f !== ".git");
  result.artifacts = artifacts;
  assert.ok(artifacts.length > 0, "the workspace is empty after a write run");
  assert.ok(
    state.probes.length > 0 || state.outcome === "unverified",
    "no reality probes ran and the outcome was not honest about it",
  );
  if (state.probes.length > 0) {
    for (const probe of state.probes)
      if (!probe.ok)
        failures.push(`probe failed: ${probe.name} (${probe.command})`);
  }

  // provenance: authority recorded, key never present.
  assert.ok(state.dev.provenancePath, "no provenance path");
  const provRaw = await fs.readFile(state.dev.provenancePath, "utf8");
  assert.ok(!provRaw.includes(evalConfig.apiKey), "PROVENANCE LEAKS THE KEY");
  const prov = JSON.parse(provRaw);
  result.provenance = {
    runId: prov.runId,
    sessionVerification: prov.sessionVerification,
    workspaceAuthority: prov.workspace.authority,
    initializedRepo: prov.workspace.initializedRepo,
    workerRuns: prov.workerRuns.length,
    toolNames: prov.workerRuns.map((r) =>
      Object.entries(
        r.tools.reduce((acc, t) => ((acc[t.tool] = (acc[t.tool] ?? 0) + 1), acc), {}),
      )
        .map(([k, v]) => `${k}:${v}`)
        .join(" "),
    ),
    probes: (prov.probes ?? []).map((p) => ({
      name: p.name,
      ok: p.ok,
      command: p.command,
    })),
    outcome: prov.outcome,
  };
  assert.equal(prov.workspace.authority, "workspace-write");
  assert.equal(prov.workspace.initializedRepo, true);
  assert.equal(prov.sessionVerification, "verified");

  // worker-done ≠ goal-done: record what stewardship decided.
  const goalStatus = await page
    .locator("[data-goal-status]")
    .first()
    .getAttribute("data-goal-status");
  result.goalStatusAfterDelegation = goalStatus;

  // ---- AR-1b §14: checked is NOT accepted. The card offers the artifact;
  // the OWNER (the harness, like a patient user) accepts it, and the
  // acceptance — not the probe pass — is what stewardship completes on.
  result.artifactName = state.artifactName;
  const acceptButton = page.getByRole("button", {
    name: /我看过产物，就用这个/,
  });
  if ((await acceptButton.count()) === 0) {
    failures.push("accept button not offered for a finished write run");
  } else {
    await expect(async () => {
      if ((await page.getByText(/你已接受这个结果/).count()) === 0)
        await acceptButton.click();
      await expect(page.getByText(/你已接受这个结果/)).toBeVisible();
    }).toPass({ timeout: 120_000 });
    const stateAfter = await page.evaluate(() =>
      window.prompterNext.delegateState(),
    );
    result.ownerAccepted = stateAfter.ownerAccepted;
    assert.equal(stateAfter.ownerAccepted, true, "acceptance not recorded");
    // stewardship settles the acceptance in its own time (a real model
    // call): wait until the goal record shows a move ruled AFTER the
    // acceptance (decisions advance moveLog.at, not the record's updatedAt).
    const acceptedAt = new Date(stateAfter.ownerAcceptedAt).getTime();
    await expect(async () => {
      const g = await page.evaluate(() => window.prompterNext.goalState());
      assert.ok(g, "goal record missing");
      const last = g.moveLog?.[g.moveLog.length - 1];
      assert.ok(
        last && new Date(last.at).getTime() > acceptedAt + 500,
        "steward has not ruled on the acceptance yet",
      );
    }).toPass({ timeout: 120_000 });
    const goal = await page.evaluate(() => window.prompterNext.goalState());
    result.goalStatusAfterAcceptance = goal.status;
    result.stewardMoveAfterAcceptance =
      goal.moveLog?.[goal.moveLog.length - 1]?.move ?? null;
    result.stewardNextStepAfterAcceptance = goal.nextStep;
    await page.screenshot({
      path: path.join(shots, "28-ar0-real-accepted.png"),
      fullPage: true,
    });
    result.screenshots.push("28-ar0-real-accepted.png");
  }
  const provAfter = JSON.parse(
    await fs.readFile(state.dev.provenancePath, "utf8"),
  );
  result.acceptanceRecorded = provAfter.acceptance ?? null;

  // ---- 恢复: the folder goes back to empty, verified on disk.
  // The revert click can land while the steward chain still holds the busy
  // guard (a real user would simply click again) — retry like a patient
  // owner instead of assuming the first click was lost.
  const revertButton = page.getByRole("button", { name: /恢复到开始前的状态/ });
  if ((await revertButton.count()) > 0) {
    await expect(async () => {
      if ((await page.getByText(/已恢复到执行开始前的状态/).count()) === 0)
        await revertButton.click();
      await expect(page.getByText(/已恢复到执行开始前的状态/)).toBeVisible();
    }).toPass({ timeout: 120_000 });
    result.reverted = true;
  } else {
    // dismiss-blocked or gate-answered states may legitimately withhold it;
    // record honestly instead of pretending.
    failures.push("revert button not offered for a finished write run");
  }
  const leftovers = (await fs.readdir(WORKSPACE)).filter((n) => n !== ".git");
  result.filesAfterRevert = leftovers;
  if (result.reverted) assert.deepEqual(leftovers, [], "revert left files behind");
  await page.screenshot({
    path: path.join(shots, "27-ar0-real-reverted.png"),
    fullPage: true,
  });
  result.screenshots.push("27-ar0-real-reverted.png");
} finally {
  await app.close();
}

result.failures = failures;
console.log(JSON.stringify(result, null, 2));
if (failures.length) {
  console.error("FAILURES:", failures);
  process.exit(1);
}
