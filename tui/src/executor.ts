import fs from "node:fs";
import path from "node:path";
import { PiEngine, type RunEvent } from "./engine.ts";

/**
 * Clean executor: a fresh Pi subprocess with its own system prompt. The raw
 * request is deliberately absent from its context — it sees the work order's
 * prompter-brief block plus the run directory contract, nothing else.
 */

export interface ExecutorOptions {
  root: string;
  agentDir: string;
  /** Directory holding EXECUTOR.md (the installation's agent dir). */
  promptsDir: string;
  model: string;
  logsDir: string;
  runDir: string;
  woPath: string;
  brief: string;
  onEvent?: (event: RunEvent) => void;
  /** Receives the child engine so the UI can abort it. */
  onEngine?: (engine: PiEngine) => void;
}

export interface ExecutorResult {
  aborted: boolean;
  text: string;
  toolCalls: number;
  inputChars: number;
  stderr: string[];
}

export function resultFile(runDir: string): string {
  return path.join(runDir, "RESULT.md");
}

export function stopFile(runDir: string): string {
  return path.join(runDir, "STOP.md");
}

export function readOutcome(runDir: string): {
  kind: "result" | "stop" | "none";
  path: string | null;
  text: string;
} {
  const result = resultFile(runDir);
  if (fs.existsSync(result)) {
    return { kind: "result", path: result, text: fs.readFileSync(result, "utf8") };
  }
  const stop = stopFile(runDir);
  if (fs.existsSync(stop)) {
    return { kind: "stop", path: stop, text: fs.readFileSync(stop, "utf8") };
  }
  return { kind: "none", path: null, text: "" };
}

/**
 * The run contract is mechanical: it only names where to write the outcome
 * file. It adds no content and never restates the request. It is appended
 * after the brief so it is the last instruction the executor reads.
 */
export function buildExecutorPrompt(brief: string, woPath: string, runDir: string): string {
  return [
    "WORK ORDER: " + woPath,
    "RUN DIRECTORY: " + runDir,
    "",
    "Execute the work order below. It is your only task source.",
    "",
    "--- WORK ORDER BRIEF (prompter-brief) ---",
    brief,
    "",
    "--- END OF WORK ORDER BRIEF ---",
    "",
    "RUN CONTRACT (required, mechanical):",
    "- When the work is complete or stopped, write ONE outcome file:",
    "  - " + resultFile(runDir) + " — steps attempted, artifact paths, verification command + observed result, open items.",
    "  - " + stopFile(runDir) + " — only if a stop condition in the brief triggered; quote the condition and what you saw.",
    "- Use absolute paths or repository-relative paths that exist on disk.",
    "- Do not summarize instead of executing. Do not ask for authorization; the work order records the authorization state as authoritative.",
    "- A run without RESULT.md or STOP.md is graded FAIL, even if the artifact exists.",
  ].join("\n");
}

export async function runExecutor(options: ExecutorOptions): Promise<ExecutorResult> {
  const prompt = buildExecutorPrompt(options.brief, options.woPath, options.runDir);
  const engine = new PiEngine({
    root: options.root,
    agentDir: options.agentDir,
    model: options.model,
    logsDir: options.logsDir,
    tools: ["read", "bash", "edit", "write", "grep", "find", "ls"],
    systemPrompt: path.join(options.promptsDir, "EXECUTOR.md"),
  });

  options.onEngine?.(engine);

  try {
    const result = await engine.prompt(prompt, options.onEvent);
    return {
      aborted: result.aborted,
      text: result.text,
      toolCalls: result.toolCalls,
      inputChars: prompt.length,
      stderr: engine.recentStderr,
    };
  } finally {
    engine.dispose();
  }
}
