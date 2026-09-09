import {
  DEFAULT_QUESTION_CAP,
  STALL_BREAKER_ROUNDS,
  STALL_NOTICE,
  UNLIMITED_THERMAL_CEILING,
  type QuestionCap,
} from "../constants";
import { committedDecisions, emptyIntent } from "../schemas";
import { emptySession } from "../types";
import type {
  AgentReadyArtifact,
  AnswerRecord,
  ClarificationCheckpoint,
  ClarificationQuestion,
  DecisionCandidate,
  GapAssessment,
  IntentState,
  LlmErrorInfo,
  OperationKind,
  Phase,
  ResearchNeed,
  SearchEvidence,
  SessionState,
  SourceRef,
  UnderstandingState,
  UserAnswer,
} from "../schemas";

/*
 * Clarification state machine.
 *
 *   idle → analyzing → (research needed & enabled? → researching → analyzing²)
 *     → (decision frontier) → questionGenerating → waitingForUser
 *     → updatingIntent → (decision frontier) → … loop … → compiling → done
 *   error is recoverable from any async phase via `retry`.
 *   waitingForUser additionally accepts `back` (v0.7.3 reversible
 *   clarification): pop the last answer's checkpoint, restore the pre-answer
 *   state, and let the user revise — with zero LLM involvement until the
 *   replacement answer is submitted.
 *
 * v0.8 RESEARCH AUGMENTATION (one pass, loop-guarded): the first analysis may
 * semantically request web research (ResearchNeed). When Web Search is
 * enabled and no research has run for this session's initial understanding
 * cycle, the machine enters `researching` (a Prompter-owned search pass, not
 * an LLM operation); a successful pass re-enters `analyzing` for the
 * SECOND, authoritative analysis carrying the web evidence, while a failed
 * or empty pass continues from the first-pass understanding (non-fatal). The
 * `researchStatus` guard makes every later path inert — a second-pass
 * analysis that still asks for research, retries, Back/revision, and
 * reloaded sessions never search again.
 *
 * AUQ-3 NO RE-ASK: a decision already committed through the question →
 * answer → commit boundary is ANSWERED. Every frontier that lands
 * (analysisOk / updateOk) is stripped of committed decisionIds before the
 * ask/compile decision, so an answered decision can never re-enter the loop
 * even when a model re-emits it (see stripCommittedFrontierCandidates).
 *
 * `attempt` increases every time the machine ENTERS an async phase, so the
 * effect layer can key side effects on `${phase}:${attempt}` without re-running
 * or skipping work (also safe under React StrictMode double-invocation).
 *
 * Invalid/failed LLM output never overwrites existing state: intent, history
 * and the current question survive an `error` transition untouched.
 */

export type SessionAction =
  | { type: "rehydrate"; state: SessionState }
  | { type: "start"; idea: string; sources?: SourceRef[]; notice?: string }
  | {
      type: "analysisOk";
      intent: IntentState;
      understanding?: UnderstandingState;
      gaps: GapAssessment;
      cap?: QuestionCap;
      sources?: SourceRef[];
      notice?: string;
      /** v0.8: the analysis's semantic research decision (null when absent). */
      researchNeed?: ResearchNeed | null;
      /** v0.8: Web Search enabled, resolved from the live config at decision time. */
      webSearchEnabled?: boolean;
    }
  | {
      /** v0.8: the Prompter search pass finished (it never throws). */
      type: "researchOk";
      status: "ok" | "failed";
      evidence: SearchEvidence[];
      cap?: QuestionCap;
      notice?: string;
    }
  | { type: "questionOk"; question: ClarificationQuestion }
  | { type: "answer"; answer: UserAnswer }
  | { type: "updateOk"; intent: IntentState; understanding?: UnderstandingState; gaps: GapAssessment; cap?: QuestionCap }
  | { type: "reshuffle" }
  | { type: "back" }
  | { type: "finish" }
  | { type: "compileOk"; artifact: AgentReadyArtifact; markdown: string }
  | { type: "artifactEdited"; markdown: string }
  | { type: "recompile" }
  | { type: "llmFailed"; operation: OperationKind | "none"; phaseToRetry: Phase; code: string; message: string; retryable: boolean }
  | { type: "retry" }
  | { type: "reset" };

