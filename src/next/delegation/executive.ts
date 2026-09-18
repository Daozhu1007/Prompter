import path from "node:path";
import { existsSync } from "node:fs";
import type { LlmConfig } from "../../lib/schemas";
import { resolveConnection } from "../connection";
import type { ProviderSettings } from "../types";
import {
  BUILD_CONTRACT_SYSTEM,
  CONTRACT_SYSTEM,
  WORKER_RULES,
  WORKER_RULES_WRITE,
  buildWorkerMessage,
  hardenContract,
  parseContractDraft,
} from "./contract";
import { executiveCall } from "./llm";
import { mockContractDraft, mockReview, mockWorkerRun } from "./mock";
import {
  ProvenanceStore,
  clearPersistedTask,
  emptyProvenance,
  persistTask,
  restorePersistedTask,
  sanitizeEndpoint,
} from "./provenance";
import { planProbes, runProbes } from "./reality";
import { REVIEW_SYSTEM, parseReview, verifyFindings } from "./review";
import type {
  Authority,
  DelegationOutcome,
  DelegationPublicState,
  DelegationStage,
  ExecutiveReview,
  OwnerGate,
  PersistedTask,
  RealityProbe,
  WorkerRunRecord,
  WorkspaceChanges,
} from "./types";
import {
  OpenCodeWorker,
  WorkerUnavailableError,
  requestedWorkerModel,
  resolveOpenCode,
  setWorkerKeySecret,
  verifyWorkerIdentity,
  writeScopedConfig,
} from "./worker";
import {
  captureBaseline,
  captureChanges,
  captureIntegrity,
  prepareWriteWorkspace,
  revertToBaseline,
  workspaceName,
  type GitBaseline,
} from "./workspace";

/**
 * The ED-1 product executive loop (§11):
 *
 *   Owner goal -> Prompter chooses delegation -> bounded current task ->
 *   Owner grants workspace authority -> worker executes -> Prompter collects
 *   evidence -> executive review -> accept | redelegate (once) | ask_human |
 *   blocked.
 *
 * This manager lives in the main process. The renderer only ever sees
 * DelegationPublicState through polling; the worker's raw output is internal
 * truth (§18) and reaches the UI only through the executive's own summary.
 *
 * Hard rules baked in here:
 * - P0.6.1: no explicit in-app connection -> no model call, no delegation.
 * - §3: the worker runs the connection's model id verbatim; a confirmed
 *   mismatch is a STOP, not a warning. A session the backend cannot
 *   independently produce is recorded UNVERIFIED, never PASS.
 * - §10: read-only authority over exactly the folder the Owner picked.
 * - §13: at most one automatic redelegation, formulated by Prompter.
 * - §16: a visible Stop ends the worker process and the loop.
 */

const WORKER_TIMEOUT_MS = 20 * 60_000;
const CONTRACT_TIMEOUT_MS = 60_000;
const REVIEW_TIMEOUT_MS = 150_000;

const ACTIVE_STAGES: DelegationStage[] = [
  "awaiting-authority",
  "contracting",
  "working",
  "reviewing",
  "verifying",
  "redelegating",
  "human-gate",
];

const STAGE_LINES: Record<DelegationStage, string> = {
  idle: "",
  "awaiting-authority":
    "要往下做，需要你把项目文件夹授权给我——只读，不会改动任何东西。",
  contracting: "我先把这一步要做什么定清楚，再交给执行者。",
  working:
    "执行者正在只读检查项目。原始输出不会直接丢给你——看完我逐条核对依据。",
  reviewing: "我拿到结果了，正在核对它的依据。",
  verifying: "正在逐条核对引用的文件证据。",
  redelegating: "第一轮有明确缺口，我让执行者补了一轮——只补这一次。",
  "human-gate": "这里有一个只有你能定的问题。",
  done: "这件事先到这里。项目从头到尾没有被改动；发现和建议都在上面。",
  stopped: "已按你的要求停止。执行者已结束，项目保持只读、未改动。",
  blocked: "这一步现在做不了。",
  failed: "这一步没有走完。",
};

/** AR-0: write-mode copy overrides — the same stages speak honestly about
 * write authority, mechanical verification and the revert affordance. */
const WRITE_STAGE_LINES: Partial<Record<DelegationStage, string>> = {
  "awaiting-authority":
    "要往下做，需要你把项目文件夹授权给我——这一次是写入权限：改动只发生在你选的这个文件夹里，开始前的状态会被记录，随时可以一键恢复。",
  working:
    "执行者正在动手做这一步——只在你授权的这个文件夹内。做完我会先做现实核验（能不能真的构建/打开），再向你汇报。",
  verifying: "正在做现实核验：核对产物、改动和它能不能真的跑起来。",
  redelegating: "第一轮有明确缺口（或核验没过），我让执行者补了一轮——只补这一次。",
  done: "这件事先到这里。改动都在你授权的文件夹里，核验结果在上面；想退回开始前的状态，随时可以恢复。",
  stopped:
    "已按你的要求停止。执行者已结束；已经产生的改动保留在工作区，可以一键恢复到开始前。",
  failed:
    "这一步没有走完。已经产生的改动保留在工作区，可以一键恢复到开始前。",
};

