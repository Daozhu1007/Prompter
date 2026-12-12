import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { PreparedRequest } from "./prompt.ts";
import {
  extractSection5,
  parseWorkOrder,
  readStoredRequest,
  requestFilePath,
  sha256Hex,
  stripBom,
  type WorkOrder,
} from "./workorders.ts";
import { isAppWorkspace, workspacePaths } from "./workspace.ts";

/**
 * Plan mode is a state machine owned by the TUI. Pi has no native plan mode
 * (it is a transport only), so the states below are the contract:
 *
 *   IDLE → INTAKE → [EVIDENCE] → COMPILING → PLAN_REVIEW
 *        → EXECUTING → VERIFYING → DONE | FAILED
 *
 * EVIDENCE is optional and only collected for read-only context; it never has
 * write/bash tools. PLAN_REVIEW is a quality gate, not an authorization step.
 */

export type PlanState =
  | "IDLE"
  | "INTAKE"
  | "EVIDENCE"
  | "COMPILING"
  | "PLAN_REVIEW"
  | "EXECUTING"
  | "VERIFYING"
  | "DONE"
  | "FAILED";

export interface PhaseItem {
  /** P0, P1, ... */
  code: string;
  title: string;
  /** Backticked paths named by the phase's Artifact line(s). */
  artifacts: string[];
}

export interface ApprovalRecord {
  runId: string;
  woPath: string;
  woSha256: string;
  approvedAt: string;
  executor: "clean-pi";
  section5Chars: number;
  phases: number;
  manual: number;
}

export interface RunMeta {
  runId: string;
  state: PlanState;
  requestSha: string;
  requestFirstLine: string;
  requestPath: string;
  requestChars: number;
  evidencePath: string | null;
  evidenceChars: number;
  woPath: string | null;
  woSha256: string | null;
  approval: ApprovalRecord | null;
  executorInputChars: number;
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
}

export interface RunRecord {
  id: string;
  dir: string;
  request: PreparedRequest;
  state: PlanState;
  startedAt: number;
  finishedAt: number | null;
  evidencePath: string | null;
  evidenceChars: number;
  wo: WorkOrder | null;
  woRaw: string | null;
  woSha256: string | null;
  approval: ApprovalRecord | null;
  executorInputChars: number;
  notes: string[];
  error: string | null;
}

export function runsDir(root: string): string {
  return workspacePaths(root).runs;
}

export function runDir(root: string, id: string): string {
  return path.join(runsDir(root), id);
}

function stamp(now: number): string {
  return new Date(now)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace("T", "-")
    .slice(0, 15);
}

/** runs/<YYYYMMDD-HHMMSS>-<sha8>/ — one directory per compiled request. */
export function createRun(
  root: string,
  prepared: PreparedRequest,
  now: number = Date.now(),
): RunRecord {
  const id = `${stamp(now)}-${prepared.id}`;
  const dir = runDir(root, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "request.txt"), prepared.raw, "utf8");

  // Content-addressed copy. Written here so every run creation produces both
  // copies from one place, and so the validator has an immutable source.
  const canonical = requestFilePath(root, prepared.id);
  fs.mkdirSync(path.dirname(canonical), { recursive: true });
  if (!fs.existsSync(canonical) || sha256Hex(stripBom(fs.readFileSync(canonical, "utf8"))) !== prepared.sha) {
    fs.writeFileSync(canonical, prepared.raw, "utf8");
  }

  const run: RunRecord = {
    id,
    dir,
    request: prepared,
    state: "INTAKE",
    startedAt: now,
    finishedAt: null,
    evidencePath: null,
    evidenceChars: 0,
    wo: null,
    woRaw: null,
    woSha256: null,
    approval: null,
    executorInputChars: 0,
    notes: [],
    error: null,
  };
  writeMeta(root, run);
  return run;
}

export function setState(run: RunRecord, state: PlanState): void {
  run.state = state;
  if (state === "DONE" || state === "FAILED") run.finishedAt = Date.now();
}

