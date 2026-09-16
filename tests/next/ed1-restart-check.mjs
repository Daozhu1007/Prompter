import { _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

/**
 * ED-1 restart-behavior check (§19): relaunch the real app on the SAME data
 * dir a finished delegation ran in. The card must come back showing the
 * goal, the last verified result, and an honest "worker is no longer
 * running / nothing auto-resumed" story — without any model call.
 *
 *   node tests/next/ed1-restart-check.mjs <dataDir> <outPng>
 */

const dataDir = process.argv[2];
const outPng = process.argv[3] ?? path.join("docs", "next", "screenshots", "25-restart.png");
if (!dataDir) throw new Error("usage: node tests/next/ed1-restart-check.mjs <dataDir> [outPng]");

const ROOT = process.cwd();
const app = await electron.launch({
  args: [path.join(ROOT, "dist-electron/electron/next-main.js")],
  cwd: ROOT,
  env: { ...process.env, PROMPTER_NEXT_DATA_DIR: dataDir },
  timeout: 120_000,
});
try {
  const page = await app.firstWindow({ timeout: 120_000 });
  await page.waitForLoadState("domcontentloaded");
  await page.waitForSelector("textarea", { timeout: 120_000 });
  const card = page.getByLabel("执行进度", { exact: true });
  await card.waitFor({ state: "visible", timeout: 30_000 });
  const stage = await card.getAttribute("data-stage");
  const text = (await card.textContent()) ?? "";
  const state = await page.evaluate(() => window.prompterNext.delegateState());
  await page.locator("[data-next-theme]").evaluate((el) => el.setAttribute("data-next-theme", "light"));
  await page.screenshot({ path: outPng, fullPage: true });
  console.log(
    JSON.stringify(
      {
        restoredStage: stage,
        restartedAfterAppRestart: state.restartedAfterAppRestart,
        workerRunning: state.workerRunning,
        goal: state.goal,
        hasReview: Boolean(state.review),
        hasModelVerified: state.modelVerified,
        cardMentionsNoAutoResume: /不会自动恢复/.test(text),
        cardMentionsGoal: text.includes(state.goal.slice(0, 10)),
      },
      null,
      2,
    ),
  );
} finally {
  await app.close();
}