export type DelegationDeps = {
  /** Opens the native folder picker; resolves null when canceled. This is
   * the workspace permission boundary (§10) — there is no other way in. */
  pickWorkspace: (authority: Authority) => Promise<string | null>;
  delegationDir: string;
};

export class DelegationManager {
  private stage: DelegationStage = "idle";
  private runId: string | null = null;
  private goal = "";
  private ownerVisibleExplanation = "";
  private workspace: string | null = null;
  private workspaceLabel: string | null = null;
  private startedAt = 0;
  private error: string | null = null;
  private outcome: DelegationOutcome | null = null;
  private review: ExecutiveReview | null = null;
  private gate: OwnerGate | null = null;
  private gateAnswer: string | null = null;
  private workerRunning = false;
  private restartedAfterAppRestart = false;
  private modelVerified = false;
  private activity = { total: 0, read: 0, glob: 0, grep: 0, write: 0 };
  private dev: DelegationPublicState["dev"] = null;
  private worker: OpenCodeWorker | null = null;
  private store: ProvenanceStore | null = null;
  private baseline: GitBaseline | null = null;
  private stopRequested = false;
  private busy = false;
  private ownerWordingVerbatim: string | null = null;
  private workerBinary: string | null = null;
  private workerConfigPath: string | null = null;
  private workerRequestedModel: string | null = null;
  private workerProviderId: string | null = null;
  // AR-0 write-mode state.
  private authority: Authority = "read-only";
  private writeBaseline: { head: string | null; initializedRepo: boolean } | null =
    null;
  private probes: RealityProbe[] = [];
  private changes: WorkspaceChanges | null = null;
  private revertedAt: string | null = null;
  private revertNote: string | null = null;
  // AR-1b state: the Owner's acceptance and the openable artifact.
  private ownerAcceptedAt: string | null = null;
  private artifactName: string | null = null;

  constructor(private readonly deps: DelegationDeps) {}

  /** §19: restore the restart story, never resume execution. AR-0: the
   * revert baseline survives too, so 恢复 keeps working after a restart. */
  restore(): void {
    const restored = restorePersistedTask(this.deps.delegationDir);
    if (!restored) return;
    this.runId = restored.runId;
    this.goal = restored.goal;
    this.stage = restored.stage;
    this.outcome = restored.outcome;
    this.error = null;
    this.authority = restored.authority ?? "read-only";
    this.probes = restored.probes ?? [];
    this.changes = restored.changes ?? null;
    this.revertedAt = restored.revertedAt ?? null;
    // AR-1b: legacy AR-0 records said "accepted" for what was only the
    // mechanical verdict; the honest name is "checked".
    this.outcome =
      (restored.outcome as string) === "accepted" ? "checked" : restored.outcome;
    this.ownerAcceptedAt = restored.ownerAccepted
      ? (restored.updatedAt ?? null)
      : null;
    this.artifactName = restored.artifactName ?? null;
    this.writeBaseline = restored.revertBaseline
      ? {
          head: restored.revertBaseline.head,
          initializedRepo: restored.revertBaseline.initializedRepo,
        }
      : null;
    if (restored.revertBaseline?.workspacePath && !this.revertedAt)
      this.workspace = restored.revertBaseline.workspacePath;
    this.review = restored.review
      ? {
          findings: restored.review.findings.map((f) => ({
            title: f.title,
            detail: f.detail,
            evidenceStrength: f.strength,
            kind: f.kind,
            refs: [],
          })),
          workerMisunderstood: restored.review.workerMisunderstood,
          misunderstandingNote: "",
          coveredAreas: [],
          missedAreas: restored.review.missedAreas,
          needsRedelegation: false,
          ownerDecision: null,
          summaryForOwner: restored.review.summaryForOwner,
          uncertaintyForOwner: restored.review.uncertaintyForOwner,
        }
      : null;
    this.gate = restored.gate;
    this.gateAnswer = restored.gateAnswer;
    this.modelVerified = restored.modelVerified;
    // Write mode keeps the authorized folder path (set above from the
    // persisted revert baseline) so 恢复 stays possible after a restart;
    // read-only runs never retain a path.
    if (!(this.authority === "workspace-write" && this.writeBaseline && !this.revertedAt))
      this.workspace = null;
    this.workspaceLabel = restored.workspaceName;
    this.dev = restored.dev;
    this.restartedAfterAppRestart = restored.restarted;
    this.workerRunning = false;
  }

  isActive(): boolean {
    return ACTIVE_STAGES.includes(this.stage);
  }

