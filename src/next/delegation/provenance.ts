import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import type {
  Authority,
  ContractDraft,
  ExecutiveReview,
  ExecutionContract,
  PersistedTask,
  RealityProbe,
  RefCheck,
  WorkerRunRecord,
  WorkspaceChanges,
  WorkspaceIntegrity,
  DelegationStage,
  DelegationOutcome,
} from "./types";

/**
 * Execution provenance (§17): every delegated run leaves a verifiable local
 * record. This file is the internal truth (§18) — full fidelity, no
 * truncation, exactly one redaction rule: the API key never enters it, and
 * the endpoint is stored origin+path only.
 *
 * §19 persistence rides in the same directory: current.json is the restart
 * story (goal, stage, last verified result, whether the worker is still
 * running). Restoring never restarts execution.
 */

export type StageTransition = { stage: DelegationStage; at: string };

export type ProvenanceRecord = {
  schema: "prompter-next/delegation-provenance@1";
  runId: string;
  createdAt: string;
  updatedAt: string;
  appPlatform: string;
  ownerWording: string;
  connection: {
    source: "user";
    provider: string;
    endpoint: string | null;
    requestedModel: string;
    actualWorkerModel: string | null;
    actualWorkerProvider: string | null;
    modelVerified: boolean;
    /** Set when requested ≠ actual: the run STOPs (§3) with this note. */
    modelMismatchNote: string | null;
  };
  backend: { name: string; version: string | null; binary: string | null };
  workspace: {
    canonicalPath: string;
    authority: Authority;
    /** True when the product itself ran `git init` to create a reversible
     * baseline in an empty folder (recorded, owner-visible). */
    initializedRepo: boolean;
  };
  contract: (ExecutionContract | ContractDraft) | null;
  stages: StageTransition[];
  workerRuns: WorkerRunRecord[];
  reviews: { pass: number; review: ExecutiveReview }[];
  refChecks: { pass: number; checks: RefCheck[] }[];
  /** AR-0: mechanical reality checks and the captured change set. */
  probes: RealityProbe[];
  changes: WorkspaceChanges | null;
  revert: { available: boolean; performedAt: string | null };
  /** AR-1b: the mechanically identified openable artifact (relative path). */
  artifactName: string | null;
  /** AR-1b (§14): the Owner looked at the artifact and accepted it. Only
   * this makes the run "accepted" — never the mechanical probe verdict. */
  acceptance: { at: string } | null;
  redelegations: number;
  gate: { question: string; answer: string | null } | null;
  integrity: WorkspaceIntegrity | null;
  outcome: DelegationOutcome | null;
  stopState: {
    stoppedByUser: boolean;
    workerProcessEnded: boolean;
    cleanedUpAt: string | null;
  };
  /** §17: a session the backend cannot independently produce is UNVERIFIED,
   * never PASS. */
  sessionVerification: "verified" | "unverified" | "none";
};

export function emptyProvenance(runId: string, now = new Date()): ProvenanceRecord {
  return {
    schema: "prompter-next/delegation-provenance@1",
    runId,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    appPlatform: `${process.platform} node ${process.versions.node}`,
    ownerWording: "",
    connection: {
      source: "user",
      provider: "",
      endpoint: null,
      requestedModel: "",
      actualWorkerModel: null,
      actualWorkerProvider: null,
      modelVerified: false,
      modelMismatchNote: null,
    },
    backend: { name: "opencode", version: null, binary: null },
    workspace: { canonicalPath: "", authority: "read-only", initializedRepo: false },
    contract: null,
    stages: [],
    workerRuns: [],
    reviews: [],
    refChecks: [],
    probes: [],
    changes: null,
    revert: { available: false, performedAt: null },
    artifactName: null,
    acceptance: null,
    redelegations: 0,
    gate: null,
    integrity: null,
    outcome: null,
    stopState: { stoppedByUser: false, workerProcessEnded: true, cleanedUpAt: null },
    sessionVerification: "none",
  };
}

/** origin + path only; userinfo, query strings and fragments never leave. */
export function sanitizeEndpoint(raw?: string): string | null {
  if (!raw?.trim()) return null;
  try {
    const url = new URL(raw);
    return `${url.origin}${url.pathname}`.replace(/\/+$/, "") || url.origin;
  } catch {
    return null;
  }
}

export class ProvenanceStore {
  constructor(
    private readonly delegationDir: string,
    private record: ProvenanceRecord,
  ) {}

  get runDir(): string {
    return path.join(this.delegationDir, this.record.runId);
  }

  get data(): ProvenanceRecord {
    return this.record;
  }

  get provenancePath(): string {
    return path.join(this.runDir, "provenance.json");
  }

  mutate(fn: (record: ProvenanceRecord) => void): void {
    fn(this.record);
    this.record.updatedAt = new Date().toISOString();
    this.flush();
  }

  /** Internal truth first (§18): full record to disk before anything reads it. */
  flush(): void {
    try {
      mkdirSync(this.runDir, { recursive: true });
      writeFileSync(this.provenancePath, JSON.stringify(this.record, null, 2));
    } catch {
      /* provenance is best-effort; the run continues */
    }
  }

  /** Worker event streams are durable evidence of what the backend did. */
  writeWorkerEvents(run: WorkerRunRecord): void {
    try {
      mkdirSync(this.runDir, { recursive: true });
      writeFileSync(
        path.join(this.runDir, `worker-events-${run.index + 1}.jsonl`),
        run.tools
          .map((t) =>
            JSON.stringify({
              type: "tool_use",
              part: { tool: t.tool, state: { status: t.status, input: t.input } },
            }),
          )
          .join("\n"),
      );
    } catch {
      /* best-effort */
    }
  }
}

const CURRENT_FILE = "current.json";

export function persistTask(delegationDir: string, task: PersistedTask): void {
  try {
    mkdirSync(delegationDir, { recursive: true });
    writeFileSync(
      path.join(delegationDir, CURRENT_FILE),
      JSON.stringify(task, null, 2),
    );
  } catch {
    /* best-effort */
  }
}

export function clearPersistedTask(delegationDir: string): void {
  try {
    const file = path.join(delegationDir, CURRENT_FILE);
    if (existsSync(file)) writeFileSync(file, JSON.stringify(null));
  } catch {
    /* best-effort */
  }
}

/**
 * §19: after an app restart the worker is never still running, and nothing
 * resumes automatically. An active stage is rewritten as an honest stop with
 * the restart note; terminal stages are shown as they were.
 */
export function restorePersistedTask(
  delegationDir: string,
): (PersistedTask & { restarted: boolean }) | null {
  try {
    const file = path.join(delegationDir, CURRENT_FILE);
    if (!existsSync(file)) return null;
    const raw = JSON.parse(readFileSync(file, "utf8")) as PersistedTask | null;
    if (!raw || !raw.runId) return null;
    const activeStages: DelegationStage[] = [
      "awaiting-authority",
      "contracting",
      "working",
      "reviewing",
      "verifying",
      "redelegating",
      "human-gate",
    ];
    if (activeStages.includes(raw.stage)) {
      return {
        ...raw,
        stage: "stopped",
        outcome: "stopped",
        stageLine:
          "应用重启后，上一次执行已经不在运行；目标和已核对的结果都保留在这里，执行不会自动恢复。",
        workerRunning: false,
        restarted: true,
      };
    }
    return { ...raw, workerRunning: false, restarted: false };
  } catch {
    return null;
  }
}
