import fs from "node:fs";
import path from "node:path";
import { ProcessTerminal, TuiAltScreen } from "@earendil-works/pi-tui";

import { PrompterApp } from "./app.ts";
import { copyText } from "./clipboard.ts";
import { loadConfig, migrateLegacyModels } from "./config.ts";
import { appRoot, ensureWorkspace, workspaceRoot } from "./workspace.ts";

const workspace = workspaceRoot();
const root = appRoot();
const paths = ensureWorkspace(workspace);

// One-time migration from the old repo-local agent/models.json. It preserves
// every provider/model and keeps the key inline in the generated models.json.
try {
  migrateLegacyModels(workspace);
} catch {
  // A broken legacy file must not prevent the TUI from starting.
}

const config = loadConfig(workspace);
const history = process.argv.slice(2).some((arg) => arg === "-r" || arg === "--history" || arg === "--resume");

const terminal = new ProcessTerminal();
const tui = new TuiAltScreen(terminal, false, paths.logs, {
  mouse: true,
  // Selection is inert until Ctrl+C, like a normal terminal. Copying on mouse
  // release made Ctrl+C ambiguous: by then the text was already on the
  // clipboard, so the key fell through to "clear / quit".
  copyOnSelect: false,
  // The terminal sends one event per wheel notch; one line per notch feels
  // stuck. Five lines matches a desktop editor, and Alt+wheel still multiplies.
  wheelScrollLines: 5,
  copySelection: async (text) => {
    try {
      await copyText(text);
      return true;
    } catch {
      return false;
    }
  },
});

const app = new PrompterApp({
  workspace,
  appRoot: root,
  config,
  tui,
  history,
});

process.on("uncaughtException", (error) => {
  try {
    app.dispose();
  } catch {
    try {
      tui.stop();
    } catch {
      // terminal may already be restored
    }
  }
  // eslint-disable-next-line no-console
  console.error(error);
  process.exit(1);
});

// Windows terminals can deliver Ctrl+C as SIGINT in addition to the raw key
// sequence. The editor owns the key (clear editor / exit on second press), so
// keep the process alive instead of letting the signal tear down the TUI.
process.on("SIGINT", () => {
  if (process.env.PROMPTER_DEBUG_INPUT) {
    try {
      fs.appendFileSync(path.join(paths.logs, "input.log"), "SIGINT\n", "utf8");
    } catch {
      // debug logging only
    }
  }
});

app.start();