  /** AR-0: restore the workspace to the recorded baseline. Only a write-mode
   * run with a verified reversible baseline can revert; a run that is still
   * active cannot. */
  revertAvailable(): boolean {
    return (
      this.authority === "workspace-write" &&
      this.writeBaseline !== null &&
      !this.revertedAt &&
      !this.isActive()
    );
  }

  async revert(): Promise<DelegationPublicState> {
    if (!this.revertAvailable() || !this.workspace || !this.writeBaseline)
      return this.publicState();
    // Record what is being reverted before it is undone (§17).
    if (!this.changes || this.changes.files.length === 0) {
      const before = await captureChanges(this.workspace);
      if (before && before.files.length > 0) {
        this.changes = before;
        this.store?.mutate((r) => {
          r.changes = before;
        });
      }
    }
    const result = await revertToBaseline(this.workspace, this.writeBaseline);
    this.revertNote = result.note;
    if (result.ok) {
      this.revertedAt = new Date().toISOString();
      this.changes = { files: [], diffstat: null };
    }
    this.store?.mutate((r) => {
      r.revert.performedAt = this.revertedAt;
      r.changes = this.changes;
    });
    this.snapshotTask();
    return this.publicState();
  }

  /** AR-1b (§14): accept is THE OWNER's recorded verdict after seeing the
   * artifact — never the product's. Available for a finished write-mode run
   * whose changes still exist (not reverted). */
  acceptAvailable(): boolean {
    return (
      this.stage === "done" &&
      this.authority === "workspace-write" &&
      this.ownerAcceptedAt === null &&
      this.revertedAt === null
    );
  }

  accept(): DelegationPublicState {
    if (!this.acceptAvailable()) return this.publicState();
    this.ownerAcceptedAt = new Date().toISOString();
    this.store?.mutate((r) => {
      r.acceptance = { at: this.ownerAcceptedAt! };
    });
    this.snapshotTask();
    return this.publicState();
  }

  /** AR-1b: resolve what the Owner's open action should open. The manager
   * owns the paths; the shell call stays in the electron layer. */
  openTarget(
    target: "folder" | "artifact",
  ): { ok: true; path: string } | { ok: false; reason: string } {
    if (!this.workspace)
      return {
        ok: false,
        reason: "这份记录里没有可打开的文件夹（执行者没有保留路径）。",
      };
    if (target === "folder") {
      if (!existsSync(this.workspace))
        return { ok: false, reason: "这个文件夹现在不存在了。" };
      return { ok: true, path: this.workspace };
    }
    if (!this.artifactName)
      return { ok: false, reason: "这次改动里没有可打开的产物文件。" };
    const file = path.join(this.workspace, this.artifactName);
    if (!existsSync(file))
      return {
        ok: false,
        reason: "产物已不在（可能已被恢复到开始前的状态）。",
      };
    return { ok: true, path: file };
  }

  private stageLine(): string {
    return this.authority === "workspace-write"
      ? (WRITE_STAGE_LINES[this.stage] ?? STAGE_LINES[this.stage])
      : STAGE_LINES[this.stage];
  }

  publicState(): DelegationPublicState {
    const review = this.review;
    const checks = this.store?.data.refChecks.at(-1)?.checks ?? [];
    return {
      runId: this.runId,
      stage: this.stage,
      goal: this.goal,
      stageLine: this.stageLine(),
      activityLine: this.activityLine(),
      ownerVisibleExplanation: this.ownerVisibleExplanation,
      workspaceName: this.workspace
        ? workspaceName(this.workspace)
        : this.workspaceLabel,
      authority: this.authority,
      probes: this.probes,
      changes: this.changes,
      revertAvailable: this.revertAvailable(),
      revertedAt: this.revertedAt,
      revertNote: this.revertNote,
      artifactName: this.artifactName,
      openAvailable: this.workspace !== null,
      ownerAccepted: this.ownerAcceptedAt !== null,
      ownerAcceptedAt: this.ownerAcceptedAt,
      elapsedMs: this.startedAt ? Date.now() - this.startedAt : 0,
      review: review
        ? {
            summaryForOwner: review.summaryForOwner,
            uncertaintyForOwner: review.uncertaintyForOwner,
            counts: {
              strong: review.findings.filter((f) => f.evidenceStrength === "strong").length,
              weak: review.findings.filter((f) => f.evidenceStrength === "weak").length,
              speculative: review.findings
                .filter((f) => f.evidenceStrength === "speculative").length,
            },
            findings: review.findings.map((f) => {
              const mine = checks.filter((c) => c.finding === f.title);
              return {
                title: f.title,
                detail: f.detail,
                strength: f.evidenceStrength,
                kind: f.kind,
                verifiedRefs: mine.filter((c) => c.result === "verified").length,
                totalRefs: mine.length,
              };
            }),
            missedAreas: review.missedAreas,
            workerMisunderstood: review.workerMisunderstood,
          }
        : null,
      gate: this.gate,
      gateAnswer: this.gateAnswer,
      workerRunning: this.workerRunning,
      restartedAfterAppRestart: this.restartedAfterAppRestart,
      modelVerified: this.modelVerified,
      outcome: this.outcome,
      error: this.error,
      dev: this.dev,
    };
  }