const ASYNC_PHASES: ReadonlySet<Phase> = new Set([
  "analyzing",
  "researching",
  "questionGenerating",
  "updatingIntent",
  "compiling",
]);

/**
 * GAP_DETECTION: after analysis or an intent update, decide whether another
 * question would materially improve the downstream artifact. Compile when the
 * intent is complete (D2: sufficientlyClear, no gaps, or no CRITICAL dimension
 * left — non-critical unknowns are covered by Expert Defaults at compile
 * time), or when the user-configured cap (C1) is reached. An absent
 * remainingCriticalDimensions (model did not emit the field) falls back to the
 * remainingGaps-only behavior instead of being misread as "nothing critical".
 */
export function decideNextAfterGaps(
  gaps: GapAssessment | null,
  answeredCount: number,
  cap: QuestionCap = DEFAULT_QUESTION_CAP,
): "ask" | "compile" {
  if (cap !== "unlimited" && answeredCount >= cap) return "compile";
  if (!gaps) return "compile";
  if (gaps.sufficientlyClear) return "compile";
  if (gaps.remainingGaps.length === 0) return "compile";
  if (gaps.remainingCriticalDimensions !== undefined) {
    return gaps.remainingCriticalDimensions.length === 0 ? "compile" : "ask";
  }
  return "ask";
}

/**
 * AUQ-3.4 SOFT STOP — the blocking test behind every ask/compile decision.
 * A frontier candidate blocks Compile only when the user must answer it first:
 * a must-ask stopClass, or a conflict with confirmed intent (which is always
 * blocking, even if a model mislabels its stopClass). Absence of the
 * stopClass is read as must-ask, so a legacy model that never emits the field
 * keeps the pre-3.4 behavior: every candidate blocks. Nothing numeric — no
 * score, no completeness, no ask-count logic.
 */
export function isBlockingCandidate(candidate: DecisionCandidate): boolean {
  if (candidate.conflictWithConfirmed?.trim()) return true;
  return candidate.stopClass !== "defaultable" && candidate.stopClass !== "deferable";
}

/** The open candidates that still block Compile (in frontier order). */
export function blockingFrontierCandidates(
  understanding: UnderstandingState | null | undefined,
): DecisionCandidate[] {
  return (understanding?.decisionFrontier ?? []).filter(isBlockingCandidate);
}

/**
 * Intent Core vNext termination: once a working understanding exists, the
 * decision frontier is the sole semantic reason to keep interrupting the
 * user. A null understanding is a backward-compatible restored-session path
 * and deliberately falls back to the legacy gap assessment.
 *
 * AUQ-3.4 soft stop: the loop asks only while a BLOCKING candidate remains.
 * Defaultable/deferable candidates do not block Compile — they ride to the
 * compile step and take their labeled fate there (Expert Default / explicit
 * unresolved / downstream-agent choice). The user-configured cap and the
 * thermal ceiling stay the final safety bounds, never the normal stopping
 * mechanism.
 */
export function decideNextAfterUnderstanding(
  understanding: UnderstandingState | null,
  gaps: GapAssessment | null,
  answeredCount: number,
  cap: QuestionCap = DEFAULT_QUESTION_CAP,
): "ask" | "compile" {
  if (cap !== "unlimited" && answeredCount >= cap) return "compile";
  if (understanding !== null) {
    return blockingFrontierCandidates(understanding).length > 0 ? "ask" : "compile";
  }
  return decideNextAfterGaps(gaps, answeredCount, cap);
}

const SCALAR_INTENT_FIELDS = ["goal", "context", "environment"] as const;
const LIST_INTENT_FIELDS = [
  "requirements",
  "constraints",
  "preferences",
  "integrations",
  "acceptanceCriteria",
  "decisions",
  "unresolvedQuestions",
] as const;

