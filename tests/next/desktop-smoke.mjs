import { _electron as electron, chromium, expect } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

// Real Electron, preload, filesystem and renderer. Only the native picker is
// substituted, with synthetic user selections; there is no app test IPC.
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
const env = { ...process.env, PROMPTER_NEXT_DATA_DIR: data };
delete env.ELECTRON_RUN_AS_NODE;
const failures = [];
let app;
let browser;
const digest = async (p) =>
  createHash("sha256")
    .update(await fs.readFile(p))
    .digest("hex");
try {
  app = await electron.launch({
    args: [path.join(root, "dist-electron/electron/next-main.js")],
    cwd: root,
    env,
    timeout: 120_000,
  });
  const page = await app.firstWindow({ timeout: 120_000 });
  page.on("pageerror", (e) => failures.push(e.message));
  await page.waitForLoadState("domcontentloaded");
  await expect(
    page.getByRole("heading", { name: "你想把什么事情办成？" }),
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

  // D: no model, no scope, no analysis ceremony.
  const started = Date.now();
  await page
    .getByLabel("你想把什么事情办成？", { exact: true })
    .fill("DeepSeek 官网");
  await page.getByRole("button", { name: "开始处理", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "打开 deepseek.com" }),
  ).toHaveAttribute("href", "https://www.deepseek.com/");
  const directMs = Date.now() - started;
  assert.equal(await page.getByLabel("查看结果", { exact: true }).count(), 0);
  assert.equal(await page.getByLabel("材料范围", { exact: true }).count(), 0);
  assert.equal(
    await page.getByText("正在处理的这件事", { exact: true }).count(),
    0,
  );
  await page.screenshot({
    path: path.join(shots, "03-direct.png"),
    fullPage: true,
  });

  async function start(goal, chosen, kind = "folder") {
    await page
      .getByRole("button", { name: "Prompter · 开始另一件事", exact: true })
      .click();
    await app.evaluate(({ dialog }, paths) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: paths,
      });
    }, chosen);
    await page
      .getByRole("button", {
        name: kind === "folder" ? "选文件夹" : "加文件",
        exact: true,
      })
      .click();
    await expect(page.getByLabel("材料范围", { exact: true })).toBeVisible();
    await page.getByLabel("你想把什么事情办成？", { exact: true }).fill(goal);
    await page.getByRole("button", { name: "开始处理", exact: true }).click();
    await expect(page.getByLabel("查看结果", { exact: true })).toBeVisible();
  }
  const source = path.join(fixture, "mess", "001.md");
  const before = await digest(source);
  const seeStarted = Date.now();
  await start("这个文件夹太乱了，帮我看看。", [path.join(fixture, "mess")]);
  const seeMs = Date.now() - seeStarted;
  await expect(page.getByText("本次可见 7 项", { exact: false })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "我直接看到的", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("尚未修改任何文件。正文先在本机筛查，不自动发送给模型。", {
      exact: true,
    }),
  ).toBeVisible();
  await page.screenshot({
    path: path.join(shots, "04-local-evidence.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "看一下怎么做", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  assert.equal(
    await fs.stat(path.join(data, "receipts")).then(
      () => true,
      () => false,
    ),
    false,
  );
  await page.screenshot({
    path: path.join(shots, "05-preview.png"),
    fullPage: false,
  });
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
    path: path.join(shots, "06-verified.png"),
    fullPage: true,
  });

  // B: real local log; no fake reproduction or repair.
  await start("AI 做的东西坏了，修了好几遍还是不行。", [
    path.join(fixture, "project"),
  ]);
  await expect(page.getByText(/记载：TypeError/)).toBeVisible();
  await expect(page.getByText(/我还没有运行这个项目/)).toBeVisible();
  assert.equal(
    await page
      .getByRole("button", { name: "看一下怎么做", exact: true })
      .count(),
    0,
  );
  await page
    .getByRole("button", { name: "整理成下一步清单", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "下一步清单", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: path.join(shots, "07-project.png"),
    fullPage: true,
  });

  // C: individual file picker; factual requirements, source lines and actual AI rule.
  await start(
    "这个周五要交，老师的东西都在这里。",
    [
      path.join(fixture, "assignment", "老师要求.md"),
      path.join(fixture, "assignment", "现场记录.txt"),
    ],
    "files",
  );
  await expect(
    page.getByText(/写明：提交截止：2026-09-18 17:00/),
  ).toBeVisible();
  await page.getByText(/还有 \d+ 条依据/).click();
  await expect(
    page.getByText(/写明：允许使用 AI 整理结构和修改表达/),
  ).toBeVisible();
  await page.screenshot({
    path: path.join(shots, "08-assignment.png"),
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
  const iframe = await page.evaluate(async () => {
    const f = document.createElement("iframe");
    f.src = location.href;
    document.body.appendChild(f);
    return true;
  });
  assert.equal(iframe, true);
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
      browserPage.getByRole("heading", { name: "你想把什么事情办成？" }),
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
    directMs,
    seeMs,
    scenarios: [
      "A: verified real shadow copy",
      "B: local log and bounded handoff",
      "C: sourced requirements including AI permission",
      "D: direct answer without session ceremony",
    ],
    checks: [
      "cancel/no source writes",
      "receipt digest",
      "forged scope denied",
      "external material consent enforced",
      "subframe denied",
      "375/768/1024/1440px no horizontal overflow",
      "light/dark screenshots",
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