  private activityLine(): string {
    if (this.activity.total === 0) return "";
    if (this.stage !== "working" && this.stage !== "reviewing") return "";
    const parts: string[] = [];
    if (this.activity.read) parts.push(`读文件 ${this.activity.read}`);
    if (this.activity.glob) parts.push(`列目录 ${this.activity.glob}`);
    if (this.activity.grep) parts.push(`搜索 ${this.activity.grep}`);
    if (this.activity.write) parts.push(`写文件 ${this.activity.write}`);
    return `执行者已进行 ${this.activity.total} 次工具调用${parts.length ? `（${parts.join(" · ")}）` : ""}。`;
  }

  /**
   * Entry: the Owner said something the brain routed to delegation.
   * Resolves the explicit connection, then asks for the one permission only
   * the Owner can give: the workspace folder (read-only, or AR-0 write
   * authority with a recorded reversible baseline).
   */
  async start(
    goal: string,
    settings: ProviderSettings,
    ownerWording?: string,
    authority: Authority = "read-only",
  ): Promise<DelegationPublicState> {
    if (this.busy || this.isActive())
      throw new Error("已有一件正在执行的事；先停止它再开始新的。");
    const trimmed = goal.trim();
    if (!trimmed) throw new Error("先说一说想做成什么。");
    const resolved = resolveConnection(settings);
    if (resolved.status === "none") {
      this.reset();
      this.enter("blocked");
      this.outcome = "blocked";
      this.error =
        "当前未连接 AI 服务，这个执行步骤无法开始。要继续，请在「连接设置」里显式连接一个服务。";
      return this.publicState();
    }
    this.busy = true;
    this.reset();
    this.authority = authority;
    this.goal = trimmed.slice(0, 8000);
    // §17: the provenance record keeps the Owner's verbatim words, even when
    // the delegated goal is the brain's restatement of them. Set AFTER the
    // reset above — reset() clears the field otherwise.
    this.ownerWordingVerbatim =
      typeof ownerWording === "string" && ownerWording.trim()
        ? ownerWording.trim().slice(0, 8000)
        : null;
    this.enter("awaiting-authority");
    try {
      const picked = await this.deps.pickWorkspace(this.authority);
      // The picker can outlive a Stop (the Owner may stop while the native
      // dialog is open); a stale start must never clobber the newer state.
      if (this.stopRequested) {
        this.finishStop();
        return this.publicState();
      }
      if (!picked) {
        this.reset();
        this.error = "没有选择文件夹，这次没有开始。";
        this.busy = false;
        return this.publicState();
      }
      this.workspace = path.resolve(picked);
    } catch (e) {
      if (this.stopRequested) {
        this.finishStop();
        return this.publicState();
      }
      this.reset();
      this.enter("failed");
      this.outcome = "failed";
      this.error = e instanceof Error ? e.message : "文件夹选择没有完成。";
      this.busy = false;
      return this.publicState();
    }

    const runId = `ed1-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    this.runId = runId;
    this.startedAt = Date.now();
    this.store = new ProvenanceStore(
      this.deps.delegationDir,
      emptyProvenance(runId),
    );
    this.store.mutate((r) => {
      r.ownerWording = this.ownerWordingVerbatim ?? this.goal;
      r.workspace.canonicalPath = this.workspace!;
      r.workspace.authority = this.authority;
      r.connection.provider = resolved.config.provider;
      r.connection.endpoint = sanitizeEndpoint(resolved.config.baseURL);
    });
    void this.loop(resolved.config, resolved.config.provider === "mock");
    return this.publicState();
  }

  /** §16: stop the worker process and the loop, honestly. */
  stop(): DelegationPublicState {
    if (!this.isActive()) return this.publicState();
    this.stopRequested = true;
    this.worker?.stop();
    if (!this.workerRunning) this.finishStop();
    return this.publicState();
  }

  private finishStop(): void {
    this.enter("stopped");
    this.outcome = "stopped";
    this.workerRunning = false;
    this.store?.mutate((r) => {
      r.stopState = {
        stoppedByUser: true,
        workerProcessEnded: !this.worker?.isRunning(),
        cleanedUpAt: new Date().toISOString(),
      };
      r.outcome = "stopped";
    });
    this.snapshotTask();
    this.busy = false;
  }

  /** §14: answer the one genuine human gate. The choice is recorded; in ED-1
   * no execution follows it. */
  answerGate(choice: "A" | "B"): DelegationPublicState {
    if (this.stage !== "human-gate" || !this.gate) return this.publicState();
    const option = choice === "A" ? this.gate.optionA : this.gate.optionB;
    this.gateAnswer = option.label;
    this.store?.mutate((r) => {
      r.gate = { question: this.gate!.question, answer: option.label };
    });
    this.enter("done");
    this.outcome = "asked-human";
    this.captureIntegrity();
    this.snapshotTask();
    return this.publicState();
  }

  /** Clears a finished card; the provenance record stays on disk. */
  dismiss(): DelegationPublicState {
    if (this.isActive()) return this.publicState();
    this.reset();
    clearPersistedTask(this.deps.delegationDir);
    return this.publicState();
  }

  private reset(): void {
    this.stage = "idle";
    this.goal = "";
    this.ownerVisibleExplanation = "";
    this.workspace = null;
    this.workspaceLabel = null;
    this.startedAt = 0;
    this.error = null;
    this.outcome = null;
    this.review = null;
    this.gate = null;
    this.gateAnswer = null;
    this.workerRunning = false;
    this.restartedAfterAppRestart = false;
    this.modelVerified = false;
    this.activity = { total: 0, read: 0, glob: 0, grep: 0, write: 0 };
    this.dev = null;
    this.worker = null;
    this.store = null;
    this.baseline = null;
    this.stopRequested = false;
    this.ownerWordingVerbatim = null;
    this.workerBinary = null;
    this.workerConfigPath = null;
    this.workerRequestedModel = null;
    this.workerProviderId = null;
    this.authority = "read-only";
    this.writeBaseline = null;
    this.probes = [];
    this.changes = null;
    this.revertedAt = null;
    this.revertNote = null;
    this.ownerAcceptedAt = null;
    this.artifactName = null;
  }

  private enter(stage: DelegationStage): void {
    this.stage = stage;
    this.store?.mutate((r) =>
      r.stages.push({ stage, at: new Date().toISOString() }),
    );
  }

  // ------------------------------------------------------------------ loop

  private async loop(config: LlmConfig, isMock: boolean): Promise<void> {
    try {
      // AR-0: write mode requires a verified reversible baseline before the
      // worker may touch anything; refusals are honest and leave nothing.
      if (this.authority === "workspace-write") {
        const prep = await prepareWriteWorkspace(this.workspace!);
        if (!prep.ok) {
          this.enter("blocked");
          this.outcome = "blocked";
          this.error = prep.reason;
          this.snapshotTask();
          this.busy = false;
          return;
        }
        this.writeBaseline = {
          head: prep.head,
          initializedRepo: prep.mode === "initialized-repo",
        };
        this.store?.mutate((r) => {
          r.workspace.initializedRepo = this.writeBaseline!.initializedRepo;
          r.revert.available = true;
        });
      }

      this.baseline = await captureBaseline(this.workspace!);
      this.store?.mutate((r) => {
        r.integrity = {
          isRepo: this.baseline!.isRepo,
          headBefore: this.baseline!.head,
          headAfter: null,
          headUnchanged: null,
          porcelainBefore: this.baseline!.porcelain,
          porcelainAfter: "",
          trackedUnchanged: null,
          untrackedBefore: this.baseline!.untracked,
          untrackedAfter: null,
        };
      });

      // ---- contract: the current bounded task (never the Owner's words).
      this.enter("contracting");
      const contract = isMock
        ? hardenContract(
            mockContractDraft(this.goal, this.workspace!, this.authority),
            this.goal,
            this.workspace!,
            this.authority,
          )
        : await this.formContract(config);
      if (this.stopRequested) return this.finishStop();
      this.ownerVisibleExplanation = contract.ownerVisibleExplanation;
      this.store?.mutate((r) => {
        r.contract = contract;
      });

      // ---- worker execution.
      this.enter("working");
      this.workerRunning = true;
      let run: WorkerRunRecord;
      if (isMock) {
        await new Promise((r) => setTimeout(r, 700));
        run = mockWorkerRun(
          this.workspace!,
          buildWorkerMessage(contract),
          this.runId!,
          this.authority,
        );
      } else {
        run = await this.runRealWorker(config, buildWorkerMessage(contract), null);
      }
      this.workerRunning = false;
      this.store?.mutate((r) => {
        r.workerRuns.push(run);
      });
      if (this.stopRequested) return this.finishStop();
      if (!run.sessionID || run.finalText.trim().length < 50) {
        this.enter("failed");
        this.outcome = "failed";
        this.error = run.timedOut
          ? `执行者用了太久没有完成，这一步停在这里。${this.untouchedNote()}`
          : run.stoppedByUser
            ? "执行者被停止。"
            : `执行者没有交回有效结果。${this.untouchedNote()}可以重试。`;
        this.snapshotTask();
        this.busy = false;
        return;
      }

      // ---- §3 hard gate: which model REALLY answered?
      if (isMock) {
        this.modelVerified = true;
        this.dev = {
          backend: "mock",
          backendVersion: "dev-demo",
          requestedModel: run.requestedModel,
          actualModel: run.identity?.modelID ?? "mock-worker",
          actualProvider: run.identity?.providerID ?? "mock",
          endpoint: null,
          source: "user",
          sessions: run.sessionID ? [run.sessionID] : [],
          toolCalls: run.tools.reduce<Record<string, number>>((acc, t) => {
            acc[t.tool] = (acc[t.tool] ?? 0) + 1;
            return acc;
          }, {}),
          providerSteps: run.providerSteps,
          tokens: run.tokens,
          integrity: null,
          redelegations: 0,
          provenancePath: this.store?.provenancePath ?? null,
        };
        this.store?.mutate((r) => {
          r.connection.actualWorkerModel = run.identity?.modelID ?? null;
          r.connection.modelVerified = true;
          r.sessionVerification = "verified";
        });
      } else if (this.modelMismatch(run)) {
        const identity = run.identity!;
        this.enter("failed");
        this.outcome = "failed";
        this.error = `执行者实际使用的模型（${identity.providerID}/${identity.modelID}）和显式连接选择的模型（${config.model}）不一致。为避免在错误的模型上继续，这一步已停止；${this.untouchedNote()}`;
        this.snapshotTask();
        this.busy = false;
        return;
      }

      // ---- executive review + mechanical verification (+ ≤1 redelegation).
      let pass = 0;
      let review: ExecutiveReview;
      let currentRun = run;
      let probesFailed = false;
      let probesRan = false;
      while (true) {
        pass += 1;
        this.enter(pass === 1 ? "reviewing" : "redelegating");
        if (this.stopRequested) return this.finishStop();
        review = isMock
          ? parseReview(mockReview(currentRun.finalText))
          : await executiveCall(config, {
              system: REVIEW_SYSTEM,
              payload: {
                ownerGoal: this.goal,
                contract,
                workerReport: currentRun.finalText.slice(0, 12_000),
                workerToolSummary: summarizeTools(currentRun),
                ...(pass > 1
                  ? {
                      previousFindings: this.review!.findings.map((f) => f.title),
                      previousMissedAreas: this.review!.missedAreas,
                    }
                  : {}),
              },
              maxOutputTokens: 8000,
              timeoutMs: REVIEW_TIMEOUT_MS,
              parse: parseReview,
            });
        this.review = review;
        this.store?.mutate((r) => {
          r.reviews.push({ pass, review });
        });
        this.enter("verifying");
        const checks = verifyFindings(this.workspace!, review);
        this.store?.mutate((r) => {
          r.refChecks.push({ pass, checks });
        });
        // AR-0: mechanical reality checks — does it actually build/open?
        if (this.authority === "workspace-write") {
          const plans = planProbes(this.workspace!);
          probesRan = plans.length > 0;
          this.probes = await runProbes(this.workspace!, plans);
          probesFailed = this.probes.some((p) => !p.ok);
          this.store?.mutate((r) => {
            r.probes = this.probes;
          });
        }
        if (this.stopRequested) return this.finishStop();

        // ---- §13: at most ONE automatic redelegation, formulated by us.
        const reviewWantsRedelegation =
          review.needsRedelegation && review.redelegationBrief;
        const probeBrief = probesFailed
          ? `现实核验没有通过：${this.probes
              .filter((p) => !p.ok)
              .map((p) => `「${p.name}」失败`)
              .join("、")}。请修复工作区里的产物，使这些核验能通过，然后重新交付。`
          : null;
        if (
          pass === 1 &&
          (reviewWantsRedelegation || probeBrief) &&
          currentRun.sessionID &&
          !isMock
        ) {
          const brief =
            (reviewWantsRedelegation ? review.redelegationBrief : "") ||
            (probeBrief ?? "");
          this.store?.mutate((r) => {
            r.redelegations = 1;
          });
          // stage is already "redelegating" (loop top, pass 2)
          this.workerRunning = true;
          currentRun = await this.runRealWorker(
            config,
            brief +
              (this.authority === "workspace-write"
                ? WORKER_RULES_WRITE
                : WORKER_RULES),
            currentRun.sessionID,
          );
          this.workerRunning = false;
          this.store?.mutate((r) => {
            r.workerRuns.push(currentRun);
          });
          if (this.stopRequested) return this.finishStop();
          if (this.modelMismatch(currentRun)) {
            const identity = currentRun.identity!;
            this.enter("failed");
            this.outcome = "failed";
            this.error = `补充检查时执行者实际使用的模型（${identity.providerID}/${identity.modelID}）和显式连接选择的模型不一致。这一步已停止；${this.untouchedNote()}`;
            this.snapshotTask();
            this.busy = false;
            return;
          }
          if (currentRun.finalText.trim().length < 50) break;
          continue;
        }
        break;
      }

      // ---- AR-0: capture what actually changed (mechanically, from git).
      if (this.authority === "workspace-write") {
        const captured = await captureChanges(this.workspace!);
        if (captured) {
          this.changes = captured;
          this.artifactName = pickArtifactName(captured.files);
          this.store?.mutate((r) => {
            r.changes = this.changes;
            r.artifactName = this.artifactName;
          });
        }
      }
      // ---- §14 honesty: in write mode, "checked" requires the reality
      // checks to have run AND passed; anything less is recorded unverified.
      // Neither is ever "accepted" — that word belongs to the Owner alone.
      const unverified =
        this.authority === "workspace-write" && (!probesRan || probesFailed);

      // ---- human gate or done.
      if (review.ownerDecision) {
        this.gate = review.ownerDecision;
        this.enter("human-gate");
        this.snapshotTask();
        this.busy = false;
        return;
      }
      this.enter("done");
      this.outcome = unverified
        ? "unverified"
        : (this.store?.data.redelegations ?? 0) > 0
          ? "redeployed-once"
          : "checked";
      this.captureIntegrity();
      this.snapshotTask();
      this.busy = false;
    } catch (e) {
      if (this.stopRequested) return this.finishStop();
      this.enter(e instanceof WorkerUnavailableError ? "blocked" : "failed");
      this.outcome =
        e instanceof WorkerUnavailableError ? "blocked" : "failed";
      this.error = e instanceof Error
        ? `这个执行步骤没有完成：${e.message} ${this.untouchedNote()}`
        : `这个执行步骤没有完成。${this.untouchedNote()}`;
      this.workerRunning = false;
      this.snapshotTask();
      this.busy = false;
    }
  }

  /** Owner-facing note about what the run did or did not change. */
  private untouchedNote(): string {
    return this.authority === "workspace-write"
      ? "已经产生的改动保留在工作区，可以一键恢复到开始前。"
      : "项目保持只读未动。";
  }

  /** §3/§17: confirmed mismatch -> stop; unverifiable session -> honest flag,
   * never a silent PASS. Mock runs (no real backend) are exempt. */
  private modelMismatch(run: WorkerRunRecord): boolean {
    if (!this.workerProviderId || !this.workerRequestedModel) return false;
    if (run.identity && run.identityVerified)
      return run.identity.modelID !== this.expectedModelId() ||
        run.identity.providerID !== this.workerProviderId;
    return false;
  }

  private expectedModelId(): string {
    return this.workerRequestedModel?.split("/").slice(1).join("/") ?? "";
  }

  private async formContract(
    config: LlmConfig,
  ): Promise<ReturnType<typeof hardenContract>> {
    const write = this.authority === "workspace-write";
    const draft = await executiveCall(config, {
      system: write ? BUILD_CONTRACT_SYSTEM : CONTRACT_SYSTEM,
      payload: {
        ownerGoal: this.goal,
        workspaceKind: write
          ? "Owner 通过系统文件夹选择器授权的写入目标文件夹（已记录可恢复基线）"
          : "Owner 通过系统文件夹选择器授权的项目文件夹（只读）",
        workspacePath: this.workspace,
        firstMoveDefault: write
          ? "把已定方向做成最小可用的产物"
          : "先只读调查、不做任何修改",
      },
      maxOutputTokens: 3000,
      timeoutMs: CONTRACT_TIMEOUT_MS,
      parse: parseContractDraft,
    });
    return hardenContract(draft, this.goal, this.workspace!, this.authority);
  }

  private async runRealWorker(
    config: LlmConfig,
    message: string,
    sessionID: string | null,
  ): Promise<WorkerRunRecord> {
    if (!this.workerBinary) {
      const binary = await resolveOpenCode();
      this.workerBinary = binary.path;
      const requested = requestedWorkerModel(config);
      this.workerRequestedModel = requested;
      this.workerProviderId = requested.split("/")[0];
      this.store?.mutate((r) => {
        r.backend = {
          name: "opencode",
          version: binary.version,
          binary: binary.path,
        };
        r.connection.requestedModel = requested;
      });
      this.dev = {
        backend: "opencode",
        backendVersion: binary.version,
        requestedModel: requested,
        actualModel: null,
        actualProvider: null,
        endpoint: sanitizeEndpoint(config.baseURL),
        source: "user",
        sessions: [],
        toolCalls: {},
        providerSteps: 0,
        tokens: { input: 0, output: 0 },
        integrity: null,
        redelegations: 0,
        provenancePath: this.store?.provenancePath ?? null,
      };
    }
    const configPath = writeScopedConfig(
      path.join(this.deps.delegationDir, this.runId!),
      config,
      this.authority,
    );
    this.workerConfigPath = configPath;
    setWorkerKeySecret(config.apiKey);
    this.worker = new OpenCodeWorker();
    const index = this.store?.data.workerRuns.length ?? 0;
    const run = await this.worker.run({
      message,
      sessionID,
      requestedModel: this.workerRequestedModel!,
      workspace: this.workspace!,
      timeoutMs: WORKER_TIMEOUT_MS,
      title: `prompter-${this.runId}${sessionID ? "-followup" : ""}`,
      configPath,
      binary: this.workerBinary,
    });
    run.index = index;
    this.activity = {
      total: run.tools.length,
      read: run.tools.filter((t) => t.tool === "read").length,
      glob: run.tools.filter((t) => t.tool === "glob").length,
      grep: run.tools.filter((t) => t.tool === "grep").length,
      write: run.tools.filter((t) => t.tool === "write" || t.tool === "edit")
        .length,
    };
    this.store?.writeWorkerEvents(run);

    // Independent identity proof for every real run (§3/§17).
    if (run.sessionID) {
      const identity = await verifyWorkerIdentity(
        this.workerBinary,
        configPath,
        run.sessionID,
        this.workspace!,
      );
      run.identity = identity;
      run.identityVerified = identity !== null;
      const verified =
        identity !== null &&
        identity.modelID === this.expectedModelId() &&
        identity.providerID === this.workerProviderId;
      this.modelVerified = verified;
      this.store?.mutate((r) => {
        r.connection.actualWorkerModel = identity?.modelID ?? null;
        r.connection.actualWorkerProvider = identity?.providerID ?? null;
        r.connection.modelVerified = verified;
        r.connection.modelMismatchNote =
          identity && !verified
            ? `请求 ${this.workerRequestedModel}，实际 ${identity.providerID}/${identity.modelID}`
            : null;
        r.sessionVerification = identity ? (verified ? "verified" : "unverified") : "unverified";
      });
      if (this.dev)
        this.dev = {
          ...this.dev,
          actualModel: identity?.modelID ?? null,
          actualProvider: identity?.providerID ?? null,
          sessions: run.sessionID
            ? [...this.dev.sessions, run.sessionID]
            : this.dev.sessions,
          toolCalls: run.tools.reduce<Record<string, number>>((acc, t) => {
            acc[t.tool] = (acc[t.tool] ?? 0) + 1;
            return acc;
          }, {}),
          providerSteps: run.providerSteps,
          tokens: run.tokens,
          redelegations: this.store?.data.redelegations ?? 0,
        };
    }
    return run;
  }

  private captureIntegrity(): void {
    const before = this.baseline;
    if (!before || !before.isRepo || !this.workspace) return;
    void captureIntegrity(this.workspace, before).then((after) => {
      this.store?.mutate((r) => {
        r.integrity = after;
      });
      if (this.dev)
        this.dev = { ...this.dev, integrity: after };
      this.snapshotTask();
    });
  }

  private snapshotTask(): void {
    if (!this.runId) return;
    const pub = this.publicState();
    const task: PersistedTask = {
      runId: this.runId,
      goal: this.goal,
      stage: this.stage,
      stageLine: this.stageLine(),
      outcome: this.outcome,
      updatedAt: new Date().toISOString(),
      workerRunning: this.workerRunning,
      authority: this.authority,
      probes: this.probes,
      changes: this.changes,
      revertAvailable: this.revertAvailable(),
      revertedAt: this.revertedAt,
      revertBaseline:
        this.authority === "workspace-write" && this.writeBaseline
          ? {
              workspacePath: this.workspace ?? "",
              head: this.writeBaseline.head,
              initializedRepo: this.writeBaseline.initializedRepo,
            }
          : null,
      review: pub.review,
      gate: this.gate,
      gateAnswer: this.gateAnswer,
      modelVerified: this.modelVerified,
      workspaceName: this.workspace ? workspaceName(this.workspace) : this.workspaceLabel,
      ownerAccepted: this.ownerAcceptedAt !== null,
      artifactName: this.artifactName,
      dev: this.dev,
      provenancePath: this.store?.provenancePath ?? null,
    };
    persistTask(this.deps.delegationDir, task);
  }
}

/** AR-1b: mechanically pick the one file the Owner most plausibly wants to
 * open, from the captured change set only. No model, no worker input. */
export function pickArtifactName(files: string[]): string | null {
  if (files.length === 0) return null;
  const normalized = files.map((f) => f.replace(/\\/g, "/"));
  const index = normalized.find((f) => f === "index.html");
  if (index) return index;
  const rootHtml = normalized.find(
    (f) => f.endsWith(".html") && !f.includes("/"),
  );
  if (rootHtml) return rootHtml;
  const anyHtml = normalized.find((f) => f.endsWith(".html"));
  if (anyHtml) return anyHtml;
  const py = normalized.find((f) => f.endsWith(".py") && !f.includes("/"));
  if (py) return py;
  if (normalized.length === 1 && !normalized[0].endsWith(".json"))
    return normalized[0];
  return null;
}

function summarizeTools(run: WorkerRunRecord): string[] {
  return run.tools.map(
    (t) =>
      `${t.tool}:${String(
        (t.input as { filePath?: string })?.filePath ??
          (t.input as { command?: string })?.command ??
          (t.input as { pattern?: string })?.pattern ??
          "",
      )}`,
  );
}
