#!/usr/bin/env node
/**
 * Launcher for a packaged install (`npx`, `npm i -g`, install script).
 *
 * Mirrors prompter.cmd: no arguments opens the TUI, flags go to the headless
 * CLI, and -r/--history/--resume open the TUI history view. Uses the compiled
 * build when present, then falls back to the TypeScript sources, which run
 * outside node_modules.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);

const historyFlags = new Set(["-r", "--history", "--resume"]);
const wantsTui = argv.length === 0 || argv.includes("--tui") || argv.some((a) => historyFlags.has(a));

const distDir = path.join(root, "tui", "dist");
const built = fs.existsSync(path.join(distDir, "cli.js"));
const base = built ? distDir : path.join(root, "tui", "src");
const ext = built ? ".js" : ".ts";
const entry = path.join(base, wantsTui ? `main${ext}` : `cli${ext}`);
const args = argv.filter((a) => a !== "--tui");

const child = spawn(process.execPath, [entry, ...args], {
  stdio: "inherit",
  env: { ...process.env, PROMPTER_APP_ROOT: root },
});

child.on("error", (error) => {
  console.error(`prompter: ${error.message}`);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
