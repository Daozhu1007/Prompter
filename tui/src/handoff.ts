import fs from "node:fs";
import path from "node:path";

import type { RunRecord } from "./plan.ts";

/**
 * Handoff is a directory, not a chat message: the full work order, the exact
 * brief bytes, and a README that explains the ways to use it. `exec.md` is
 * byte-identical to `prompter-brief` so copy/paste and `pi -p` agree.
 */

export interface Handoff {
  dir: string;
  woFile: string;
  execFile: string;
  readmeFile: string;
  briefBytes: number;
}

function readme(run: RunRecord, woName: string): string {
  const woPath = run.wo?.path ?? woName;
  return [
    "# Handoff — " + run.id,
    "",
    "| file | content |",
    "| --- | --- |",
    "| `WO.md` | full work order (byte-identical to the compiled file) |",
    "| `exec.md` | `prompter-brief` block, byte-identical; this is what an executor receives |",
    "",
    "Work order source: `" + woPath + "`",
    "Request sha256: `" + run.request.sha + "`",
    "",
    "## 1. ZCode Plan Mode (preferred)",
    "",
    "With the Prompter plugin installed, open the same workspace in ZCode,",
    "switch to Plan mode, and type:",
    "",
    "```",
    "/prompter " + run.request.sha.slice(0, 8),
    "```",
    "",
    "The model reads this work order and refines it with read-only exploration.",
    "Approve the plan when it matches; approval is a quality gate, not an",
    "authorization step.",
    "",
    "Without the plugin, paste the whole of `exec.md` as the first message of a",
    "Plan mode session.",
    "",
    "## 2. ZCode Agent",
    "",
    "New session, Agent mode, paste `exec.md` as the first message. The agent",
    "sees only the brief, not the original request.",
    "",
    "## 3. Pi",
    "",
    "```",
    "pi -p \"$(cat exec.md)\"",
    "```",
    "",
    "## Notes",
    "",
    "- `exec.md` contains no raw request text; the request lives in `.prompter/requests/request-<sha8>.txt`. The copy under `runs/<id>/` is working state and may be rewritten by the host.",
    "- META_VERDICT belongs to a judge or the user, never to the executor.",
    "",
  ].join("\n");
}

export function writeHandoff(root: string, run: RunRecord, brief: string): Handoff {
  if (!run.woRaw) throw new Error("cannot export a run without a work order");
  const dir = path.join(run.dir, "handoff");
  fs.mkdirSync(dir, { recursive: true });

  const woFile = path.join(dir, "WO.md");
  const execFile = path.join(dir, "exec.md");
  const readmeFile = path.join(dir, "README.md");

  fs.writeFileSync(woFile, run.woRaw, "utf8");
  fs.writeFileSync(execFile, brief, "utf8");
  fs.writeFileSync(readmeFile, readme(run, run.wo?.name ?? "WO.md"), "utf8");

  return {
    dir,
    woFile,
    execFile,
    readmeFile,
    briefBytes: Buffer.byteLength(brief, "utf8"),
  };
}
