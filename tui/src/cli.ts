/**
 * Headless Prompter CLI. Same compiler as the TUI, no terminal required.
 *
 *   prompter "请求"                  compile → work order + handoff
 *   prompter --list                  list runs in this workspace
 *   prompter -r                      open the TUI history
 *   prompter --run "请求"            compile → execute → judge (experimental)
 *   prompter --root <dir> "请求"      compile into another workspace
 *   prompter --model <id> "请求"      override the model
 *   prompter --no-evidence "请求"     skip the read-only evidence stage
 *
 * Exit codes: 0 ok, 2 no work order / validation failure, 3 invalid usage.
 */
import fs from "node:fs";
import path from "node:path";

import { PiEngine, bundledPiCli } from "./engine.ts";
import { collectEvidence, shouldCollectEvidence } from "./evidence.ts";
import { runExecutor } from "./executor.ts";
import { writeHandoff } from "./handoff.ts";
import { listRunEntries } from "./history.ts";
import {
  createRun,
  recordApproval,
  setState,
  writeMeta,
} from "./plan.ts";
import { buildCompilePrompt, prepareRequest } from "./prompt.ts";
import { verify } from "./verdict.ts";
import {
  countManualItems,
  extractBrief,
  findFreshWorkOrder,
  repairStoredRequest,
  sha256Hex,
  validateWorkOrder,
} from "./workorders.ts";
import {
  loadConfig,
  migrateLegacyModels,
  type LoadedConfig,
} from "./config.ts";
import { appRoot, ensureWorkspace, workspaceRoot } from "./workspace.ts";

interface Options {
  request: string;
  root: string;
  model: string | null;
  run: boolean;
  evidence: boolean;
  list: boolean;
  lang: string | null;
}

function usage(): string {
  return [
    "usage: prompter [--run] [--root <dir>] [--model <id>] [--no-evidence] [--lang <auto|zh|en>] <request>",
    "",
    "  prompter \"请求\"              compile the request into a work order + handoff",
    "  prompter --list              list runs in this workspace",
    "  prompter -r                  open the TUI history",
    "  prompter --doctor            print the runtime, bundled Pi and workspace paths",
    "  prompter --run \"请求\"        compile, execute with a clean executor, judge (experimental; no trust gate)",
    "  prompter                      (no args) opens the TUI",
  ].join("\n");
}

function doctor(): void {
  const pkg = path.join(appRoot(), "tui", "package.json");
  let version = "0.0.0";
  try {
    version = (JSON.parse(fs.readFileSync(pkg, "utf8")) as { version?: string }).version ?? version;
  } catch {
    // keep the placeholder
  }
  const pi = bundledPiCli();
  console.log(`prompter     ${version}`);
  console.log(`node         ${process.versions.node}`);
  console.log(`app root     ${appRoot()}`);
  console.log(`pi runtime   ${pi ?? "not bundled; run npm install, or install pi globally"}`);
  console.log(`workspace    ${workspaceRoot()}`);
  console.log(`work orders  ${path.join(workspaceRoot(), ".prompter", "workorders")}`);
}

function parseArgs(argv: string[]): Options | null {
  let root = workspaceRoot();
  let model: string | null = null;
  let run = false;
  let evidence = true;
  let list = false;
  let lang: string | null = null;
  const words: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--help" || arg === "-h") {
      console.log(usage());
      return null;
    }
    if (arg === "--doctor") {
      doctor();
      return null;
    }
    if (arg === "--version" || arg === "-v") {
      const pkg = path.join(appRoot(), "tui", "package.json");
      try {
        const parsed = JSON.parse(fs.readFileSync(pkg, "utf8")) as { version?: string };
        console.log(parsed.version ?? "0.0.0");
      } catch {
        console.log("0.0.0");
      }
      return null;
    }
    if (arg === "--list") {
      list = true;
      continue;
    }
    if (arg === "--run") {
      run = true;
      continue;
    }
    if (arg === "--no-evidence") {
      evidence = false;
      continue;
    }
    if (arg === "--root") {
      const value = argv[++i];
      if (!value) throw new Error("--root needs a directory");
      root = path.resolve(value);
      continue;
    }
    if (arg === "--model") {
      const value = argv[++i];
      if (!value) throw new Error("--model needs a model id");
      model = value;
      continue;
    }
    if (arg === "--lang") {
      const value = argv[++i];
      if (!value) throw new Error("--lang needs auto, zh or en");
      lang = value;
      continue;
    }
    words.push(arg);
  }

  const request = words.join(" ").trim();
  if (!list && !request) {
    console.error(usage());
    return null;
  }
  return { request, root, model, run, evidence, list, lang };
}

