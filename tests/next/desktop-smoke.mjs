import { _electron as electron, chromium, expect } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { docx, pptx, scannedPdf, textPdf } from "./fixtures/doc-fixtures.mjs";

// Real Electron, preload, filesystem and renderer. The native picker is
// substituted with synthetic selections. P0.6.1: the product runtime has NO
// default intelligence and NO hidden config discovery — the only model source
// is the in-app Connection Settings, so this harness seeds its mock brain
// through exactly that channel (the app's own connection storage), and the
// clean launch proves that even a repo `.live-config.tmp.json` +
// PROMPTER_NEXT_LLM_CONFIG present on the machine are ignored.
// PROMPTER_SMOKE_REAL=1 adds one extra launch in the Owner's style: the
// harness explicitly loads the eval config (key never printed), seeds an
// in-app connection for `glm-5.3-flash`, verifies resolved runtime state,
// makes two real model calls, then 清除连接 and verifies model calls stop.
const root = process.cwd();
const runRoot = path.join(root, ".p0-local", `desktop-${Date.now()}`);
const data = path.join(runRoot, "app-data");
const shots = path.join(root, "docs", "next", "screenshots");
await fs.mkdir(runRoot, { recursive: true });
await fs.mkdir(shots, { recursive: true });
const fixture = path.join(runRoot, "materials");
await fs.cp(path.join(root, "tests/next/fixtures"), fixture, {
  recursive: true,
});
// P0.6 §32/§33: a realistic (synthetic, non-sensitive) course folder with
// text-based PDF/PPTX/DOCX plus one scanned PDF that must stay unread.
const course = path.join(runRoot, "course");
await fs.mkdir(course, { recursive: true });
await fs.writeFile(
  path.join(course, "Quiz Review.pdf"),
  textPdf({
    title: "CPS3440 Quiz Review",
    pages: [
      [
        "CPS3440 Quiz Review",
        "Chapter 1: Supply and demand",
        "Must review: chapters 1 and 2 before Friday",
        "Key terms: market equilibrium, price ceiling",
      ],
      [
        "Chapter 2: Elasticity",
        "Homework due Friday, week 4",
        "Practice: computing elasticity from a demand schedule",
      ],
    ],
  }),
);
await fs.writeFile(
  path.join(course, "Unit 3.pptx"),
  await pptx({
    slides: [
      {
        title: "Unit 3: Market Structures",
        body: ["Agenda", "Perfect competition", "Monopoly pricing", "Quiz covers chapters 1-3"],
      },
      {
        title: "Elasticity in practice",
        body: ["Price elasticity of demand", "Cross elasticity examples"],
        notes: "Emphasize the midpoint formula; it is always on the quiz.",
      },
      { title: "Summary", body: ["Read chapters 1-3", "Homework due Friday"] },
    ],
  }),
);
await fs.writeFile(
  path.join(course, "syllabus.docx"),
  await docx({
    blocks: [
      { type: "heading", level: 1, text: "CPS3440 Course Syllabus" },
      { type: "p", text: "Weekly quizzes cover the most recent two chapters." },
      {
        type: "table",
        rows: [
          ["Week", "Topic", "Assessment"],
          ["3", "Market structures", "Quiz Friday"],
          ["4", "Elasticity", "Homework due"],
        ],
      },
      { type: "p", text: "The quiz allows one handwritten formula sheet." },
    ],
  }),
);
await fs.writeFile(path.join(course, "scanned-notes.pdf"), scannedPdf(1));
const mockConfig = path.join(runRoot, "mock-llm.json");
await fs.writeFile(
  mockConfig,
  JSON.stringify({
    provider: "mock",
    model: "mock-brain",
    apiKey: "mock-local-only",
  }),
);
// P0.6.1: the mock brain is injected through the PRODUCT's own config
// channel — the in-app connection storage — never through a hidden env/file
// discovery path (which no longer exists). Same key as the app writes.
const CONNECTION_KEY = "prompter-next.p0.connection";
const mockSettings = {
  enabled: true,
  provider: "mock",
  model: "mock-brain",
  apiKey: "mock-local-only",
  baseURL: "",
};
const seedConnection = async (page, settings) => {
  // Wait for the app to finish its first navigation, then re-navigate with
  // the init script so the seeded connection is read at mount time.
  await page.waitForSelector("textarea", { timeout: 120_000 });
  await page.addInitScript(
    ([key, value]) => {
      window.localStorage.setItem(key, value);
    },
    [CONNECTION_KEY, JSON.stringify(settings)],
  );
  await page.goto(page.url(), { waitUntil: "domcontentloaded" });
  await page.waitForSelector("textarea", { timeout: 120_000 });
};
// textContent keeps closed <details> content visible to assertions and is
// immune to the open/close toggle a click would cause.
const dialogText = (page) =>
  page.locator("dialog").last().evaluate((el) => el.textContent ?? "");
const openDevInfo = (page) =>
  page
    .locator("dialog details")
    .last()
    .evaluate((el) => {
      el.open = true;
    });
const failures = [];
let app;
let browser;
const digest = async (p) =>
  createHash("sha256")
    .update(await fs.readFile(p))
    .digest("hex");
