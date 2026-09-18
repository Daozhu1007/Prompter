import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import {
  MAX_EPISODE_MOVES,
  type GoalBeginMove,
  type GoalMoveEntry,
  type GoalMoveOutcome,
  type GoalPublicState,
  type GoalState,
  type GoalStatus,
  type GoalUnknown,
  type StewardDecision,
  type StewardMoveKind,
} from "./types";

/**
 * GoalStore — the persistent half of the stewardship kernel.
 *
 * Rules baked in here, mechanically:
 * - §22: `originalGoal` is written exactly once (goalBegin) with the
 *   Owner's verbatim words; corrections only touch workingUnderstanding.
 * - §20: `complete` always carries a grounded completion note.
 * - §3/§13: `blocked` always carries an honest reason and kind.
 * - §21: at most MAX_EPISODE_MOVES autonomous steward transitions per
 *   episode; past that the goal parks (explicit 继续, no background loop).
 * - §19: restore never resumes anything; a mid-flight goal comes back as a
 *   parked goal with a restart note.
 *
 * This file is also the goal provenance record: verbatim wording, every
 * decision (including guard rewrites), every outcome summary, timestamps.
 */

const STATE_FILE = "state.json";
const MAX_MOVE_LOG = 12;
const MAX_UNKNOWNS = 5;

function emptyState(originalGoal: string, now = new Date()): GoalState {
  return {
    schema: "prompter-next/goal-state@1",
    originalGoal,
    originalAt: now.toISOString(),
    workingUnderstanding: originalGoal,
    unresolved: [],
    status: "understanding",
    currentMove: null,
    nextStep: null,
    pendingQuestion: null,
    pendingMaterial: null,
    episodeMoves: 0,
    lastDecisionMove: null,
    lastOutcome: null,
    moveLog: [],
    blockedReason: null,
    blockedKind: null,
    completionNote: null,
    restarted: false,
    updatedAt: now.toISOString(),
  };
}

const clamp = (s: unknown, n: number): string =>
  typeof s === "string" ? s.slice(0, n) : "";

function clampUnknowns(raw: unknown): GoalUnknown[] {
  if (!Array.isArray(raw)) return [];
  const out: GoalUnknown[] = [];
  for (const u of raw.slice(0, MAX_UNKNOWNS)) {
    if (!u || typeof u !== "object") continue;
    const candidate = u as Partial<GoalUnknown>;
    const description = clamp(candidate.description, 160).trim();
    if (!description) continue;
    out.push({
      description,
      ownership:
        candidate.ownership === "human" ||
        candidate.ownership === "world" ||
        candidate.ownership === "defaultable"
          ? candidate.ownership
          : "world",
      importance:
        candidate.importance === "blocking" ||
        candidate.importance === "material" ||
        candidate.importance === "minor"
          ? candidate.importance
          : "material",
    });
  }
  return out;
}

/** §17/§18: outcomes enter the record bounded and compressed. Raw material
 * excerpts and raw worker reports never pass through here. */
export function summarizeOutcome(outcome: GoalMoveOutcome): string {
  switch (outcome.kind) {
    case "inspect_material":
      return `材料查看完成：可见 ${outcome.counts.total} 项，读出 ${outcome.counts.read} 份；要点 ${outcome.findings.length} 条。`;
    case "inspect_system":
      return `本机检查完成：${outcome.results
        .map((r) => `${r.tool}=${r.status}`)
        .join("、") || "无结果"}。`;
    case "delegation": {
      const auth =
        outcome.authority === "workspace-write" ? "写入" : "只读";
      const probeLine =
        (outcome.probes ?? []).length > 0
          ? `；核验：${(outcome.probes ?? [])
              .map((p) => `${p.name}${p.ok ? "通过" : "失败"}`)
              .join("、")}`
          : "";
      return `执行步骤结束（${auth}/${outcome.stage}${outcome.outcome ? `/${outcome.outcome}` : ""}${probeLine}）：${clamp(
        outcome.reviewSummary ?? outcome.error ?? "无复核摘要",
        400,
      )}`;
    }
    case "gate_answer":
      return `你选择了：${clamp(outcome.choice, 80)}`;
    case "human_reply":
      return `你说：${clamp(outcome.text, 400)}`;
    case "owner_acceptance":
      return "你已看过产物并明确接受这个结果。";
    case "continuation":
      return "继续推进这件事。";
  }
}