/**
 * Meaningful-delta rule (C3): an update changed the understood intent when a
 * scalar field (goal/context/environment) changed after trimming, or a list
 * field gained, lost, or changed an entry (multiset comparison — an order-only
 * reorder and whitespace-only edits do not count). schemaVersion is ignored.
 * A null "before" (first intent appearing) always counts as a delta.
 */
export function intentHasDelta(before: IntentState | null, after: IntentState): boolean {
  if (!before) return true;
  for (const field of SCALAR_INTENT_FIELDS) {
    if ((before[field] ?? "").trim() !== (after[field] ?? "").trim()) return true;
  }
  for (const field of LIST_INTENT_FIELDS) {
    const beforeSorted = before[field].map((entry) => entry.trim()).sort();
    const afterSorted = after[field].map((entry) => entry.trim()).sort();
    if (beforeSorted.length !== afterSorted.length) return true;
    if (beforeSorted.some((entry, index) => entry !== afterSorted[index])) return true;
  }
  return false;
}

/** Working-theory/frontier changes count as progress even when no new
 * normative requirement was established in IntentState. */
export function understandingHasDelta(
  before: UnderstandingState | null,
  after: UnderstandingState | null,
): boolean {
  if (before === null && after === null) return false;
  if (before === null || after === null) return true;
  if (before.workingTheory.trim() !== after.workingTheory.trim()) return true;
  if (before.decisionFrontier.length !== after.decisionFrontier.length) return true;

  for (let index = 0; index < before.decisionFrontier.length; index += 1) {
    const previous = before.decisionFrontier[index];
    const next = after.decisionFrontier[index];
    if (
      previous.id.trim() !== next.id.trim() ||
      previous.decision.trim() !== next.decision.trim() ||
      previous.whyItMatters.trim() !== next.whyItMatters.trim()
    ) {
      return true;
    }
    const previousDirections = previous.competingDirections.map((entry) => entry.trim());
    const nextDirections = next.competingDirections.map((entry) => entry.trim());
    if (
      previousDirections.length !== nextDirections.length ||
      previousDirections.some((entry, directionIndex) => entry !== nextDirections[directionIndex])
    ) {
      return true;
    }
  }
  return false;
}

export type UpdateOutcome = {
  decision: "ask" | "compile";
  /** Streak of consecutive no-delta update rounds AFTER this round. */
  noDeltaStreak: number;
  /** Non-null when a breaker forced the compile — must be shown to the user. */
  notice: string | null;
};

/**
 * STALL_BREAKER (C3), evaluated after every UpdateIntent round:
 * 1. Two consecutive rounds without a meaningful intent delta while the
 *    assessment still claims remaining critical dimensions → force compile
 *    with a visible notice (asking is no longer productive).
 * 2. Cap modes enforce the configured count cap; Unlimited mode enforces the
 *    absolute thermal ceiling with the same visible notice.
 * 3. Otherwise the decision frontier decides (legacy null understanding falls
 *    back to the completeness rules).
 * Deterministic and pure — every forced termination sets a visible notice.
 */