const baseEnv = () => {
  const env = { ...process.env, PROMPTER_NEXT_DATA_DIR: data };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.PROMPTER_NEXT_LLM_CONFIG;
  return env;
};
const quiz = "我明天有个傻逼quiz，我想速通复习。";

// ---------------------------------------------------------------------------
// Launch A: clean state — the app was never configured inside its own
// Connection Settings. Even with the repo's gitignored live-eval config and
// PROMPTER_NEXT_LLM_CONFIG pointing at it (both present on this machine),
// the product must stay unconnected: honest no-model state, no model call
// (P0.6.1 §13A, §14).
// ---------------------------------------------------------------------------
const legacyDevFile = path.join(root, ".live-config.tmp.json");
const legacyDevFilePresent = await fs
  .stat(legacyDevFile)
  .then(() => true, () => false);
app = await electron.launch({
  args: [path.join(root, "dist-electron/electron/next-main.js")],
  cwd: root,
  env: {
    ...baseEnv(),
    // Deliberately NOT deleted here: if any legacy discovery survived, this
    // launch would silently connect and the assertions below would fail.
    ...(legacyDevFilePresent
      ? { PROMPTER_NEXT_LLM_CONFIG: legacyDevFile }
      : {}),
    PROMPTER_NEXT_DATA_DIR: path.join(runRoot, "app-data-a"),
  },
  timeout: 120_000,
});
try {
  const page = await app.firstWindow({ timeout: 120_000 });
  page.on("pageerror", (e) => failures.push(`A: ${e.message}`));
  await page.waitForLoadState("domcontentloaded");
  // The no-model state is honest about connection, not a dev bootstrap note.
  await expect(page.getByRole("note")).toContainText("当前未连接 AI 服务");
  await expect(page.getByRole("note")).toContainText("本地查看和安全检查仍可使用");
  await page
    .getByLabel("你想把什么事情办成？", { exact: true })
    .fill("随便一个模糊的目标");
  await page.getByRole("button", { name: "开始处理", exact: true }).click();
  await expect(page.getByLabel("对话")).toContainText("未连接 AI 服务");
  assert.equal(
    await page.getByText("正在处理的这件事", { exact: true }).count(),
    0,
  );
  // Dev info: no explicit connection, and the legacy files are named as
  // ignored rather than consumed.
  await page.getByRole("button", { name: "连接设置", exact: true }).click();
  const devInfoText = await dialogText(page);
  assert.match(devInfoText, /当前未连接 AI 服务：没有任何显式配置/);
  assert.match(devInfoText, /不会调用模型/);
  assert.match(devInfoText, /不会被使用/);
  await page
    .getByRole("button", { name: "关闭连接设置", exact: true })
    .click();
  await page
    .locator("[data-next-theme]")
    .evaluate((el) => el.setAttribute("data-next-theme", "light"));
  await page.screenshot({
    path: path.join(shots, "08-no-connection.png"),
    fullPage: true,
    animations: "disabled",
  });
} finally {
  await app.close();
}

