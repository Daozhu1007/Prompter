import { _electron as electron, chromium, expect } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

// Real Electron, preload, filesystem and renderer. The native picker is
// substituted with synthetic selections; the First-Move brain is the
// deterministic stand-in (`provider: "mock"` via PROMPTER_NEXT_LLM_CONFIG),
// so the whole product loop runs offline. PROMPTER_SMOKE_REAL=1 adds one
// extra launch against the REAL default-intelligence provider (the quiz
// sentence only; cost: one model call).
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
const mockConfig = path.join(runRoot, "mock-llm.json");
await fs.writeFile(
  mockConfig,
  JSON.stringify({
    provider: "mock",
    model: "mock-brain",
    apiKey: "mock-local-only",
  }),
);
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
// Launch A: a development checkout with NO default intelligence must show an
// honest developer bootstrap state — never a consumer config wall (§34).
// ---------------------------------------------------------------------------
app = await electron.launch({
  args: [path.join(root, "dist-electron/electron/next-main.js")],
  cwd: root,
  env: {
    ...baseEnv(),
    PROMPTER_NEXT_DISABLE_DEFAULT_LLM: "1",
    PROMPTER_NEXT_DATA_DIR: path.join(runRoot, "app-data-a"),
  },
  timeout: 120_000,
});
try {
  const page = await app.firstWindow({ timeout: 120_000 });
  page.on("pageerror", (e) => failures.push(`A: ${e.message}`));
  await page.waitForLoadState("domcontentloaded");
  await expect(page.getByRole("note")).toContainText(
    "没有可用的默认智能",
  );
  await page
    .getByLabel("你想把什么事情办成？", { exact: true })
    .fill("随便一个模糊的目标");
  await page.getByRole("button", { name: "开始处理", exact: true }).click();
  await expect(page.getByLabel("对话")).toContainText(
    "还没有可用的默认智能",
  );
  assert.equal(
    await page.getByText("正在处理的这件事", { exact: true }).count(),
    0,
  );
  await page
    .locator("[data-next-theme]")
    .evaluate((el) => el.setAttribute("data-next-theme", "light"));
  await page.screenshot({
    path: path.join(shots, "08-dev-bootstrap.png"),
    fullPage: true,
    animations: "disabled",
  });
} finally {
  await app.close();
}

// ---------------------------------------------------------------------------
// Launch B: mock-brain full product loop.
// ---------------------------------------------------------------------------
app = await electron.launch({
  args: [path.join(root, "dist-electron/electron/next-main.js")],
  cwd: root,
  env: {
    ...baseEnv(),
    PROMPTER_NEXT_DATA_DIR: data,
    PROMPTER_NEXT_LLM_CONFIG: mockConfig,
  },
  timeout: 120_000,
});
try {
  const page = await app.firstWindow({ timeout: 120_000 });
  page.on("pageerror", (e) => failures.push(`B: ${e.message}`));
  await page.waitForLoadState("domcontentloaded");
  // The dev banner must NOT appear when default intelligence resolves.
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
  await expect(page.getByText("懂了，按你刚说的来")).toBeVisible();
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
    brain: "mock (deterministic stand-in via PROMPTER_NEXT_LLM_CONFIG)",
    scenarios: [
      "A: no default intelligence → developer bootstrap state, goal preserved",
      "§30 quiz sentence → request_material first move with contextual picker",
      "§12 material chosen → auto read-only inspection",
      "§32 correction updates the goal; picker card does not insist",
      "trust loop: preview → cancel → confirm → verified shadow copy + receipt",
      "§31 material-first → inspect_material, no repeated material request",
      "§33 direct questions stay lightweight (offline + brain answer)",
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
// Optional launch C: the REAL brain on the Owner's sentence (one model call).
// ---------------------------------------------------------------------------
if (process.env.PROMPTER_SMOKE_REAL === "1") {
  app = await electron.launch({
    args: [path.join(root, "dist-electron/electron/next-main.js")],
    cwd: root,
    env: { ...baseEnv(), PROMPTER_NEXT_DATA_DIR: path.join(runRoot, "app-data-real") },
    timeout: 120_000,
  });
  try {
    const page = await app.firstWindow({ timeout: 120_000 });
    page.on("pageerror", (e) => failures.push(`C: ${e.message}`));
    await page.waitForLoadState("domcontentloaded");
    assert.equal(await page.getByRole("note").count(), 0);
    await page
      .getByLabel("你想把什么事情办成？", { exact: true })
      .fill(quiz);
    await page.getByRole("button", { name: "开始处理", exact: true }).click();
    // Only the move kind is asserted; wording belongs to the model.
    await expect(
      page.locator('[data-move="request_material"]'),
    ).toBeVisible({ timeout: 60_000 });
    const card = await page
      .locator('[data-move="request_material"]')
      .innerText();
    await page.screenshot({
      path: path.join(shots, "10-real-quiz.png"),
      fullPage: true,
    });
    console.log(
      JSON.stringify({ real: true, quizResponse: card.slice(0, 400) }, null, 2),
    );
    assert.deepEqual(failures, []);
  } finally {
    await app?.close();
  }
}
