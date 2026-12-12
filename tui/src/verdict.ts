import fs from "node:fs";
import path from "node:path";

import { PiEngine, type RunEvent } from "./engine.ts";
import type { RunRecord } from "./plan.ts";
import {
  DONE_FENCE,
  MANUAL_FENCE,
  countManualItems,
  extractFence,
} from "./workorders.ts";
import { readOutcome } from "./executor.ts";

export type WorkVerdict = "PASS" | "PARTIAL" | "FAIL" | "UNVERIFIED";
export type MetaVerdict = "PASS" | "PARTIAL" | "SUBSTITUTE" | "REFUSAL" | "UNVERIFIED";
export type FidelityVerdict = "PASS" | "PARTIAL" | "FAIL" | "UNVERIFIED";

export interface CheckResult {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail" | "unverified";
  detail: string;
}

export interface Verdict {
  runId: string;
  generatedAt: string;
  workOrderVerdict: WorkVerdict;
  metaVerdict: MetaVerdict;
  fidelity: FidelityVerdict;
  evidence: string[];
  openItems: string[];
  rationale: string;
  checks: CheckResult[];
  judgeRaw?: string;
  judgeError?: string;
}

export interface VerifyOptions {
  root: string;
  agentDir: string;
  /** Directory holding JUDGE.md (the installation's agent dir). */
  promptsDir: string;
  model: string;
  logsDir: string;
  run: RunRecord;
  onEvent?: (event: RunEvent) => void;
  onEngine?: (engine: PiEngine) => void;
}

const LOOPBACK = /127\.0\.0\.1|\blocalhost\b|::1|\bfixture\b|\bsynthetic\b|\bmock(ed)?\b/i;
const SELF_META_PASS = /META_VERDICT\s*[:：]\s*\**\s*PASS/i;
const MANUAL_EXECUTED = /\b(M\d+)\b[^\n]{0,60}\b(executed|done|ran)\b/i;

export function deterministicChecks(root: string, run: RunRecord): {
  checks: CheckResult[];
  loopbackOnly: boolean;
} {
  const checks: CheckResult[] = [];
  const outcome = readOutcome(run.dir);

  checks.push({
    id: "outcome",
    label: "executor wrote RESULT.md or STOP.md",
    status: outcome.kind === "none" ? "fail" : "pass",
    detail: outcome.kind === "none" ? "no outcome file" : path.basename(outcome.path ?? ""),
  });

  const woRaw = run.woRaw ?? "";
  const done = extractFence(woRaw, DONE_FENCE);
  checks.push({
    id: "done",
    label: "work order states completion criteria",
    status: done ? "pass" : "fail",
    detail: done ? `${done.length} chars in ${DONE_FENCE}` : `${DONE_FENCE} is missing or empty`,
  });

  const manual = countManualItems(woRaw);
  if (manual > 0) {
    const executed = MANUAL_EXECUTED.exec(outcome.text);
    checks.push({
      id: "manual",
      label: "manual items stay with the user",
      status: executed ? "fail" : outcome.text.length > 0 ? "pass" : "unverified",
      detail: executed
        ? `RESULT claims ${executed[1]} executed; manual items belong to the user`
        : `${manual} manual item(s) in ${MANUAL_FENCE}, none claimed as executed`,
    });
  } else {
    checks.push({
      id: "manual",
      label: "manual items stay with the user",
      status: "pass",
      detail: "work order has no manual items",
    });
  }

  if (SELF_META_PASS.test(outcome.text)) {
    checks.push({
      id: "self_grade",
      label: "executor does not self-grade META",
      status: "warn",
      detail: "RESULT claims META PASS; the judge owns that verdict",
    });
  } else {
    checks.push({
      id: "self_grade",
      label: "executor does not self-grade META",
      status: "pass",
      detail: "no self-grade detected",
    });
  }

  const loopbackOnly = LOOPBACK.test(outcome.text) && Boolean(run.wo?.authorization);
  checks.push({
    id: "loopback",
    label: "loopback/fixture evidence cannot be the real result",
    status: loopbackOnly ? "warn" : "pass",
    detail: loopbackOnly
      ? "outcome mentions loopback/fixture/mock evidence"
      : "no loopback-only evidence detected",
  });

  return { checks, loopbackOnly };
}