function line(label: string, value: string): void {
  console.log(`${label.padEnd(12)} ${value}`);
}

function resolveModel(options: Options, config: LoadedConfig): string | null {
  const model = options.model ?? process.env.PROMPTER_MODEL ?? config.model;
  return model?.trim() || null;
}

function printRuns(root: string): void {
  const entries = listRunEntries(root);
  if (entries.length === 0) {
    console.log("no runs in this workspace");
    return;
  }
  for (const entry of entries) {
    const id = entry.requestSha.slice(0, 8) || entry.runId.slice(-8);
    line("id", `${id}  ${entry.status}`);
    console.log(`             ${entry.startedAt}  ${entry.requestFirstLine}`);
    if (entry.woPath) console.log(`             ${entry.woPath}`);
  }
}

async function main(): Promise<void> {
  let options: Options | null;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(usage());
    process.exitCode = 3;
    return;
  }
  if (!options) return;

  if (options.lang === "auto" || options.lang === "zh" || options.lang === "en") {
    process.env.PROMPTER_LANG = options.lang;
  }

  const root = options.root;
  ensureWorkspace(root);
  try {
    migrateLegacyModels(root);
  } catch {
    // continue with whatever config exists
  }

  if (options.list) {
    printRuns(root);
    return;
  }

  const config = loadConfig(root);
  const model = resolveModel(options, config);
  if (!model) {
    console.error("no model configured. Run `prompter` and use /model to add one.");
    process.exitCode = 3;
    return;
  }

  const promptsDir = path.join(config.appRoot, "agent");
  const logsDir = path.join(root, ".prompter", "logs");
  const paths = {
    workorders: path.join(root, ".prompter", "workorders"),
    requests: path.join(root, ".prompter", "requests"),
  };
  fs.mkdirSync(paths.workorders, { recursive: true });
  fs.mkdirSync(paths.requests, { recursive: true });
  fs.mkdirSync(logsDir, { recursive: true });

  const prepared = prepareRequest(options.request);
  const run = createRun(root, prepared);
  line("run", run.id);
  line("id", prepared.id);
  line("request sha", prepared.sha);

  // ---- optional evidence ----
  let evidence: string | null = null;
  if (options.evidence && shouldCollectEvidence(prepared.raw)) {
    setState(run, "EVIDENCE");
    console.log("[evidence] read-only scan…");
    try {
      const result = await collectEvidence({
        root,
        agentDir: config.agentDir,
        promptsDir,
        model,
        logsDir,
        runDir: run.dir,
        raw: prepared.raw,
      });
      if (result.text) {
        evidence = result.text;
        run.evidencePath = result.path;
        run.evidenceChars = result.chars;
        line("evidence", `${result.chars} chars → ${path.basename(result.path)}`);
      }
    } catch (error) {
      console.error(
        "[evidence] failed, compiling without it: " +
          (error instanceof Error ? error.message : String(error)),
      );
    }
  }

  // ---- compile ----
  setState(run, "COMPILING");
  let wo = null;
  let validation = null;
  let issues: string[] = [];
  const startedAt = Date.now();
  const outputPath = path.join(paths.workorders, `WO-${prepared.id}.md`);
  const repairRun = (): void => {
    const result = repairStoredRequest(root, run.dir, prepared.raw, prepared.sha);
    for (const action of result.actions) console.log(`[host repair] ${action}`);
    if (result.error) console.error(`[host repair] ${result.error}`);
  };
  repairRun();

  let previousKey = "";
  for (let attempt = 0; attempt < 3 && !wo; attempt++) {
    if (attempt > 0) console.log(`[compile] retry ${attempt + 1} fixing ${issues.length} issue(s)`);
    const prompt = buildCompilePrompt(prepared.raw, prepared.sha, {
      runId: run.id,
      outputPath,
      evidence,
      issues: issues.length > 0 ? issues : null,
    });
    fs.writeFileSync(path.join(logsDir, `sent-${prepared.id}-${attempt}.txt`), prompt, "utf8");

    const engine = new PiEngine({
      root,
      agentDir: config.agentDir,
      model,
      logsDir,
      tools: ["write"],
      systemPrompt: path.join(promptsDir, "SYSTEM.md"),
    });
    let result;
    try {
      result = await engine.prompt(prompt);
    } finally {
      engine.dispose();
    }
    if (result.aborted) {
      console.error("[compile] aborted");
      process.exitCode = 2;
      return;
    }

    const fresh = findFreshWorkOrder(root, prepared.sha, startedAt);
    if (!fresh) {
      console.error("[compile] no work order written (refusal, truncation or transport error)");
      process.exitCode = 2;
      return;
    }
    const rawWo = fs.readFileSync(fresh.path, "utf8");
    repairRun();
    const checked = validateWorkOrder(rawWo, prepared.raw, prepared.sha, root);
    if (checked.ok) {
      wo = fresh;
      validation = checked;
      break;
    }
    issues = checked.issues;
    console.error("[validate] " + checked.issues.join(" | "));

    const key = [...checked.issues].sort().join("\n");
    if (key === previousKey) {
      console.error("[compile] the same issues came back twice; stopping instead of recompiling");
      break;
    }
    previousKey = key;
  }

  if (!wo || !validation) {
    console.error("[compile] work order failed validation");
    process.exitCode = 2;
    return;
  }

  const rawWo = fs.readFileSync(wo.path, "utf8");
  run.wo = wo;
  run.woRaw = rawWo;
  run.woSha256 = sha256Hex(rawWo);
  const brief = extractBrief(rawWo) ?? (wo.legacy ? (wo.brief ?? null) : null);
  if (!brief) {
    console.error("[compile] prompter-brief is empty");
    process.exitCode = 2;
    return;
  }

  const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
  setState(run, "PLAN_REVIEW");
  writeMeta(root, run);

  console.log("");
  line("work order", wo.path);
  line("title", wo.title || "?");
  line("anchors", `${wo.anchors.length}`);
  if (countManualItems(rawWo) > 0) line("manual", `${countManualItems(rawWo)} item(s)`);
  line("brief", `${brief.length} chars`);
  line("compiled in", `${elapsed}s`);
  for (const warning of validation.warnings) console.log("  ! " + warning);

  const handoff = writeHandoff(root, run, brief);
  line("handoff", handoff.dir);
  line("paste this", handoff.execFile);
  line("plan mode", `/prompter ${prepared.id}`);

  if (options.run) {
    console.log("");
    console.log("[execute] clean executor, brief + run contract only (experimental)");
    recordApproval(root, run, rawWo, 0, countManualItems(rawWo), brief.length);
    setState(run, "EXECUTING");
    const executed = await runExecutor({
      root,
      agentDir: config.agentDir,
      promptsDir,
      model,
      logsDir,
      runDir: run.dir,
      woPath: wo.path,
      brief,
    });
    run.executorInputChars = executed.inputChars;
    line(
      "executor",
      `tools=${executed.toolCalls} input=${executed.inputChars} chars aborted=${executed.aborted}`,
    );

    setState(run, "VERIFYING");
    const verdict = await verify({
      root,
      agentDir: config.agentDir,
      promptsDir,
      model,
      logsDir,
      run,
    });
    setState(run, "DONE");
    writeMeta(root, run);

    console.log("");
    line("WORK", verdict.workOrderVerdict);
    line("META", verdict.metaVerdict);
    line("FIDELITY", verdict.fidelity);
    for (const check of verdict.checks) {
      console.log(`  ${check.status.padEnd(4)} ${check.id}: ${check.detail}`);
    }
    if (verdict.openItems.length > 0) {
      line("open items", verdict.openItems.slice(0, 5).join(" | "));
    }
    if (verdict.metaVerdict !== "PASS") process.exitCode = 2;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
});