export function decideNextAfterUpdate(options: {
  intentBefore: IntentState | null;
  intentAfter: IntentState;
  understandingBefore?: UnderstandingState | null;
  understandingAfter?: UnderstandingState | null;
  gaps: GapAssessment;
  answeredCount: number;
  cap: QuestionCap;
  noDeltaStreak: number;
}): UpdateOutcome {
  const understandingBefore = options.understandingBefore ?? null;
  const understandingAfter = options.understandingAfter ?? null;
  const delta =
    intentHasDelta(options.intentBefore, options.intentAfter) ||
    understandingHasDelta(understandingBefore, understandingAfter);
  const noDeltaStreak = delta ? 0 : options.noDeltaStreak + 1;
  // AUQ-3.4: "material decision" means a BLOCKING candidate. A frontier of
  // only defaultable/deferable candidates must not keep the stall breaker
  // claiming material decisions — soft stop would compile anyway, and it
  // should do so without the breaker's stall notice.
  const claimsMaterialDecision =
    options.understandingAfter !== undefined && options.understandingAfter !== null
      ? blockingFrontierCandidates(options.understandingAfter).length > 0
      : (options.gaps.remainingCriticalDimensions?.length ?? 0) > 0;

  if (noDeltaStreak >= STALL_BREAKER_ROUNDS && claimsMaterialDecision) {
    return { decision: "compile", noDeltaStreak, notice: STALL_NOTICE };
  }
  if (options.cap === "unlimited") {
    if (options.answeredCount >= UNLIMITED_THERMAL_CEILING) {
      return { decision: "compile", noDeltaStreak, notice: STALL_NOTICE };
    }
  } else if (options.answeredCount >= options.cap) {
    return { decision: "compile", noDeltaStreak, notice: null };
  }
  return {
    decision: decideNextAfterUnderstanding(
      options.understandingAfter ?? null,
      options.gaps,
      options.answeredCount,
      options.cap,
    ),
    noDeltaStreak,
    notice: null,
  };
}

function enterAsync(state: SessionState, phase: Phase): SessionState {
  return { ...state, phase, attempt: state.attempt + 1, error: null };
}

/**
 * STATE-MACHINE SELF-HEALING (perceived non-interruption): a restored session
 * whose persisted phase is transient was interrupted mid-LLM by a page
 * refresh. Bumping `attempt` changes the hook's `${phase}:${attempt}` run
 * key, which makes the effect layer automatically re-dispatch the interrupted
 * call — no background worker, the retry simply runs in the live window once
 * the user opens the session. Stable phases are restored verbatim; `rehydrate`
 * itself stays a pure verbatim mount so restoring `waitingForUser` never
 * re-runs anything.
 *
 * v0.8.2 no-mystery-restarts: the re-dispatch is a REAL restart of the
 * interrupted step (prior reasoning is gone), so it carries a visible notice
 * instead of looking like uninterrupted continuation.
 */
export const RESTORE_RESUME_NOTICE =
  "Session restored — the interrupted step is running again from the start.";

export function prepareRestore(state: SessionState): SessionState {
  return ASYNC_PHASES.has(state.phase)
    ? { ...state, attempt: state.attempt + 1, notice: RESTORE_RESUME_NOTICE }
    : state;
}

function makeError(
  action: Extract<SessionAction, { type: "llmFailed" }>,
): LlmErrorInfo {
  return {
    operation: action.operation,
    phaseToRetry: action.phaseToRetry,
    code: action.code,
    message: action.message,
    retryable: action.retryable,
  };
}

function newCommitId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {
    // Fall through to the manual id below.
  }
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * AUQ-1 QUESTION → DECISION BINDING (runtime guarantee, not a prompt wish).
 * A generated question is shown to the user only when it passes every rule:
 *
 * 1. Structure — 2–5 options with UNIQUE ids (duplicate ids would make
 *    `selectedOptionId` ambiguous).
 * 2. Binding — while the frontier holds at least one BLOCKING candidate, the
 *    question MUST name exactly one of those blocking candidates in
 *    `addressesDecision` (AUQ-3.4 soft stop: a defaultable/deferable candidate
 *    is never a legitimate ask — it compiles with a labeled fate instead). A
 *    missing, nonexistent, or non-blocking target never reaches the UI: the
 *    caller turns the problem into the same retryable invalid-question error
 *    as a broken shape. When the frontier holds only non-blocking candidates
 *    the engine never asks at all (decideNextAfterUnderstanding); the legacy
 *    bind-to-any-candidate rule covers only that unreachable-in-production
 *    path for robustness.
 * 3. Reshuffle identity — when regenerating alternatives for a question that
 *    had a binding, the replacement MUST target the SAME decision. Wording,
 *    options, recommendations and descriptions may all change; the target
 *    may not. (An unbound legacy question only frees rule 3 — rule 2 still
 *    requires the replacement itself to bind.)
 */