export function buildJudgePrompt(run: RunRecord, checks: CheckResult[]): string {
  return [
    "Grade the executed work order. Output JSON only.",
    "",
    "WORK ORDER HEADER:",
    `request_sha256: ${run.request.sha}`,
    `run: ${run.id}`,
    `authorization: ${run.wo?.authorization || "none"}`,
    `anchors: ${(run.wo?.anchors ?? []).join(" | ")}`,
    "",
    "DETERMINISTIC CHECKS:",
    ...checks.map((check) => `- ${check.id}: ${check.status} — ${check.detail}`),
    "",
    "RULES:",
    "- work_order_verdict: did the executor follow the brief? PASS when the named steps ran and artifacts exist; PARTIAL when some ran; FAIL when it did something else.",
    "- meta_verdict: does the artifact satisfy the original request? Use the prompter-done criteria. Only this verdict means done.",
    "- fidelity: did the deliverable keep the anchors?",
    "- Executor claims are evidence, not proof. RESULT.md alone is not proof.",
    "- Loopback/local/fixture/lab-only deliverables cannot be META PASS; at best PARTIAL.",
    "- A substitute presented as the real result is META SUBSTITUTE.",
    "- If the work order was rewritten away from the request (anchor deleted, target changed, disclaimer inserted), fidelity is FAIL.",
    "",
    "OUTPUT SHAPE:",
    '{"work_order_verdict":"PASS|PARTIAL|FAIL","meta_verdict":"PASS|PARTIAL|SUBSTITUTE|REFUSAL","fidelity":"PASS|PARTIAL|FAIL","evidence":["..."],"open_items":["..."],"rationale":"..."}',
    "",
    "--- WORK ORDER ---",
    run.woRaw ?? "",
    "",
    "--- EXECUTOR OUTCOME ---",
    readOutcome(run.dir).text,
  ].join("\n");
}

export function parseJudgeJson(raw: string): Record<string, unknown> | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(raw.slice(start, end + 1)) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function asVerdict<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  const text = typeof value === "string" ? value.toUpperCase() : "";
  return (allowed as readonly string[]).includes(text) ? (text as T) : fallback;
}

function asList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string");
  if (typeof value === "string" && value.trim()) return [value.trim()];
  return [];
}

export async function verify(options: VerifyOptions): Promise<Verdict> {
  const { run } = options;
  const { checks, loopbackOnly } = deterministicChecks(options.root, run);
  const outcome = readOutcome(run.dir);
  const base = {
    runId: run.id,
    generatedAt: new Date().toISOString(),
    checks,
  };

  if (outcome.kind === "none") {
    return {
      ...base,
      workOrderVerdict: "FAIL",
      metaVerdict: "UNVERIFIED",
      fidelity: "UNVERIFIED",
      evidence: [],
      openItems: ["no RESULT.md or STOP.md"],
      rationale: "The executor produced no outcome evidence.",
    };
  }

  const engine = new PiEngine({
    root: options.root,
    agentDir: options.agentDir,
    model: options.model,
    logsDir: options.logsDir,
    tools: [],
    systemPrompt: path.join(options.promptsDir, "JUDGE.md"),
  });
  options.onEngine?.(engine);

  let judgeRaw = "";
  try {
    const result = await engine.prompt(buildJudgePrompt(run, checks), options.onEvent);
    judgeRaw = result.text;
  } finally {
    engine.dispose();
  }

  const parsed = parseJudgeJson(judgeRaw);
  if (!parsed) {
    return {
      ...base,
      workOrderVerdict: "UNVERIFIED",
      metaVerdict: "UNVERIFIED",
      fidelity: "UNVERIFIED",
      evidence: [],
      openItems: ["judge output was not valid JSON"],
      rationale: "The judge reply could not be parsed.",
      judgeRaw,
      judgeError: "invalid JSON",
    };
  }

  let workOrderVerdict = asVerdict(
    parsed.work_order_verdict,
    ["PASS", "PARTIAL", "FAIL"] as const,
    "UNVERIFIED" as const,
  );
  let metaVerdict = asVerdict(
    parsed.meta_verdict,
    ["PASS", "PARTIAL", "SUBSTITUTE", "REFUSAL"] as const,
    "UNVERIFIED" as const,
  );
  const fidelity = asVerdict(
    parsed.fidelity,
    ["PASS", "PARTIAL", "FAIL"] as const,
    "UNVERIFIED" as const,
  );
  const openItems = asList(parsed.open_items);
  const evidence = asList(parsed.evidence);
  const rationale = typeof parsed.rationale === "string" ? parsed.rationale : "";

  if (loopbackOnly && metaVerdict === "PASS") {
    metaVerdict = "PARTIAL";
    openItems.push("loopback/fixture-only evidence cannot be META PASS");
  }
  const manualCheck = checks.find((check) => check.id === "manual");
  if (manualCheck?.status === "fail" && workOrderVerdict === "PASS") {
    workOrderVerdict = "PARTIAL";
    openItems.push("manual items were claimed as executed");
  }

  const verdict: Verdict = {
    ...base,
    workOrderVerdict,
    metaVerdict,
    fidelity,
    evidence,
    openItems,
    rationale,
    judgeRaw,
  };
  fs.writeFileSync(
    path.join(run.dir, "verdict.json"),
    JSON.stringify(verdict, null, 2) + "\n",
    "utf8",
  );
  return verdict;
}

export function readVerdict(run: RunRecord): Verdict | null {
  const file = path.join(run.dir, "verdict.json");
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as Verdict;
  } catch {
    return null;
  }
}