export class GoalStore {
  private state: GoalState | null = null;

  constructor(private readonly dir: string) {}

  private get file(): string {
    return path.join(this.dir, STATE_FILE);
  }

  private flush(): void {
    if (!this.state) return;
    // every mutation advances the record's own timestamp (§19: an honest
    // restart story needs to know when the goal last actually changed)
    this.state.updatedAt = new Date().toISOString();
    try {
      mkdirSync(this.dir, { recursive: true });
      writeFileSync(this.file, JSON.stringify(this.state, null, 2));
    } catch {
      /* best-effort; the loop continues */
    }
  }

  /** §19/§22: called once at app boot. The goal (with its verbatim original
   * wording) survives; nothing resumes. A mid-flight goal becomes parked. */
  restore(): GoalPublicState | null {
    try {
      if (!existsSync(this.file)) return null;
      const raw = JSON.parse(readFileSync(this.file, "utf8")) as GoalState;
      if (!raw || raw.schema !== "prompter-next/goal-state@1" || !raw.originalGoal)
        return null;
      this.state = raw;
      if (this.state.status === "progressing" || this.state.status === "understanding") {
        // Whatever was running stopped when the app closed. Force the
        // explicit-continuation state instead of pretending to continue.
        this.state.restarted = true;
        this.state.episodeMoves = Math.max(this.state.episodeMoves, MAX_EPISODE_MOVES);
        this.state.pendingMaterial = null;
        this.flush();
      }
      return this.publicState();
    } catch {
      return null;
    }
  }

  /** §22: the only writer of originalGoal. Replaces any previous goal. The
   * episode-entry decision (if it exists) folds in atomically. */
  begin(text: string, firstMove?: GoalBeginMove): GoalPublicState {
    const original = text.trim().slice(0, 8000);
    this.state = emptyState(original);
    if (firstMove) this.applyFirstMove(firstMove);
    this.flush();
    return this.publicState();
  }

  current(): GoalPublicState | null {
    return this.state ? this.publicState() : null;
  }

  /** 开始另一件事: the goal leaves the active slot (the record stays in the
   * transcript and, until overwritten, on disk). */
  clear(): void {
    this.state = null;
    try {
      if (existsSync(this.file)) writeFileSync(this.file, JSON.stringify(null));
    } catch {
      /* best-effort */
    }
  }

  /** True while the owner can still steer this goal with replies. */
  isActive(): boolean {
    return (
      this.state !== null &&
      this.state.status !== "complete" &&
      this.state.status !== "blocked"
    );
  }

  /** Record what the last move produced BEFORE asking the brain again. A
   * human reply also clears the pending question and re-opens the episode. */
  noteOutcome(outcome: GoalMoveOutcome): void {
    if (!this.state) return;
    this.state.lastOutcome = summarizeOutcome(outcome);
    if (outcome.kind === "human_reply") {
      this.state.pendingQuestion = null;
      if (this.state.status === "needs_human") this.state.status = "progressing";
      this.state.episodeMoves = 0;
    }
    this.flush();
  }

  /** §21: a new episode (fresh owner input or explicit 继续) refills the
   * autonomous move budget. */
  resetEpisode(): void {
    if (!this.state) return;
    this.state.episodeMoves = 0;
    this.flush();
  }