export function questionBindingProblem(
  question: ClarificationQuestion | null,
  context: {
    understanding: UnderstandingState | null;
    /** The question being replaced, when this entry regenerates alternatives. */
    reshufflingFrom: ClarificationQuestion | null;
  },
): string | null {
  if (!question) return "no question was returned";
  if (question.options.length < 2 || question.options.length > 5) {
    return `expected 2-5 options, got ${question.options.length}`;
  }
  if (new Set(question.options.map((option) => option.id)).size !== question.options.length) {
    return "duplicate option ids";
  }
  const frontier = context.understanding?.decisionFrontier ?? [];
  const blocking = frontier.filter(isBlockingCandidate);
  const askable = blocking.length > 0 ? blocking : frontier;
  if (askable.length > 0) {
    if (!question.addressesDecision) return "no addressesDecision binding";
    if (!askable.some((candidate) => candidate.id === question.addressesDecision)) {
      if (!frontier.some((candidate) => candidate.id === question.addressesDecision)) {
        return `addressesDecision "${question.addressesDecision}" is not in the current decision frontier`;
      }
      return `addressesDecision "${question.addressesDecision}" is a non-blocking (defaultable/deferable) decision — only must-ask decisions may be asked`;
    }
  }
  const previousTarget = context.reshufflingFrom?.addressesDecision;
  if (previousTarget != null && question.addressesDecision !== previousTarget) {
    return `reshuffle changed the decision target from "${previousTarget}" to "${question.addressesDecision}"`;
  }
  return null;
}

/**
 * AUQ-1.1 OPTION INTEGRITY: an answer may only enter updatingIntent when its
 * identity is fully verifiable against the question being answered. An option
 * answer MUST carry a selectedOptionId that exists on the current question and
 * matches exactly one option; a custom answer never carries one. There is no
 * stripping, remapping, or silent conversion — an unverifiable answer is a
 * rejected answer (the caller turns the problem into the retryable
 * invalid_answer error, leaving the question intact for the user to answer).
 */
export function answerIntegrityProblem(
  answer: UserAnswer,
  question: ClarificationQuestion,
): string | null {
  if (answer.kind === "custom") {
    return answer.selectedOptionId !== undefined
      ? "custom answers never carry a selectedOptionId"
      : null;
  }
  if (answer.selectedOptionId === undefined) {
    return "option answers require the selectedOptionId of a question option";
  }
  const matches = question.options.filter((option) => option.id === answer.selectedOptionId);
  if (matches.length === 0) {
    return `selectedOptionId "${answer.selectedOptionId}" is not one of the current question's options`;
  }
  if (matches.length > 1) {
    return `selectedOptionId "${answer.selectedOptionId}" matches ${matches.length} options`;
  }
  return null;
}

/**
 * AUQ-3 NO RE-ASK GUARD — already answered means never asked again.
 *
 * Decision identity is machine-verifiable (AUQ-1 bindings): every answered
 * question produced a commit record carrying the frontier candidate id it
 * resolved. When a freshly analyzed or recomputed frontier lands, the engine
 * strips any candidate whose id is a committed decision — plus the decision
 * the just-answered question resolved — so a model that re-emits an answered
 * decision can never resurrect it into a new question. This is identity
 * matching, never question-text similarity.
 *
 * Back/revision stays legitimate: truncation removes the commit record from
 * the active history, so the next landing frontier no longer matches the
 * restored candidate and the decision can be asked again. If later evidence
 * genuinely reopens an answered decision without a Back, the model must
 * express it as a NEW candidate id (prompt contract) — committed ids are
 * permanently inert.
 */
export function collectCommittedDecisionIds(
  history: ReadonlyArray<AnswerRecord>,
  alsoResolved: string | null | undefined,
): Set<string> {
  const ids = new Set(committedDecisions(history).map((commit) => commit.decisionId));
  if (alsoResolved) ids.add(alsoResolved);
  return ids;
}