// ---------------------------------------------------------------------------
// Launch B: mock brain, seeded through the in-app connection channel; full
// product loop, then the settings form (save + validation) and 清除连接.
// ---------------------------------------------------------------------------
app = await electron.launch({
  args: [path.join(root, "dist-electron/electron/next-main.js")],
  cwd: root,
  env: {
    ...baseEnv(),
    PROMPTER_NEXT_DATA_DIR: data,
  },
  timeout: 120_000,
});
try {
  let page = await app.firstWindow({ timeout: 120_000 });
  page.on("pageerror", (e) => failures.push(`B: ${e.message}`));
  await page.waitForLoadState("domcontentloaded");
  await seedConnection(page, mockSettings);
  // The dev banner must NOT appear when an explicit connection is in place.
  assert.equal(await page.getByRole("note").count(), 0);
  await expect(
    page.getByRole("heading", { name: /直接告诉我你想要什么/ }),
  ).toBeVisible();
  await page
    .locator("[data-next-theme]")
    .evaluate((el) => el.setAttribute("data-next-theme", "light"));
  await page.screenshot({
    path: path.join(shots, "01-home-light.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("button", { name: "切换明暗主题" }).click();
  await page.screenshot({
    path: path.join(shots, "02-home-dark.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("button", { name: "切换明暗主题" }).click();

  // §30 fresh launch, no material, vague goal → Prompter picks the first move.
  const started = Date.now();
  await page
    .getByLabel("你想把什么事情办成？", { exact: true })
    .fill(quiz);
  await page.getByRole("button", { name: "开始处理", exact: true }).click();
  await expect(
    page.getByText("正在处理的这件事", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator('[data-move="request_material"]'),
  ).toBeVisible();
  await page.screenshot({
    path: path.join(shots, "03-first-move.png"),
    fullPage: true,
  });
  // §12 the material request is a contextual action, not a mode to discover.
  await app.evaluate(({ dialog }, paths) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: paths,
    });
  }, [path.join(fixture, "mess")]);
  await page.getByRole("button", { name: /选择课程资料/ }).click();
  await expect(page.getByLabel("查看结果", { exact: true })).toBeVisible();
  await expect(page.getByLabel("材料范围", { exact: true })).toBeVisible();
  const decideMs = Date.now() - started;
  await page.screenshot({
    path: path.join(shots, "04-evidence.png"),
    fullPage: true,
  });

  // §32 correction: change the goal; the old picker card must not insist.
  await page
    .getByLabel("接着做这件事", { exact: true })
    .fill("不是，我现在只想知道今晚怎么安排时间");
  await page.getByRole("button", { name: "开始处理", exact: true }).click();
  await expect(
    page.getByRole("heading", {
      name: "我现在只想知道今晚怎么安排时间",
    }),
  ).toBeVisible();
  await expect(
    page.getByLabel("对话").getByText("懂了，按你刚说的来"),
  ).toBeVisible();
  await expect(
    page.getByText("材料已就位，下面直接继续。"),
  ).toBeVisible();
  await page.screenshot({
    path: path.join(shots, "05-correction.png"),
    fullPage: true,
  });

  // §31 material already selected before submitting → inspect, never re-ask.
  await page
    .getByRole("button", { name: "Prompter · 开始另一件事", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: /直接告诉我你想要什么/ }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "选文件夹", exact: true })
    .click();
  await expect(page.getByLabel("材料范围", { exact: true })).toBeVisible();
  await expect(
    page.getByText(
      "尚未修改任何文件。正文先在本机筛查，不自动发送给模型。",
      { exact: true },
    ),
  ).toBeVisible();
  await page
    .getByLabel("你想把什么事情办成？", { exact: true })
    .fill("这个文件夹太乱了，帮我看看。");
  await page.getByRole("button", { name: "开始处理", exact: true }).click();
  await expect(page.getByLabel("查看结果", { exact: true })).toBeVisible();
  assert.equal(
    await page.locator('[data-move="request_material"]').count(),
    0,
  );
  await expect(page.getByText("本次可见 7 项", { exact: false })).toBeVisible();

  // Trust loop unchanged: preview → cancel (no write) → confirm → receipt.
  const source = path.join(fixture, "mess", "001.md");
  const before = await digest(source);
  await page.getByRole("button", { name: "看一下怎么做", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  assert.equal(
    await fs
      .stat(path.join(data, "receipts"))
      .then(
        () => true,
        () => false,
      ),
    false,
  );
  await page.getByRole("button", { name: "先不做", exact: true }).click();
  assert.equal(await digest(source), before);
  await page.getByRole("button", { name: "看一下怎么做", exact: true }).click();
  await page.getByRole("button", { name: "确认生成副本", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "一份整理副本，已放好。" }),
  ).toBeVisible();
  assert.equal(await digest(source), before);
  const receipts = await page.evaluate(() => window.prompterNext.receipts());
  assert.equal(receipts.length, 1);
  assert.equal(receipts[0].verified, 1);
  assert.equal(await digest(receipts[0].output), before);
  await page.getByLabel("操作收据").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: path.join(shots, "06-receipt.png"),
    fullPage: true,
  });

  // -----------------------------------------------------------------------
  // P0.6 W1/W2/W9: the quiz case with REAL documents — the brain requests
  // material, the product actually reads the PDF/PPTX/DOCX locally, evidence
  // carries page/slide provenance, and the scanned PDF stays honestly unread.
  // -----------------------------------------------------------------------
  await page
    .getByRole("button", { name: "Prompter · 开始另一件事", exact: true })
    .click();
  await page
    .getByLabel("你想把什么事情办成？", { exact: true })
    .fill(quiz);
  await page.getByRole("button", { name: "开始处理", exact: true }).click();
  await expect(
    page.locator('[data-move="request_material"]'),
  ).toBeVisible();
  await app.evaluate(({ dialog }, paths) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: paths,
    });
  }, [course]);
  await page.getByRole("button", { name: /选择课程资料/ }).click();
  await expect(page.getByLabel("查看结果", { exact: true })).toBeVisible();
  const results = page.getByLabel("查看结果", { exact: true });
  await expect(results.getByText(/已读\s*3/)).toBeVisible();
  await expect(results.getByText(/格式暂不支持\s*1/)).toBeVisible();
  await expect(results.getByText(/读到了 3 份材料/)).toBeVisible();
  // Provenance: PDF pages and PPTX slides are cited, not invented.
  await expect(results.getByText(/第 1 页/).first()).toBeVisible();
  await expect(results.getByText(/Slide \d/).first()).toBeVisible();
  const resultText = await results.innerText();
  assert.match(resultText, /Market Structures|Quiz Review|Syllabus/);
  await page.screenshot({
    path: path.join(shots, "11-doc-eyes.png"),
    fullPage: true,
  });

  // -----------------------------------------------------------------------
  // P0.6 W4: machine inspection — the product probes, the user never opens
  // a terminal. ffmpeg's presence depends on this machine; the card must be
  // honest either way.
  // -----------------------------------------------------------------------
  await page
    .getByRole("button", { name: "Prompter · 开始另一件事", exact: true })
    .click();
  await page
    .getByLabel("你想把什么事情办成？", { exact: true })
    .fill("我电脑装了FFmpeg没有");
  await page.getByRole("button", { name: "开始处理", exact: true }).click();
  await expect(page.locator("[data-probe]")).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByText("只读检查这台电脑 · 不安装、不修改、不执行用户脚本"),
  ).toBeVisible();
  const ffmpegCard = await page.locator("[data-probe]").innerText();
  assert.match(ffmpegCard, /ffmpeg/);
  assert.match(ffmpegCard, /找到|没有在当前 PATH 中找到/);
  assert.match(ffmpegCard, /不代表这台机器上绝对没有/);
  await page.screenshot({
    path: path.join(shots, "12-probe-ffmpeg.png"),
    fullPage: true,
  });

  // A second machine-state question probes a different allowlisted tool,
  // inside the same active goal (the composer label changes once a goal is
  // being worked on).
  await page
    .getByLabel("接着做这件事", { exact: true })
    .fill("我这电脑有 git 吗");
  await page.getByRole("button", { name: "开始处理", exact: true }).click();
  await expect(page.locator("[data-probe]").nth(1)).toBeVisible({
    timeout: 30_000,
  });
  const gitCard = await page.locator("[data-probe]").nth(1).innerText();
  assert.match(gitCard, /git/);
  assert.match(gitCard, /版本/);
  await page.screenshot({
    path: path.join(shots, "13-probe-git.png"),
    fullPage: true,
  });

  // W5/§35: the renderer cannot name tools outside the allowlist — the IPC
  // boundary rejects arbitrary executables and flag-shaped strings.
  for (const forged of [["curl"], ["git; format C:"], ["node --eval 1"], []]) {
    assert.match(
      await page.evaluate(async (tools) => {
        try {
          await window.prompterNext.probe(tools);
          return "BAD";
        } catch (e) {
          return e.message;
        }
      }, forged),
      /名单|最多/,
    );
  }
  // And a real allowlisted probe still works from the bridge.
  assert.equal(
    (await page.evaluate(() => window.prompterNext.probe(["git"]))).length,
    1,
  );

  // §26/§27 + P0.6.1 §12: dev-only intelligence status shows the RESOLVED
  // runtime config (provider/model/source/endpoint) without ever exposing
  // the key; the source is always the explicit in-app connection.
  await page
    .getByRole("button", { name: "连接设置", exact: true })
    .click();
  const devInfo = await dialogText(page);
  assert.match(devInfo, /mock-brain/);
  assert.match(devInfo, /开发演示/);
  assert.match(devInfo, /应用内显式连接/);
  assert.match(devInfo, /不经过任何模型/);
  await openDevInfo(page);
  await page.screenshot({
    path: path.join(shots, "14-dev-info.png"),
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "关闭连接设置", exact: true })
    .click();

  // §33 simple questions stay lightweight: no goal shell, no evidence view.
  await page
    .getByRole("button", { name: "Prompter · 开始另一件事", exact: true })
    .click();
  await page
    .getByLabel("你想把什么事情办成？", { exact: true })
    .fill("DeepSeek 官网");
  await page.getByRole("button", { name: "开始处理", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "打开 deepseek.com" }),
  ).toHaveAttribute("href", "https://www.deepseek.com/");
  assert.equal(
    await page.getByText("正在处理的这件事", { exact: true }).count(),
    0,
  );
  await page
    .getByLabel("你想把什么事情办成？", { exact: true })
    .fill("FFmpeg 不就是转格式的吗？");
  await page.getByRole("button", { name: "开始处理", exact: true }).click();
  await expect(page.getByText("直接回答")).toBeVisible();
  assert.equal(
    await page.getByText("正在处理的这件事", { exact: true }).count(),
    0,
  );
  assert.equal(await page.getByLabel("查看结果", { exact: true }).count(), 0);
  assert.equal(
    await page.locator("[data-move]").count(),
    0,
  );
  await page.screenshot({
    path: path.join(shots, "07-direct.png"),
    fullPage: true,
  });

  // -----------------------------------------------------------------------
  // ED-1: the universal entry gains delegation — one broad project sentence,
  // the folder permission boundary, the read-only executive loop, and a
  // human-readable reviewed result. The mock brain + mock worker (labeled
  // 开发演示) prove the full UI loop offline; the real loop is proven by the
  // gated live acceptance + real product run.
  // -----------------------------------------------------------------------
  const proj = path.join(runRoot, "proj");
  await fs.mkdir(proj, { recursive: true });
  await fs.writeFile(
    path.join(proj, "README.md"),
    "# demo-proj\n\nA tiny fixture project for the delegation smoke loop.\n",
  );
  await app.evaluate(({ dialog }, paths) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: paths,
    });
  }, [proj]);
  await page
    .getByLabel("你想把什么事情办成？", { exact: true })
    .fill("我想把这个演示项目做得更好。");
  await page.getByRole("button", { name: "开始处理", exact: true }).click();
  await expect(
    page.locator('[data-move="delegate_agent"]'),
  ).toBeVisible();
  await expect(page.getByLabel("执行进度", { exact: true })).toBeVisible();
  await expect(
    page.getByText("已授权文件夹：proj（只读，未改动）"),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-stage="done"]')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(/只读流程走通/)).toBeVisible();
  await expect(page.getByText(/个发现证据充分/)).toBeVisible();
  assert.equal(await page.getByRole("button", { name: /停止/ }).count(), 0);
  await page.screenshot({
    path: path.join(shots, "20-delegation-done.png"),
    fullPage: true,
  });

  // -----------------------------------------------------------------------
  // GS-0: goal stewardship. The worker finishing is not the goal finishing:
  // the steward reviews the executive result against the ORIGINAL goal,
  // parks with a visible next step (no dead end), keeps the Owner's verbatim
  // wording on record, and states the honest capability boundary (read-only
  // worker cannot implement improvements).
  // -----------------------------------------------------------------------
  await expect(
    page.locator('[data-goal-status="progressing"]'),
  ).toBeVisible();
  await expect(page.getByText(/这一轮我先到这里/)).toBeVisible();
  await expect(
    page.getByText(/你最初说：我想把这个演示项目做得更好/),
  ).toBeVisible();
  await expect(page.getByLabel("对话").getByText(/写入权限/)).toBeVisible();
  await expect(page.getByText(/下一步：决定下一步方向/)).toBeVisible();
  // Explicit continuation (§21): the parked goal resumes through the button.
  await page.getByRole("button", { name: "继续", exact: true }).click();
  await expect(
    page.getByLabel("对话").getByText(/继续推进：当前没有新的观察结果/),
  ).toBeVisible();
  // Owner steering inside an active goal goes to the steward (§23) — a
  // world-owned machine fact is probed, never bounced back as a question;
  // the mock steward then closes the goal with a grounded completion note.
  await page
    .getByLabel("接着做这件事", { exact: true })
    .fill("顺便查查这台电脑有没有 git");
  await page.getByRole("button", { name: "开始处理", exact: true }).click();
  await expect
    .poll(() => page.locator("[data-probe]").count(), { timeout: 30_000 })
    .toBe(1);
  const gs0Probe = await page.locator("[data-probe]").last().innerText();
  assert.match(gs0Probe, /git/);
  await expect(
    page.locator('[data-goal-status="complete"]'),
  ).toBeVisible();
  await expect(
    page.getByText("这件事已经完成到说得通的终点。"),
  ).toBeVisible();
  await page.screenshot({
    path: path.join(shots, "21-goal-complete.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "收起这份记录", exact: true }).click();
  assert.equal(await page.getByLabel("执行进度", { exact: true }).count(), 0);

  // GS-0 restart story (§19/§22): a parked goal survives the app restart
  // with its original wording, is shown honestly as not-resumed, and the
  // explicit continuation still works. The completed git goal keeps the
  // composer in active-goal phrasing until 开始另一件事 clears it.
  await page
    .getByLabel("接着做这件事", { exact: true })
    .fill("再把演示项目做得更好一点");
  await page.getByRole("button", { name: "开始处理", exact: true }).click();
  await expect(page.locator('[data-stage="done"]')).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.locator('[data-goal-status="progressing"]'),
  ).toBeVisible();
  await page.screenshot({
    path: path.join(shots, "22-goal-parked.png"),
    fullPage: true,
  });
  await app.close();
  app = await electron.launch({
    args: [path.join(root, "dist-electron/electron/next-main.js")],
    cwd: root,
    env: {
      ...baseEnv(),
      PROMPTER_NEXT_DATA_DIR: data,
    },
    timeout: 120_000,
  });
  page = await app.firstWindow({ timeout: 120_000 });
  page.on("pageerror", (e) => failures.push(`B2: ${e.message}`));
  await page.waitForLoadState("domcontentloaded");
  await seedConnection(page, mockSettings);
  await expect(
    page.locator('[data-goal-status="progressing"]'),
  ).toBeVisible();
  await expect(page.getByText(/应用重启过/)).toBeVisible();
  await expect(
    page.getByText(/你最初说：再把演示项目做得更好一点/),
  ).toBeVisible();
  await page.screenshot({
    path: path.join(shots, "23-goal-restart.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "继续", exact: true }).click();
  await expect(
    page.getByLabel("对话").getByText(/继续推进：当前没有新的观察结果/),
  ).toBeVisible({ timeout: 30_000 });

  // -----------------------------------------------------------------------
  // AR-0: the first verified reality. One greenfield sentence → the
  // write-capable delegation (write authority in ONE owner-picked folder,
  // recorded reversible baseline) → the artifact REALLY exists on disk →
  // a product-owned mechanical probe answers "can it actually open" →
  // the steward completes with a grounded note (not because the worker
  // returned) → 恢复 puts the folder back to empty, verified by the
  // harness against the real filesystem, not against the UI.
  // -----------------------------------------------------------------------
  const greenfield = path.join(runRoot, "greenfield");
  await fs.mkdir(greenfield, { recursive: true });
  await app.evaluate(({ dialog }, paths) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: paths,
    });
  }, [greenfield]);
  await page
    .getByRole("button", { name: "Prompter · 开始另一件事", exact: true })
    .click();
  await page
    .getByLabel("你想把什么事情办成？", { exact: true })
    .fill("帮我做一个最小的示例页。");
  await page.getByRole("button", { name: "开始处理", exact: true }).click();
  await expect(
    page.locator('[data-move="delegate_agent"]'),
  ).toBeVisible();
  await expect(page.getByLabel("执行进度", { exact: true })).toBeVisible();
  await expect(
    page.getByText(/已授权文件夹：greenfield（写入授权/),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-stage="done"]')).toBeVisible({
    timeout: 30_000,
  });
  // reality actually observed: the file exists on disk BEFORE the UI claims it
  assert.ok(
    (await fs.readdir(greenfield)).includes("index.html"),
    "artifact must really exist on disk",
  );
  await expect(page.getByText(/现实核验/)).toBeVisible();
  await expect(page.getByText(/✓ 产物结构核验/)).toBeVisible();
  await expect(page.getByText(/改动 1 个文件/)).toBeVisible();
  // AR-1b §14: checked is NOT accepted. The mechanical pass is the
  // product's verdict; the steward parks and hands the artifact to the
  // Owner — the goal does not complete on a probe passing.
  await expect(
    page.locator('[data-goal-status="progressing"]'),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByLabel("对话").getByText(/这只是我的检查/),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByRole("button", { name: /打开产物（index\.html）/ }),
  ).toBeVisible();
  // the open action really travels UI → IPC → shell: stub the platform call
  // (no real window) and assert the manager resolved the artifact path.
  await app.evaluate(({ shell }, workspace) => {
    globalThis.__openCalls = [];
    shell.openPath = async (p) => {
      globalThis.__openCalls.push(p);
      return "";
    };
  }, greenfield);
  await page
    .getByRole("button", { name: /打开产物（index\.html）/ })
    .click();
  await expect
    .poll(() => app.evaluate(() => globalThis.__openCalls ?? []), {
      timeout: 30_000,
    })
    .toEqual([path.join(greenfield, "index.html")]);
  await page.getByRole("button", { name: "打开文件夹", exact: true }).click();
  await expect
    .poll(() => app.evaluate(() => globalThis.__openCalls ?? []), {
      timeout: 30_000,
    })
    .toEqual([
      path.join(greenfield, "index.html"),
      greenfield,
    ]);
  await page.screenshot({
    path: path.join(shots, "24-ar0-built.png"),
    fullPage: true,
  });
  // the Owner opens, looks, accepts — the ONLY "accepted" there is
  await page
    .getByRole("button", { name: /我看过产物，就用这个/ })
    .click();
  await expect(page.getByText(/你已接受这个结果/)).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.locator('[data-goal-status="complete"]'),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByLabel("对话").getByText(/你看过产物并接受了/),
  ).toBeVisible();
  await page.screenshot({
    path: path.join(shots, "25-ar0-accepted.png"),
    fullPage: true,
  });
  // reversibility, verified against the real filesystem
  await page
    .getByRole("button", { name: /恢复到开始前的状态/ })
    .click();
  await expect(
    page.getByText(/已恢复到执行开始前的状态/),
  ).toBeVisible({ timeout: 30_000 });
  const leftovers = (await fs.readdir(greenfield)).filter(
    (n) => n !== ".git",
  );
  assert.deepEqual(leftovers, [], "revert must restore the empty folder");
  await page.screenshot({
    path: path.join(shots, "26-ar0-reverted.png"),
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "收起这份记录", exact: true })
    .click();

  // -----------------------------------------------------------------------
  // P0.6.1 §5/§13B: the Connection Settings form is the authority. An
  // incomplete explicit connection fails loudly; a complete one is applied
  // immediately (resolved state visible in dev info); 清除连接 then removes
  // everything and model-dependent requests stop with no fallback (§13D).
  // -----------------------------------------------------------------------
  await page
    .getByRole("button", { name: "连接设置", exact: true })
    .click();
  await page.getByLabel("模型名称").fill("");
  await page.getByRole("button", { name: "保存并启用", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("还没有填写");
  // Complete the form like the Owner would (pilot prefill available too).
  await page
    .getByLabel("服务类型")
    .selectOption("openai-compatible");
  await page
    .getByLabel("服务地址")
    .fill("http://127.0.0.1:9/v1");
  await page.getByLabel("模型名称").fill("form-test-model");
  await page.getByLabel("API Key").fill("form-dummy-key");
  await page.getByRole("button", { name: "保存并启用", exact: true }).click();
  // Saved connection becomes the resolved intelligence immediately.
  assert.equal(await page.getByRole("note").count(), 0);
  assert.equal(
    await page.evaluate((key) => localStorage.getItem(key), CONNECTION_KEY),
    JSON.stringify({
      enabled: true,
      provider: "openai-compatible",
      model: "form-test-model",
      apiKey: "form-dummy-key",
      baseURL: "http://127.0.0.1:9/v1",
    }),
  );
  await page.getByRole("button", { name: "连接设置", exact: true }).click();
  const savedInfo = await dialogText(page);
  assert.match(savedInfo, /form-test-model/);
  assert.match(savedInfo, /应用内显式连接/);
  await page
    .getByRole("button", { name: "关闭连接设置", exact: true })
    .click();

  // 清除连接: model configuration is removed everywhere.
  await page
    .getByRole("button", { name: "连接设置", exact: true })
    .click();
  await page.getByRole("button", { name: "清除连接", exact: true }).click();
  await expect(page.getByRole("note")).toContainText("当前未连接 AI 服务");
  assert.equal(
    await page.evaluate((key) => localStorage.getItem(key), CONNECTION_KEY),
    null,
  );
  // A model-dependent request now gets the honest no-connection note; local
  // deterministic questions still answer (direct allowlist, no model).
  await page
    .getByRole("button", { name: "Prompter · 开始另一件事", exact: true })
    .click();
  await page
    .getByLabel("你想把什么事情办成？", { exact: true })
    .fill("帮我想一个只有模型才能回答的问题");
  await page.getByRole("button", { name: "开始处理", exact: true }).click();
  await expect(page.getByLabel("对话")).toContainText("未连接 AI 服务");
  await page
    .getByLabel("你想把什么事情办成？", { exact: true })
    .fill("DeepSeek 官网");
  await page.getByRole("button", { name: "开始处理", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "打开 deepseek.com" }),
  ).toBeVisible();
  await page.screenshot({
    path: path.join(shots, "17-cleared-connection.png"),
    fullPage: true,
  });

  // Forged scope and absent consent must be rejected at the actual IPC boundary.
  assert.match(
    await page.evaluate(async () => {
      try {
        await window.prompterNext.inspect("forged", "read");
        return "BAD";
      } catch (e) {
        return e.message;
      }
    }),
    /权限/,
  );
  assert.match(
    await page.evaluate(async () => {
      try {
        await window.prompterNext.answer(
          "think",
          { enabled: true },
          "forged",
          false,
        );
        return "BAD";
      } catch (e) {
        return e.message;
      }
    }),
    /确认/,
  );
  // A subframe gets a preload too, but cannot use the main-frame grants.
  await page.evaluate(async () => {
    const f = document.createElement("iframe");
    f.src = location.href;
    document.body.appendChild(f);
    return true;
  });
  await expect.poll(() => page.frames().length).toBe(2);
  const child = page.frames().find((f) => f !== page.mainFrame());
  await child.waitForLoadState();
  assert.match(
    await child.evaluate(async () => {
      try {
        await window.prompterNext?.receipts();
        return window.prompterNext ? "BAD" : "no bridge";
      } catch (e) {
        return e.message;
      }
    }),
    /无效|no bridge/,
  );
  await page.locator("iframe").evaluate((el) => el.remove());

  // Browser-only responsive composition; same served app, no privileged bridge.
  browser = await chromium.launch({ headless: true });
  const browserPage = await browser.newPage();
  for (const width of [375, 768, 1024, 1440]) {
    await browserPage.setViewportSize({ width, height: 900 });
    await browserPage.goto(page.url());
    await expect(
      browserPage.getByRole("heading", { name: /直接告诉我你想要什么/ }),
    ).toBeVisible();
    assert.equal(
      await browserPage.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      true,
    );
    if (width === 375)
      await browserPage.screenshot({
        path: path.join(shots, "09-narrow.png"),
        fullPage: true,
      });
  }
  assert.deepEqual(failures, []);
  const result = {
    testedAt: new Date().toISOString(),
    decideMs,
    brain: "mock (seeded through the in-app connection storage by this harness)",
    legacyDevFilePresent,
    scenarios: [
      "A: never-configured app → 当前未连接 AI 服务, legacy dev-file + env config ignored, no model call",
      "B: mock connection seeded in-app → full loop (quiz → material → docs → probes)",
      "§12 material chosen → auto read-only inspection",
      "§32 correction updates the goal; picker card does not insist",
      "trust loop: preview → cancel → confirm → verified shadow copy + receipt",
      "§31 material-first → inspect_material, no repeated material request",
      "P0.6 quiz + real PDF/PPTX/DOCX → 3 read, provenance 第N页/SlideN, scanned stays unread",
      "P0.6 FFmpeg/git questions → real read-only probes with honest PATH bounds",
      "P0.6 forged probes (curl/shell-chain/flags/empty) rejected at IPC",
      "P0.6 dev info shows resolved provider/model/source=应用内显式连接, no key",
      "§33 direct questions stay lightweight (offline + brain answer)",
    "ED-1 delegate_agent: one sentence → folder authority → mock executive loop → reviewed card (开发演示), dismiss",
    "GS-0 goal stewardship: worker done ≠ goal done — steward parks with next step, original wording shown, honest read-only capability boundary",
    "GS-0 explicit continuation (继续) resumes a parked goal; owner steering inside a goal routes to the steward (world fact probed, never asked)",
    "GS-0 goal completes with grounded note; restart restores the parked goal honestly (original wording, no auto-resume) and 继续 still works",
    "AR-0 greenfield build: one sentence → write delegation (recorded baseline) → artifact really written → mechanical probe passes → steward parks (checked ≠ accepted) → Owner opens + accepts → goal completes on the Owner's acceptance → 恢复 restores the empty folder (harness-verified on disk)",
      "P0.6.1 settings form: incomplete save fails loudly, complete save applies immediately",
      "P0.6.1 清除连接 → storage empty, banner shown, model requests stop, direct answers still work",
      "forged scope denied / consent enforced / subframe denied",
      "375/768/1024/1440px no horizontal overflow",
    ],
    rendererErrors: failures,
    data,
  };
  await fs.writeFile(
    path.join(runRoot, "result.json"),
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser?.close();
  await app?.close();
}

// ---------------------------------------------------------------------------
// Optional launch C (PROMPTER_SMOKE_REAL=1): the Owner's style, end to end.
// The harness EXPLICITLY loads the eval config (PROMPTER_SMOKE_REAL_CONFIG
// path, else the repo's gitignored .live-config.tmp.json) — the product
// runtime never reads it. The connection is then entered through the
// product's own channel with the pinned Owner-test model glm-5.3-flash
// (P0.6.1 §6/§13B/C). Two real model calls max; the key is never printed.
// ---------------------------------------------------------------------------
if (process.env.PROMPTER_SMOKE_REAL === "1") {
  const realConfigPath =
    process.env.PROMPTER_SMOKE_REAL_CONFIG?.trim() ||
    path.join(root, ".live-config.tmp.json");
  const raw = JSON.parse(await fs.readFile(realConfigPath, "utf8"));
  if (!raw.apiKey) throw new Error("real smoke needs an eval config with a key");
  // P0.6.1 §6: the Owner test model is pinned here — never glm-5.3, never a
  // silent substitute. Only the (secret) key is reused from the eval config.
  const ownerSettings = {
    enabled: true,
    provider: "openai-compatible",
    baseURL: "https://open.bigmodel.cn/api/coding/paas/v4",
    model: "glm-5.3-flash",
    apiKey: raw.apiKey,
  };
  const transcriptTurns = async () =>
    page.getByLabel("对话").locator(":scope > *").count();
  const assertNoFailureCopy = async () => {
    const text = await page.getByLabel("对话").innerText();
    assert.doesNotMatch(text, /没有完成|未连接 AI 服务|没有连接 AI 服务/);
  };
  app = await electron.launch({
    args: [path.join(root, "dist-electron/electron/next-main.js")],
    cwd: root,
    env: { ...baseEnv(), PROMPTER_NEXT_DATA_DIR: path.join(runRoot, "app-data-real") },
    timeout: 120_000,
  });
  let page;
  try {
    page = await app.firstWindow({ timeout: 120_000 });
    page.on("pageerror", (e) => failures.push(`C: ${e.message}`));
    await page.waitForLoadState("domcontentloaded");
    await seedConnection(page, ownerSettings);
    assert.equal(await page.getByRole("note").count(), 0);

    // §13B: inspect resolved runtime config — model must be exactly
    // glm-5.3-flash from the explicit in-app source, never the eval file's
    // own model, and never relying on model self-identification.
    await page.getByRole("button", { name: "连接设置", exact: true }).click();
    const realDevInfo = await dialogText(page);
    assert.match(realDevInfo, /Model：glm-5\.3-flash/);
    assert.match(realDevInfo, /应用内显式连接/);
    assert.match(realDevInfo, /open\.bigmodel\.cn\/api\/coding\/paas\/v4/);
    await openDevInfo(page);
    await page.screenshot({
      path: path.join(shots, "18-real-explicit-connection.png"),
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "关闭连接设置", exact: true })
      .click();

    // §13B: a plain model question gets a real answer turn.
    await page
      .getByLabel("你想把什么事情办成？", { exact: true })
      .fill("你好，你现在是什么模型？");
    await page.getByRole("button", { name: "开始处理", exact: true }).click();
    await expect
      .poll(transcriptTurns, { timeout: 90_000 })
      .toBeGreaterThanOrEqual(2);
    await assertNoFailureCopy();

    // §13C: the real First Move on the Owner's sentence — some reasonable
    // prompter turn, no failure, no fallback copy.
    await page
      .getByRole("button", { name: "Prompter · 开始另一件事", exact: true })
      .click();
    await page
      .getByLabel("你想把什么事情办成？", { exact: true })
      .fill(quiz);
    await page.getByRole("button", { name: "开始处理", exact: true }).click();
    // 开始另一件事 reset the transcript: user turn + prompter reply = 2.
    await expect
      .poll(transcriptTurns, { timeout: 90_000 })
      .toBeGreaterThanOrEqual(2);
    await assertNoFailureCopy();
    await page.screenshot({
      path: path.join(shots, "10-real-quiz.png"),
      fullPage: true,
    });

    // §13D: 清除连接 with a real connection in place → model calls stop.
    await page.getByRole("button", { name: "连接设置", exact: true }).click();
    await page.getByRole("button", { name: "清除连接", exact: true }).click();
    await expect(page.getByRole("note")).toContainText("当前未连接 AI 服务");
    assert.equal(
      await page.evaluate((key) => localStorage.getItem(key), CONNECTION_KEY),
      null,
    );
    await page
      .getByRole("button", { name: "Prompter · 开始另一件事", exact: true })
      .click();
    await page
      .getByLabel("你想把什么事情办成？", { exact: true })
      .fill("你好，你现在是什么模型？");
    await page.getByRole("button", { name: "开始处理", exact: true }).click();
    await expect(page.getByLabel("对话")).toContainText("未连接 AI 服务", {
      timeout: 30_000,
    });
    await page.screenshot({
      path: path.join(shots, "19-real-cleared.png"),
      fullPage: true,
    });
    assert.deepEqual(failures, []);
    console.log(
      JSON.stringify(
        {
          real: true,
          model: ownerSettings.model,
          source: "in-app explicit connection",
          cleared: true,
          configOrigin: realConfigPath.replace(/^.*[\/]/, ""),
        },
        null,
        2,
      ),
    );
  } finally {
    await app?.close();
  }
}