  /** The first-move brain's decision at episode entry, folded into the goal
   * record. Settled answers complete the goal without stewardship (§33:
   * simple Q&A stays lightweight); a boundary explanation is an honest
   * capability block; prepare_handoff's artifact is the justified endpoint
   * for this product generation. */
  applyFirstMove(move: GoalBeginMove): GoalPublicState | null {
    if (!this.state) return null;
    this.state.workingUnderstanding =
      clamp(move.understoodGoal, 300).trim() || this.state.originalGoal;
    const kind = move.move;
    const asSteward: StewardMoveKind =
      kind === "prepare_handoff"
        ? "complete"
        : kind === "explain_boundary"
          ? "blocked"
          : (kind as StewardMoveKind);
    this.state.currentMove = asSteward;
    this.state.lastDecisionMove = asSteward;
    switch (asSteward) {
      case "answer":
        if (move.settlesGoal !== false) {
          this.enterStatus("complete");
          this.state.completionNote =
            clamp(move.response, 400) || "已直接答复。";
        } else {
          this.enterStatus("progressing");
        }
        break;
      case "complete":
        this.enterStatus("complete");
        this.state.completionNote =
          clamp(move.response, 400) || "交接清单已经生成。";
        break;
      case "blocked":
        this.enterStatus("blocked");
        this.state.blockedKind = "capability";
        this.state.blockedReason = clamp(move.response, 400);
        break;
      case "ask_human":
        this.enterStatus("needs_human");
        this.state.pendingQuestion = clamp(move.humanQuestion ?? "", 300);
        break;
      default:
        this.enterStatus("progressing");
        this.state.pendingMaterial =
          asSteward === "request_material"
            ? clamp(move.materialRequest?.reason ?? "", 400)
            : null;
    }
    this.logMove(asSteward, "first-move", move.response);
    this.flush();
    return this.publicState();
  }