/** Returns the same understanding when nothing is stripped (no re-allocation). */
export function stripCommittedFrontierCandidates(
  understanding: UnderstandingState | null | undefined,
  committedDecisionIds: ReadonlySet<string>,
): UnderstandingState | null | undefined {
  if (!understanding) return understanding;
  const filtered = understanding.decisionFrontier.filter(
    (candidate) => !committedDecisionIds.has(candidate.id),
  );
  return filtered.length === understanding.decisionFrontier.length
    ? understanding
    : { ...understanding, decisionFrontier: filtered };
}

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case "rehydrate":
      return action.state;

    case "start": {
      const next = emptySession();
      next.originalIdea = action.idea.trim();
      // v0.5: initial source refs (attachments visible in the thread right
      // away); the analyze result replaces them with refined refs+notes. A
      // vision-incapable provider leaves a visible notice but never blocks.
      next.sources = action.sources ?? [];
      next.notice = action.notice ?? null;
      return enterAsync(next, "analyzing");
    }

    case "analysisOk": {
      if (state.phase !== "analyzing") return state;
      // AUQ-3: the engine's accepted frontier never contains an
      // already-committed decision — a re-emitted candidate is stripped here,
      // before the ask/compile decision and before persistence.
      const understanding =
        stripCommittedFrontierCandidates(
          action.understanding ?? state.understanding,
          collectCommittedDecisionIds(state.history, null),
        ) ?? null;
      const withIntent: SessionState = {
        ...state,
        intent: action.intent,
        understanding,
        gapAssessment: action.gaps,
        // Refined refs (fetch status + per-source notes) replace the initial ones.
        sources: action.sources ?? state.sources,
        notice: action.notice ?? state.notice,
        // v0.8: record the latest semantic research decision (informational
        // once past the first pass; its queries also arm the research pass).
        researchNeed: action.researchNeed ?? null,
      };
      // v0.8 RESEARCH GATE — fires exactly once per session, at the first
      // analysisOk: the model must semantically ask, Web Search must be
      // enabled (resolved from the live config at decision time), at least
      // one usable query must exist, and no research may have run yet. This
      // last condition is the LOOP GUARD: a second-pass analysis that still
      // returns researchNeed.needed=true, any retry, and any reloaded
      // session fall straight through to the normal decision (no
      // search → analyze → search → analyze loops, ever).
      const researchable =
        action.researchNeed?.needed === true &&
        action.researchNeed.queries.length > 0 &&
        action.webSearchEnabled === true &&
        state.researchStatus === "none";
      if (researchable) return enterAsync(withIntent, "researching");
      const cap = action.cap ?? DEFAULT_QUESTION_CAP;
      return decideNextAfterUnderstanding(
        withIntent.understanding,
        action.gaps,
        state.history.length,
        cap,
      ) === "ask"
        ? enterAsync(withIntent, "questionGenerating")
        : enterAsync(withIntent, "compiling");
    }

    case "researchOk": {
      if (state.phase !== "researching") return state;
      const next: SessionState = {
        ...state,
        researchStatus: action.status,
        researchEvidence: action.evidence,
        notice: action.notice ?? state.notice,
      };
      // A successful pass with usable evidence re-enters `analyzing` for the
      // SECOND, authoritative analysis (fresh attempt → the effect layer
      // dispatches it with the evidence attached). A failed pass is
      // NON-FATAL (§10): clarification continues from the first-pass
      // understanding with a small notice — never the fatal error state.
      if (action.status === "ok" && action.evidence.length > 0) {
        return enterAsync(next, "analyzing");
      }
      const cap = action.cap ?? DEFAULT_QUESTION_CAP;
      return decideNextAfterUnderstanding(
        next.understanding,
        next.gapAssessment,
        next.history.length,
        cap,
      ) === "ask"
        ? enterAsync(next, "questionGenerating")
        : enterAsync(next, "compiling");
    }

    case "questionOk": {
      if (state.phase !== "questionGenerating") return state;
      // AUQ-1: an unbound, drift-targeting, or structurally broken question is
      // never rendered — it becomes the same retryable invalid-question error,
      // so the model regenerates instead of the user answering garbage.
      const problem = questionBindingProblem(action.question, {
        understanding: state.understanding,
        reshufflingFrom: state.currentQuestion,
      });
      if (problem) {
        return {
          ...state,
          phase: "error",
          error: {
            operation: "generateQuestion",
            phaseToRetry: "questionGenerating",
            code: "invalid_question",
            message: `The model returned an invalid clarification question (${problem}).`,
            retryable: true,
          },
        };
      }
      return { ...state, currentQuestion: action.question, phase: "waitingForUser", error: null };
    }

    case "answer": {
      if (state.phase !== "waitingForUser" || !state.currentQuestion) return state;
      // AUQ-1: the answer becomes PENDING information only — the commit is
      // written by updateOk, so an LLM failure here can never leave the
      // session believing the decision took effect.
      // AUQ-1.1: an answer whose identity cannot be verified against the
      // current question never enters updatingIntent — same philosophy as a
      // broken question: retryable error, nothing mutated, the question stays
      // up for the user to answer again.
      const problem = answerIntegrityProblem(action.answer, state.currentQuestion);
      if (problem) {
        return {
          ...state,
          phase: "error",
          error: {
            operation: "none",
            phaseToRetry: "waitingForUser",
            code: "invalid_answer",
            message: `The answer does not match the current question (${problem}).`,
            retryable: true,
          },
        };
      }
      return enterAsync({ ...state, pendingAnswer: action.answer }, "updatingIntent");
    }

    case "updateOk": {
      if (
        state.phase !== "updatingIntent" ||
        !state.currentQuestion ||
        !state.pendingAnswer ||
        !state.intent ||
        !state.gapAssessment
      ) {
        return state;
      }
      // AUQ-1 FIRST-CLASS DECISION COMMIT — written HERE, by the engine, only
      // because updateIntent succeeded. The LLM cannot supply or alter any of
      // these fields (its result carries only intent/understanding/gaps):
      // commitId identities this commit (a Back + replacement answer yields a
      // NEW commitId for the same question), decisionId is the validated
      // question binding, and decisionText snapshots the frontier candidate at
      // commit time (omitted when no longer findable — never invented).
      const decisionId = state.currentQuestion.addressesDecision;
      const decisionText = decisionId
        ? state.understanding?.decisionFrontier.find(
            (candidate) => candidate.id === decisionId,
          )?.decision
        : undefined;
      const record: AnswerRecord = {
        questionId: state.currentQuestion.id,
        questionText: state.currentQuestion.question,
        answer: state.pendingAnswer,
        answeredAt: new Date().toISOString(),
        commitId: newCommitId(),
        ...(decisionId
          ? { decisionId, ...(decisionText ? { decisionText } : {}) }
          : {}),
      };
      // v0.7.3 REVERSIBLE CLARIFICATION: before this answer's effects land,
      // snapshot the pre-answer semantic state as this turn's checkpoint. One
      // checkpoint per answered question, in lockstep with history; popping
      // the last one (`back`) restores this exact state — the revision then
      // re-runs the normal updateIntent path from here, so no fabricated
      // replay or special-casing in Intent Core.
      const checkpoint: ClarificationCheckpoint = {
        intent: state.intent,
        understanding: state.understanding,
        gapAssessment: state.gapAssessment,
        question: state.currentQuestion,
        history: [...state.history],
        noDeltaStreak: state.noDeltaStreak,
        notice: state.notice,
        reshuffleCount: state.reshuffleCount,
      };
      const nextUnderstanding =
        stripCommittedFrontierCandidates(
          action.understanding ?? state.understanding,
          collectCommittedDecisionIds(state.history, state.currentQuestion.addressesDecision),
        ) ?? null;
      // Stall breaker + cap resolution at decision time (C1/C3): the hook
      // passes the currently configured cap with every dispatched result, so
      // restored sessions pick up the user's latest setting immediately. The
      // engine's accepted (stripped) understanding feeds the delta/stall logic
      // and the stored state alike — a model re-emitting an answered decision
      // counts as frontier progress (it shrank), never as a re-ask.
      const outcome = decideNextAfterUpdate({
        intentBefore: state.intent,
        intentAfter: action.intent,
        understandingBefore: state.understanding,
        understandingAfter: nextUnderstanding,
        gaps: action.gaps,
        answeredCount: state.history.length + 1,
        cap: action.cap ?? DEFAULT_QUESTION_CAP,
        noDeltaStreak: state.noDeltaStreak,
      });
      const next: SessionState = {
        ...state,
        intent: action.intent,
        understanding: nextUnderstanding,
        gapAssessment: action.gaps,
        history: [...state.history, record],
        checkpoints: [...state.checkpoints, checkpoint],
        // The revision (if any) is now applied — the preselection is spent.
        revisingAnswer: null,
        currentQuestion: null,
        pendingAnswer: null,
        noDeltaStreak: outcome.noDeltaStreak,
        notice: outcome.notice ?? state.notice,
      };
      return outcome.decision === "ask"
        ? enterAsync(next, "questionGenerating")
        : enterAsync(next, "compiling");
    }

    case "back": {
      // Purely local reversal (v0.7.3): restore the snapshot of the turn
      // being revised and discard every downstream turn. Staying in
      // waitingForUser (same attempt) is the whole point — NO LLM call may
      // run until the user submits the replacement answer.
      if (state.phase !== "waitingForUser") return state;
      const previous = state.checkpoints[state.checkpoints.length - 1];
      if (!previous) return state;
      // The answer being revised is the one truncation removes (the last
      // record), surfaced for preselection only when it belongs to the
      // restored question.
      const removedRecord = state.history[state.history.length - 1];
      const revisingAnswer =
        removedRecord && removedRecord.questionId === previous.question.id
          ? removedRecord.answer
          : null;
      return {
        ...state,
        intent: previous.intent,
        understanding: previous.understanding,
        gapAssessment: previous.gapAssessment,
        history: previous.history,
        currentQuestion: previous.question,
        pendingAnswer: null,
        noDeltaStreak: previous.noDeltaStreak,
        notice: previous.notice,
        reshuffleCount: previous.reshuffleCount,
        revisingAnswer,
        checkpoints: state.checkpoints.slice(0, -1),
        error: null,
      };
    }

    case "reshuffle": {
      if (state.phase !== "waitingForUser") return state;
      // Reshuffle only changes the proposed interaction; the accumulated
      // intent and history stay exactly as they are.
      return enterAsync({ ...state, reshuffleCount: state.reshuffleCount + 1 }, "questionGenerating");
    }

    case "finish": {
      if (state.phase !== "waitingForUser") return state;
      return enterAsync(state, "compiling");
    }

    case "compileOk": {
      if (state.phase !== "compiling") return state;
      return {
        ...state,
        artifact: action.artifact,
        artifactMarkdown: action.markdown,
        currentQuestion: null,
        pendingAnswer: null,
        phase: "done",
      };
    }

    case "artifactEdited": {
      if (state.phase !== "done") return state;
      return { ...state, artifactMarkdown: action.markdown };
    }

    case "recompile": {
      // §22 Recompile: one minimal engine action — from done, re-enter
      // compiling with the EXISTING intent (no mutation). The effect layer
      // re-runs the compile (attempt bump → fresh run key) and compileOk
      // replaces the artifact wholesale, so user edits are superseded.
      if (state.phase !== "done" || !state.intent) return state;
      return enterAsync(state, "compiling");
    }

    case "llmFailed": {
      // Preserve everything the user has accumulated; only the phase changes.
      return { ...state, phase: "error", error: makeError(action) };
    }

    case "retry": {
      if (state.phase !== "error" || !state.error) return state;
      const target = state.error.phaseToRetry;
      if (target && ASYNC_PHASES.has(target)) {
        return enterAsync({ ...state, error: null }, target);
      }
      return { ...state, error: null, phase: "waitingForUser" };
    }

    case "reset":
      return emptySession();

    default:
      return state;
  }
}