export function writeMeta(root: string, run: RunRecord): void {
  const meta: RunMeta = {
    runId: run.id,
    state: run.state,
    requestSha: run.request.sha,
    requestFirstLine: run.request.raw.split(/\r?\n/)[0] ?? "",
    requestPath: path.join(run.dir, "request.txt"),
    requestChars: run.request.raw.length,
    evidencePath: run.evidencePath,
    evidenceChars: run.evidenceChars,
    woPath: run.wo?.path ?? null,
    woSha256: run.woSha256,
    approval: run.approval,
    executorInputChars: run.executorInputChars,
    startedAt: new Date(run.startedAt).toISOString(),
    finishedAt: run.finishedAt ? new Date(run.finishedAt).toISOString() : null,
    error: run.error,
  };
  fs.writeFileSync(path.join(run.dir, "meta.json"), JSON.stringify(meta, null, 2) + "\n", "utf8");
}

export function note(run: RunRecord, message: string): void {
  run.notes.push(message);
}

export function readRun(root: string, id: string): RunRecord | null {
  const candidates = [runDir(root, id)];
  if (isAppWorkspace(root)) candidates.push(path.join(root, "runs", id));
  const dir = candidates.find((candidate) => fs.existsSync(path.join(candidate, "meta.json")));
  if (!dir) return null;
  const metaPath = path.join(dir, "meta.json");
  let meta: RunMeta;
  try {
    meta = JSON.parse(stripBom(fs.readFileSync(metaPath, "utf8"))) as RunMeta;
  } catch {
    return null;
  }
  const requestPath = path.join(dir, "request.txt");
  // Prefer the content-addressed copy: the run directory is mutable working
  // state and the compiler has rewritten request.txt in the past.
  const canonical = readStoredRequest(root, meta.requestSha.slice(0, 8));
  const raw =
    canonical !== null
      ? canonical
      : fs.existsSync(requestPath)
        ? stripBom(fs.readFileSync(requestPath, "utf8"))
        : "";
  const woPath = meta.woPath && fs.existsSync(meta.woPath) ? meta.woPath : null;
  const woRaw = woPath ? fs.readFileSync(woPath, "utf8") : null;
  return {
    id: meta.runId,
    dir,
    request: { raw, sha: meta.requestSha, id: meta.requestSha.slice(0, 8), prompt: "" },
    state: meta.state,
    startedAt: Date.parse(meta.startedAt) || Date.now(),
    finishedAt: meta.finishedAt ? Date.parse(meta.finishedAt) : null,
    evidencePath: meta.evidencePath && fs.existsSync(meta.evidencePath) ? meta.evidencePath : null,
    evidenceChars: meta.evidenceChars,
    wo: woPath ? parseWorkOrder(woPath) : null,
    woRaw,
    woSha256: meta.woSha256,
    approval: meta.approval,
    executorInputChars: meta.executorInputChars,
    notes: [],
    error: meta.error,
  };
}

export function listRuns(root: string): RunMeta[] {
  const dirs = [runsDir(root)];
  if (isAppWorkspace(root)) {
    const legacy = path.join(root, "runs");
    if (path.resolve(legacy) !== path.resolve(dirs[0]!)) dirs.push(legacy);
  }
  const metas: RunMeta[] = [];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name, "meta.json");
      if (!fs.existsSync(file)) continue;
      try {
        const meta = JSON.parse(stripBom(fs.readFileSync(file, "utf8"))) as RunMeta;
        if (!meta.requestFirstLine) {
          const requestFile = path.join(dir, name, "request.txt");
          if (fs.existsSync(requestFile)) {
            meta.requestFirstLine =
              stripBom(fs.readFileSync(requestFile, "utf8")).split(/\r?\n/)[0] ?? "";
          }
        }
        metas.push(meta);
      } catch {
        // skip corrupt metadata
      }
    }
  }
  return metas.sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}

/**
 * Backticked path extraction for phase `Artifact:` lines. Tokens without a
 * slash, backslash or extension are treated as prose and ignored.
 */