  /**
   * Apply a steward decision with the product's mechanical guards. The
   * returned decision is what the UI executes — it may have been rewritten
   * by a guard (recorded in the move log, never silently).
   */
  applyDecision(
    raw: StewardDecision,
    opts: { via: "steward"; materialAttached: boolean },
  ): { decision: StewardDecision; state: GoalPublicState } {
    if (!this.state) throw new Error("没有正在处理的目标。");
    const decision: StewardDecision = {
      ...raw,
      workingUnderstanding:
        clamp(raw.workingUnderstanding, 300).trim() || this.state.workingUnderstanding,
      unknowns: clampUnknowns(raw.unknowns),
      response: clamp(raw.response, 1600),
      nextStep: clamp(raw.nextStep, 200),
    };
    const notes: string[] = [];

    // §6/§7 guard: an ask must aim at a genuinely human-owned, non-minor
    // unknown. World facts are Prompter's to discover; defaultables are
    // Prompter's to decide. A violating ask degrades to an honest answer.
    if (decision.move === "ask_human") {
      const ask = decision.humanQuestion;
      if (!ask || !clamp(ask.question, 300).trim()) {
        notes.push("ask_human 缺少问题内容，已降级为直接答复。");
        decision.move = "answer";
      } else if (ask.unknown.importance === "minor") {
        notes.push("问题指向的是次要未知，按归属不应打断你，已降级为直接答复。");
        decision.move = "answer";
      } else {
        const listed = decision.unknowns.find(
          (u) => u.description === clamp(ask.unknown.description, 160).trim(),
        );
        if (listed && listed.ownership !== "human") {
          notes.push(
            `该未知被归类为${listed.ownership === "world" ? "世界可知" : "可默认"}，不应问你，已降级为直接答复。`,
          );
          decision.move = "answer";
        }
      }
    }
    // Capability guard: inspect_material without material in hand cannot
    // run; it becomes the honest material request instead.
    if (decision.move === "inspect_material" && !opts.materialAttached) {
      notes.push("材料还没在手边，查看改为请求材料。");
      decision.move = "request_material";
      decision.materialRequest = decision.materialRequest ?? {
        kind: "either",
        reason: "这一步需要先看到真实材料才能做。",
      };
    }
    if (decision.move === "inspect_system") {
      const tools = (decision.systemProbe?.tools ?? []).filter((t) =>
        typeof t === "string" && t.trim(),
      );
      if (!tools.length) {
        notes.push("没有指明要检查的允许名单内工具，已降级为直接答复。");
        decision.move = "answer";
        decision.systemProbe = undefined;
      } else {
        decision.systemProbe = { tools: tools.slice(0, 4) };
      }
    }
    if (decision.move === "complete" && !decision.completionNote)
      decision.completionNote = clamp(decision.response, 400);
    if (decision.move === "blocked") {
      decision.blockedReason =
        clamp(decision.blockedReason, 400) || clamp(decision.response, 400);
      decision.blockedKind =
        decision.blockedKind === "authority" ||
        decision.blockedKind === "evidence" ||
        decision.blockedKind === "capability"
          ? decision.blockedKind
          : "capability";
    }

    this.state.workingUnderstanding = decision.workingUnderstanding;
    this.state.unresolved = decision.unknowns;
    this.state.currentMove = decision.move;
    this.state.lastDecisionMove = decision.move;
    this.state.nextStep = decision.nextStep;
    this.state.pendingMaterial =
      decision.move === "request_material"
        ? clamp(decision.materialRequest?.reason ?? "", 400)
        : null;
    switch (decision.move) {
      case "ask_human":
        this.enterStatus("needs_human");
        this.state.pendingQuestion = clamp(
          decision.humanQuestion?.question ?? "",
          300,
        );
        break;
      case "blocked":
        this.enterStatus("blocked");
        this.state.blockedReason = decision.blockedReason!;
        this.state.blockedKind = decision.blockedKind!;
        break;
      case "complete":
        this.enterStatus("complete");
        this.state.completionNote = decision.completionNote!;
        break;
      default:
        this.enterStatus("progressing");
        if (decision.move !== "answer") this.state.nextStep = decision.nextStep;
    }
    this.state.episodeMoves += 1;
    this.logMove(
      decision.move,
      notes.length ? "guard" : opts.via,
      decision.response,
      notes,
    );
    this.flush();
    return { decision, state: this.publicState() };
  }

  /** §19/§21: parked = still moving, but this episode's autonomous budget is
   * spent or the steward chose to hand the floor back to the owner. */
  private parked(): boolean {
    if (!this.state) return false;
    if (this.state.status !== "progressing") return false;
    return (
      this.state.lastDecisionMove === "answer" ||
      this.state.episodeMoves >= MAX_EPISODE_MOVES
    );
  }

  private enterStatus(status: GoalStatus): void {
    if (!this.state) return;
    this.state.status = status;
    if (status !== "needs_human") this.state.pendingQuestion = null;
    if (status !== "blocked") {
      // keep last blocked note out of fresh states
      if (status === "progressing" || status === "understanding") {
        this.state.blockedReason = null;
        this.state.blockedKind = null;
      }
    }
    if (status !== "complete" && status === "progressing")
      this.state.completionNote = null;
  }

  private logMove(
    move: StewardMoveKind,
    via: GoalMoveEntry["via"],
    summary: string,
    guardNotes: string[] = [],
  ): void {
    if (!this.state) return;
    const entry: GoalMoveEntry = {
      at: new Date().toISOString(),
      move,
      via,
      summary: clamp(summary, 160),
    };
    if (guardNotes.length) entry.guardNote = guardNotes.join(" ");
    this.state.moveLog = [...this.state.moveLog, entry].slice(-MAX_MOVE_LOG);
  }

  publicState(): GoalPublicState {
    if (!this.state) throw new Error("没有正在处理的目标。");
    return {
      ...this.state,
      moveLog: this.state.moveLog.slice(-MAX_MOVE_LOG),
      parked: this.parked(),
    };
  }
}
