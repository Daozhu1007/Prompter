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
import type { Component, OverlayHandle, TuiAltScreen } from "@earendil-works/pi-tui";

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

const state: { layout: Component | null; overlay: Component | null } = {
  layout: null,
  overlay: null,
};
const fake = {
  terminal: {
    rows: 40,
    columns: 120,
    setTitle: () => undefined,
  },
  start: () => undefined,
  stop: () => undefined,
  requestRender: () => undefined,
  setFocus: () => undefined,
  addInputListener: () => undefined,
  setLayoutRoot: (component: Component) => {
    state.layout = component;
  },
  showOverlay: (component: Component) => {
    state.overlay = component;
    return { hide: () => undefined } as unknown as OverlayHandle;
  },
} as unknown as TuiAltScreen;

const app = new PrompterApp({
  workspace,
  appRoot: config.appRoot,
  config,
  tui: fake,
  history,
});
app.start();

if (plan) {
  const entry = listRunEntries(workspace)[0];
  if (!entry) throw new Error("no run to show");
  const run = readRun(workspace, entry.runId);
  if (!run) throw new Error("run metadata could not be read");
  (app as unknown as { showPlan: (value: typeof run) => void }).showPlan(run);
}

const target = state.overlay ?? state.layout;
const lines = target ? target.render(120) : [];
if (lines.length === 0) throw new Error("TUI rendered no lines");
console.log("rendered lines", lines.length, state.overlay ? "(overlay)" : "(layout)");
console.log(lines.slice(0, 6).join("\n"));
app.dispose();
if (!explicit) fs.rmSync(workspace, { recursive: true, force: true });
