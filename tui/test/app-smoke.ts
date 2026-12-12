/**
 * Non-interactive TUI smoke: constructs the real app with a fake terminal and
 * renders one frame. Catches constructor/render errors without a PTY.
 *
 *   node test/app-smoke.ts
 *   node test/app-smoke.ts --workspace=D:\Code\_tmp\ws-kean --history
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TuiAltScreen, stripTerminalSequences } from "@earendil-works/pi-tui";
import { FakeTerminal } from "./terminal.ts";

import { PrompterApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { listRunEntries } from "../src/history.ts";
import { readRun } from "../src/plan.ts";
import { ensureWorkspace } from "../src/workspace.ts";

const argv = process.argv.slice(2);
const explicit = argv.find((arg) => arg.startsWith("--workspace="))?.slice("--workspace=".length);
const history = argv.includes("--history");
const plan = argv.includes("--plan");
const workspace = explicit
  ? path.resolve(explicit)
  : fs.mkdtempSync(path.join(os.tmpdir(), "prompter-smoke-"));
ensureWorkspace(workspace);
const config = loadConfig(workspace);

const tui = new TuiAltScreen(new FakeTerminal(120, 40));
const app = new PrompterApp({
  workspace,
  appRoot: config.appRoot,
  config,
  tui,
  history,
});
try {
  app.start();

  if (plan) {
    const entry = listRunEntries(workspace)[0];
    if (!entry) throw new Error("no run to show");
    const run = readRun(workspace, entry.runId);
    if (!run) throw new Error("run metadata could not be read");
    (app as unknown as { showPlan: (value: typeof run) => void }).showPlan(run);
  }

  tui.renderNow(true);
  const lines = tui.getScreenLines().map((line) => stripTerminalSequences(line).trimEnd());
  if (!lines.some(Boolean)) throw new Error("TUI rendered no lines");
  console.log("rendered lines", lines.length, tui.hasOverlay() ? "(overlay)" : "(layout)");
  console.log(lines.join("\n"));
} finally {
  app.dispose();
  if (!explicit) fs.rmSync(workspace, { recursive: true, force: true });
}