export function extractArtifactPaths(line: string): string[] {
  const out: string[] = [];
  for (const match of line.matchAll(/`([^`]+)`/g)) {
    const token = match[1]!.trim().replace(/[.,;:]+$/, "");
    if (!token) continue;
    if (!/[\\/]/.test(token) && !/\.[A-Za-z0-9]{1,6}$/.test(token)) continue;
    if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(token)) continue;
    if (/^\.git$|^\.git\/$/.test(token)) continue;
    if (/\s/.test(token)) continue;
    out.push(token);
  }
  return out;
}

const PLACEHOLDER_PREFIX =
  /^(?:<[^>]+>|\$\{?[A-Za-z_][A-Za-z0-9_]*\}?|%[A-Za-z_][A-Za-z0-9_]*%)[\\/]+/;

/** `<REPO_ROOT>/hello.txt` → `hello.txt`; `$WORKSPACE/src/x.ts` → `src/x.ts`. */
export function normalizeArtifactToken(token: string): string {
  let value = token.trim().replace(/\\/g, "/");
  while (PLACEHOLDER_PREFIX.test(value)) value = value.replace(PLACEHOLDER_PREFIX, "");
  return value.replace(/^\.\//, "");
}

/** Parse `### P0 — title` blocks and the artifact paths each one promises. */
export function parsePhases(raw: string): PhaseItem[] {
  const lines = stripBom(raw).split(/\r?\n/);
  const phases: PhaseItem[] = [];
  let current: PhaseItem | null = null;

  for (const line of lines) {
    const heading = /^#{2,4}\s+(P\d+)\b\s*[—\-–:、]?\s*(.*)$/.exec(line);
    if (heading) {
      if (current) phases.push(current);
      current = { code: heading[1]!.toUpperCase(), title: heading[2]!.trim(), artifacts: [] };
      continue;
    }
    if (!current) continue;
    if (/^##\s+\S/.test(line)) {
      phases.push(current);
      current = null;
      continue;
    }
    if (/\*\*Artifact:?\*\*|\*\*产物[:：]?\*\*|产物[:：]/.test(line)) {
      current.artifacts.push(...extractArtifactPaths(line));
    }
  }
  if (current) phases.push(current);
  return phases;
}

export function resolveArtifact(root: string, token: string): string {
  const normalized = normalizeArtifactToken(token);
  return path.isAbsolute(normalized) ? normalized : path.join(root, normalized);
}

export function missingArtifacts(root: string, phase: PhaseItem): string[] {
  return phase.artifacts.filter((token) => {
    const target = resolveArtifact(root, token);
    if (fs.existsSync(target)) return false;
    // The named path is gone but the same basename may sit at the workspace
    // root (compilers sometimes name a placeholder path). Treat that as a
    // path mismatch, not a missing artifact.
    const base = path.basename(normalizeArtifactToken(token));
    return !(base && fs.existsSync(path.join(root, base)));
  });
}

export function section5Of(woRaw: string): string | null {
  return extractSection5(woRaw);
}

export function recordApproval(
  root: string,
  run: RunRecord,
  woRaw: string,
  phases: number,
  manual: number,
  section5Chars: number,
): ApprovalRecord {
  if (!run.wo) throw new Error("cannot approve a run without a work order");
  const approval: ApprovalRecord = {
    runId: run.id,
    woPath: run.wo.path,
    woSha256: sha256Hex(woRaw),
    approvedAt: new Date().toISOString(),
    executor: "clean-pi",
    section5Chars,
    phases,
    manual,
  };
  fs.writeFileSync(
    path.join(run.dir, "approval.json"),
    JSON.stringify(approval, null, 2) + "\n",
    "utf8",
  );
  run.approval = approval;
  run.woSha256 = approval.woSha256;
  return approval;
}

export function readApproval(run: RunRecord): ApprovalRecord | null {
  const file = path.join(run.dir, "approval.json");
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(stripBom(fs.readFileSync(file, "utf8"))) as ApprovalRecord;
  } catch {
    return null;
  }
}

export function hashFile(file: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}
