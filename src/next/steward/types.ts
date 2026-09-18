/**
 * GS-0 Goal Stewardship Kernel — shared types.
 *
 * One goal at a time. The original Owner wording is immutable (§22); the
 * working understanding evolves. Every move outcome returns to stewardship
 * (§15): the worker finishing is not the goal finishing (§2), and no
 * nonterminal move may end without a visible next step (§3/§19).
 */

export type GoalUnknownOwnership = "human" | "world" | "defaultable";
export type GoalUnknownImportance = "blocking" | "material" | "minor";

export type GoalUnknown = {
  description: string;
  ownership: GoalUnknownOwnership;
  importance: GoalUnknownImportance;
};

export type GoalStatus =
  | "understanding"
  | "progressing"
  | "needs_human"
  | "blocked"
  | "complete";

/**
 * The steward's move vocabulary (§14). `verify` from the spec's conceptual
 * set is not a model-chosen move: verification is enforced mechanically
 * inside the delegation loop (ref checks) and the deterministic local
 * layers (inspection, probes), so there is nothing for the brain to decide.
 */
export type StewardMoveKind =
  | "answer"
  | "ask_human"
  | "request_material"
  | "inspect_material"
  | "inspect_system"
  | "delegate_agent"
  | "complete"
  | "blocked";

export type GoalMoveVia = "first-move" | "steward" | "guard";

export type GoalMoveEntry = {
  at: string;
  move: StewardMoveKind;
  via: GoalMoveVia;
  /** Owner-facing summary of what was decided (bounded). */
  summary: string;
  /** Mechanical note when a guard rewrote the decision. */
  guardNote?: string;
};

/** What the owner's last move produced, compressed for stewardship. The raw
 * worker report never crosses this boundary (§17/§18) — only the executive
 * summary, counts and honest outcome do. */
export type GoalMoveOutcome =
  | {
      kind: "inspect_material";
      counts: {
        total: number;
        read: number;
        sealed: number;
        unsupported: number;
        deferred: number;
      };
      findings: string[];
      limitations: string[];
    }
  | {
      kind: "inspect_system";
      results: {
        tool: string;
        status: string;
        version?: string;
      }[];
    }
  | {
      kind: "delegation";
      stage: string;
      outcome: string | null;
      /** AR-0: which authority the run ran under ("read-only" |
       * "workspace-write"); absent/null for pre-AR-0 records. */
      authority?: string | null;
      reviewSummary: string | null;
      counts: { strong: number; weak: number; speculative: number } | null;
      missedAreas: string[];
      workerMisunderstood: boolean;
      /** AR-0: mechanical reality-check results, bounded. */
      probes?: { name: string; ok: boolean }[];
      changedFiles?: number | null;
      error: string | null;
    }
  | { kind: "gate_answer"; question: string; choice: string }
  | { kind: "human_reply"; text: string }
  /** AR-1b (§14): the Owner looked at the produced artifact and accepted
   * it. The strongest grounding a complete move can have when the goal is
   * to make that thing. */
  | { kind: "owner_acceptance" }
  /** Nothing new observed (explicit 继续, or an unsettled answer was just
   * delivered): decide the next move from the goal state itself. */
  | { kind: "continuation" };

export type StewardHumanQuestion = {
  question: string;
  /** The human-owned unknown this ask resolves. The product refuses asks
   * aimed at minor unknowns or unknowns classified as world/defaultable. */
  unknown: { description: string; importance: GoalUnknownImportance };
};

export type StewardDecision = {
  workingUnderstanding: string;
  unknowns: GoalUnknown[];
  move: StewardMoveKind;
  /** Owner-facing, decision-first update (§18): what I understood, what I
   * decided, what happened, what happens next. Never an evidence dump. */
  response: string;
  /** Mandatory continuation indicator content (§19). */
  nextStep: string;
  humanQuestion?: StewardHumanQuestion;
  materialRequest?: {
    kind: "files" | "folder" | "either";
    reason: string;
    suggestedLabel?: string;
  };
  systemProbe?: { tools: string[] };
  /** AR-0: delegation intent. "build" asks for the write-capable run
   * (workspace-write with recorded reversible baseline + mechanical reality
   * checks); absent/other = the proven read-only delegation. The product,
   * not the model, decides what the authority actually is. */
  delegateAuthority?: "read-only" | "build";
  /** Required for complete (§20): why the OWNER GOAL is at a justified
   * endpoint — grounded, qualitative, no percentage. */
  completionNote?: string;
  /** Required for blocked (§3/§13): what kind of block, stated honestly. */
  blockedReason?: string;
  blockedKind?: "capability" | "authority" | "evidence";
};

/** Bounded, restart-honest goal record. `originalGoal` is written once by
 * goalBegin and never by anything else (§22). */
export type GoalState = {
  schema: "prompter-next/goal-state@1";
  originalGoal: string;
  originalAt: string;
  workingUnderstanding: string;
  unresolved: GoalUnknown[];
  status: GoalStatus;
  currentMove: StewardMoveKind | null;
  nextStep: string | null;
  pendingQuestion: string | null;
  pendingMaterial: string | null;
  episodeMoves: number;
  lastDecisionMove: StewardMoveKind | null;
  lastOutcome: string | null;
  moveLog: GoalMoveEntry[];
  blockedReason: string | null;
  blockedKind: "capability" | "authority" | "evidence" | null;
  completionNote: string | null;
  /** Set by restore(): shown as "execution did not resume" (§19/§21). */
  restarted: boolean;
  updatedAt: string;
};

export type GoalPublicState = GoalState & {
  /** §19/§21: derived on read — the goal is still open but this episode's
   * autonomous budget is spent (or the steward handed the floor back). */
  parked: boolean;
};

/** The first-move brain's episode-entry decision, folded into the goal
 * record by goalBegin. Field names mirror FirstMove where they overlap. */
export type GoalBeginMove = {
  move: string;
  understoodGoal: string;
  response: string;
  settlesGoal?: boolean;
  humanQuestion?: string;
  materialRequest?: { reason?: string } | undefined;
};

export type StewardOutcomeResult =
  | { ok: true; decision: StewardDecision; state: GoalPublicState }
  | {
      ok: false;
      reason: "no-provider" | "provider-failed";
      message?: string;
      state: GoalPublicState | null;
    };

/** §21: a small bounded number of autonomous steward transitions per
 * episode; beyond it the goal parks with an explicit 继续. */
export const MAX_EPISODE_MOVES = 3;
