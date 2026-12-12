/**
 * Headless compile E2E: the same modules the TUI wires together.
 *
 *   PROMPTER_E2E=1 node test/e2e-plan.ts ["request"] [--keep] [--run]
 *
 * Default is compile-only (work order + handoff). `--run` additionally uses
 * the clean executor and judge (experimental). Costs model calls, so it is
 * gated behind PROMPTER_E2E=1 and never runs as part of `npm test`.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { PiEngine } from "../src/engine.ts";
import { runExecutor } from "../src/executor.ts";
import { writeHandoff } from "../src/handoff.ts";
import { createRun, recordApproval, setState, writeMeta } from "../src/plan.ts";
import { buildCompilePrompt, prepareRequest } from "../src/prompt.ts";
import { verify } from "../src/verdict.ts";
import {
  countManualItems,
  extractBrief,
  findFreshWorkOrder,
  repairStoredRequest,
  sha256Hex,
  validateWorkOrder,
} from "../src/workorders.ts";
import { loadConfig, migrateLegacyModels } from "../src/config.ts";
import { ensureWorkspace } from "../src/workspace.ts";

const argv = process.argv.slice(2);
const keep = argv.includes("--keep");
const runMode = argv.includes("--run");
const explicitRoot = argv.find((arg) => arg.startsWith("--root="))?.slice("--root=".length);
const request =
  argv.find((arg) => !arg.startsWith("-")) ?? "在仓库根目录创建 hello.txt，内容为 hello";

if (process.env.PROMPTER_E2E !== "1") {
  console.log("e2e skipped: set PROMPTER_E2E=1 to spend model calls");
  process.exit(0);
}

const root = explicitRoot
  ? path.resolve(explicitRoot)
  : fs.mkdtempSync(path.join(os.tmpdir(), "prompter-e2e-"));
ensureWorkspace(root);
if (!explicitRoot) {
  execFileSync("git", ["init", "-q"], { cwd: root });
}
try {
  migrateLegacyModels(root);
} catch {
  // ignore broken legacy config
}

const config = loadConfig(root);
const model = process.env.PROMPTER_MODEL ?? config.model;
if (!model) {
  throw new Error("no model configured; run `prompter` and use /model first");
}

const promptsDir = path.join(config.appRoot, "agent");
const paths = {
  workorders: path.join(root, ".prompter", "workorders"),
  logs: path.join(root, ".prompter", "logs"),
};
const prepared = prepareRequest(request);
const run = createRun(root, prepared);

console.log("run", run.id);
console.log("request", prepared.raw.split(/\r?\n/)[0]);

const startedAt = Date.now();
let wo = null;
let validation = null;
let issues: string[] = [];
let previousKey = "";
const outputPath = path.join(paths.workorders, `WO-${prepared.id}.md`);

for (let attempt = 0; attempt < 3 && !wo; attempt++) {
  const prompt = buildCompilePrompt(prepared.raw, prepared.sha, {
    runId: run.id,
    outputPath,
    issues: issues.length > 0 ? issues : null,
  });
  fs.mkdirSync(paths.logs, { recursive: true });
  fs.writeFileSync(path.join(paths.logs, `sent-${prepared.id}-${attempt}.txt`), prompt, "utf8");

  const engine = new PiEngine({
    root,
    agentDir: config.agentDir,
    model,
    logsDir: paths.logs,
    tools: ["write"],
    systemPrompt: path.join(promptsDir, "SYSTEM.md"),
  });
  let result;
  try {
    result = await engine.prompt(prompt);
  } finally {
    engine.dispose();
  }
  if (result.aborted) throw new Error("compile aborted");

  const fresh = findFreshWorkOrder(root, prepared.sha, startedAt);
  if (!fresh) throw new Error("compiler wrote no work order");
  const rawWo = fs.readFileSync(fresh.path, "utf8");
  repairStoredRequest(root, run.dir, prepared.raw, prepared.sha);
  const checked = validateWorkOrder(rawWo, prepared.raw, prepared.sha, root);
  if (checked.ok) {
    wo = fresh;
    validation = checked;
    break;
  }
  issues = checked.issues;
  console.error("[validate]", checked.issues.join(" | "));

  const key = [...checked.issues].sort().join("\n");
  if (key === previousKey) throw new Error("the same validation issues came back twice");
  previousKey = key;
}

if (!wo || !validation) throw new Error("work order failed validation");

const rawWo = fs.readFileSync(wo.path, "utf8");
run.wo = wo;
run.woRaw = rawWo;
run.woSha256 = sha256Hex(rawWo);
const brief = extractBrief(rawWo);
if (!brief) throw new Error("empty prompter-brief");

setState(run, "PLAN_REVIEW");
writeMeta(root, run);

const handoff = writeHandoff(root, run, brief);
const execBytes = fs.readFileSync(handoff.execFile);
if (!execBytes.equals(Buffer.from(brief, "utf8"))) {
  throw new Error("exec.md is not byte-identical to the brief");
}

console.log("work order", wo.path);
console.log("anchors", wo.anchors.length);
console.log("manual", countManualItems(rawWo));
console.log("brief", brief.length);
console.log("handoff", handoff.dir);
console.log("byteIdentical", true);

if (runMode) {
  recordApproval(root, run, rawWo, 0, countManualItems(rawWo), brief.length);
  setState(run, "EXECUTING");
  const executed = await runExecutor({
    root,
    agentDir: config.agentDir,
    promptsDir,
    model,
    logsDir: paths.logs,
    runDir: run.dir,
    woPath: wo.path,
    brief,
  });
  run.executorInputChars = executed.inputChars;
  console.log("executor", `tools=${executed.toolCalls} input=${executed.inputChars} aborted=${executed.aborted}`);

  setState(run, "VERIFYING");
  const verdict = await verify({
    root,
    agentDir: config.agentDir,
    promptsDir,
    model,
    logsDir: paths.logs,
    run,
  });
  setState(run, "DONE");
  writeMeta(root, run);
  console.log("WORK", verdict.workOrderVerdict);
  console.log("META", verdict.metaVerdict);
  console.log("FIDELITY", verdict.fidelity);
  if (verdict.metaVerdict !== "PASS") process.exitCode = 2;
}

if (!keep && !explicitRoot) {
  fs.rmSync(root, { recursive: true, force: true });
}
