import { z } from "zod";
import { ARTIFACT_SCHEMA_VERSION, INTENT_SCHEMA_VERSION, MAX_SEARCH_QUERIES } from "./constants";

/*
 * Two schema layers:
 *
 * - wire* schemas describe what the LLM is asked to return. They are plain
 *   (no transforms/refinements) so they convert cleanly to JSON Schema for
 *   structured-output generation, and tolerate omitted/null fields.
 * - app schemas describe validated application state. Derived TS types live
 *   here too, so the rest of the codebase has a single source of truth.
 *
 * normalize* functions turn validated wire objects into app objects,
 * filling defaults. Unknown information stays null/[] — never invented.
 */

// ---------------------------------------------------------------------------
// Intent state
// ---------------------------------------------------------------------------

export const intentSchema = z.object({
  schemaVersion: z.string(),
  goal: z.string().nullable(),
  context: z.string().nullable(),
  requirements: z.array(z.string()),
  constraints: z.array(z.string()),
  preferences: z.array(z.string()),
  environment: z.string().nullable(),
  integrations: z.array(z.string()),
  acceptanceCriteria: z.array(z.string()),
  decisions: z.array(z.string()),
  unresolvedQuestions: z.array(z.string()),
});

export type IntentState = z.infer<typeof intentSchema>;

export const wireIntentSchema = z.object({
  schemaVersion: z.string().nullish(),
  goal: z.string().nullish(),
  context: z.string().nullish(),
  requirements: z.array(z.string()).nullish(),
  constraints: z.array(z.string()).nullish(),
  preferences: z.array(z.string()).nullish(),
  environment: z.string().nullish(),
  integrations: z.array(z.string()).nullish(),
  acceptanceCriteria: z.array(z.string()).nullish(),
  decisions: z.array(z.string()).nullish(),
  unresolvedQuestions: z.array(z.string()).nullish(),
});

export function emptyIntent(): IntentState {
  return {
    schemaVersion: INTENT_SCHEMA_VERSION,
    goal: null,
    context: null,
    requirements: [],
    constraints: [],
    preferences: [],
    environment: null,
    integrations: [],
    acceptanceCriteria: [],
    decisions: [],
    unresolvedQuestions: [],
  };
}

export function normalizeIntent(raw: z.infer<typeof wireIntentSchema>): IntentState {
  return {
    schemaVersion: raw.schemaVersion ?? INTENT_SCHEMA_VERSION,
    goal: raw.goal ?? null,
    context: raw.context ?? null,
    requirements: raw.requirements ?? [],
    constraints: raw.constraints ?? [],
    preferences: raw.preferences ?? [],
    environment: raw.environment ?? null,
    integrations: raw.integrations ?? [],
    acceptanceCriteria: raw.acceptanceCriteria ?? [],
    decisions: raw.decisions ?? [],
    unresolvedQuestions: raw.unresolvedQuestions ?? [],
  };
}

// ---------------------------------------------------------------------------
// Working understanding (provisional, revisable, and non-normative)
// ---------------------------------------------------------------------------

/**
 * AUQ-3.4 Soft Stop Policy — the minimal machine-readable stop class of a
 * frontier candidate. The engine keeps asking only while at least one
 * "must-ask" candidate is open and compiles once the frontier holds only
 * decisions that can be safely defaulted or deferred:
 *
 * - "must-ask"    — the decision has to be answered before Prompter can safely
 *                   compile (objective/fundamental-scope fork, major target-user
 *                   or outcome fork, critical behavior, major success-criteria
 *                   trade-off, trust/privacy/data-residency/irreversible
 *                   behavior, a preference with no safe default, or conflict
 *                   resolution between confirmed intent and known facts).
 * - "defaultable" — an obvious low-risk default exists; Prompter records it as
 *                   a LABELED Expert Default (never as a user decision).
 * - "deferable"   — the downstream coding agent can reasonably decide it, or it
 *                   can remain an explicit open item.
 */
export const frontierStopClassSchema = z.enum(["must-ask", "defaultable", "deferable"]);

export type FrontierStopClass = z.infer<typeof frontierStopClassSchema>;

export const decisionCandidateSchema = z.object({
  id: z.string(),
  decision: z.string(),
  whyItMatters: z.string(),
  /**
   * AUQ-3 no-orphan-decisions contract: the reason this decision cannot be
   * reasonably INFERRED from context, RETRIEVED via search/tool, or DEFERRED
   * to the downstream agent — i.e. why the user personally must decide it.
   * Optional (additive): a model that never emits it keeps working exactly as
   * before; the prompts require it for every candidate.
   */
  userMustDecideBecause: z.string().optional(),
  /**
   * AUQ-3.4 soft-stop class. Optional (additive): a model that never emits it
   * keeps working exactly as before — absence is read as "must-ask" (the
   * pre-3.4 behavior where every frontier candidate blocks Compile), so a
   * legacy or silent model can only ever under-stop, never over-stop.
   */
  stopClass: frontierStopClassSchema.optional(),
  /**
   * AUQ-3.4 conflict class: present when this candidate exists because a
   * confirmed user decision/constraint conflicts with a known fact or external
   * constraint (e.g. the user chose "GitHub REST API"; facts say Projects v2
   * board management is GraphQL-only). The value states the confirmed side and
   * the contradicting fact in one line. Engine-enforced: a conflict candidate
   * is ALWAYS blocking regardless of stopClass — soft stop is never allowed
   * while one is unresolved.
   */
  conflictWithConfirmed: z.string().optional(),
  competingDirections: z.array(z.string()).min(2).max(5),
});

export type DecisionCandidate = z.infer<typeof decisionCandidateSchema>;

export const understandingStateSchema = z.object({
  workingTheory: z.string(),
  decisionFrontier: z.array(decisionCandidateSchema).max(5),
});

export type UnderstandingState = z.infer<typeof understandingStateSchema>;

/** Plain wire schemas remain JSON-Schema-compatible for structured output. */
export const wireDecisionCandidateSchema = z.object({
  id: z.string().min(1),
  decision: z.string().min(1),
  whyItMatters: z.string().min(1),
  userMustDecideBecause: z.string().min(1).nullish(),
  /**
   * Lenient on the wire (plain string, not the enum): a provider that does
   * not enforce the JSON schema may emit "MUST_ASK"/casing variants, and one
   * bad candidate must not fail the whole analysis. Normalized below —
   * unrecognized values fall back to undefined = must-ask = blocking, so
   * garbage can only ever under-stop, never over-stop.
   */
  stopClass: z.string().nullish(),
  conflictWithConfirmed: z.string().nullish(),
  competingDirections: z.array(z.string().min(1)).min(2).max(5),
});

export const wireUnderstandingStateSchema = z.object({
  workingTheory: z.string().min(1),
  decisionFrontier: z.array(wireDecisionCandidateSchema).max(5),
});

/**
 * Wire → stopClass, tolerantly. Accepts the canonical hyphenated forms plus
 * the natural variants a model might emit ("MUST_ASK", "must ask",
 * "default", "defer"). Anything unrecognized maps to undefined, which the
 * engine reads as must-ask (pre-3.4 blocking behavior) — the fail-safe
 * direction for an additive contract.
 */
function normalizeStopClass(raw: string | null | undefined): FrontierStopClass | undefined {
  const value = raw?.trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (value === "must-ask" || value === "mustask") return "must-ask";
  if (value === "defaultable" || value === "default") return "defaultable";
  if (value === "deferable" || value === "defer") return "deferable";
  return undefined;
}

export function normalizeDecisionCandidate(
  raw: z.infer<typeof wireDecisionCandidateSchema>,
): DecisionCandidate {
  return {
    id: raw.id.trim(),
    decision: raw.decision.trim(),
    whyItMatters: raw.whyItMatters.trim(),
    userMustDecideBecause: raw.userMustDecideBecause?.trim()
      ? raw.userMustDecideBecause.trim()
      : undefined,
    stopClass: normalizeStopClass(raw.stopClass),
    conflictWithConfirmed: raw.conflictWithConfirmed?.trim()
      ? raw.conflictWithConfirmed.trim()
      : undefined,
    competingDirections: raw.competingDirections.map((direction) => direction.trim()),
  };
}

export function normalizeUnderstandingState(
  raw: z.infer<typeof wireUnderstandingStateSchema>,
): UnderstandingState {
  return {
    workingTheory: raw.workingTheory.trim(),
    decisionFrontier: raw.decisionFrontier.map(normalizeDecisionCandidate),
  };
}

// ---------------------------------------------------------------------------
// Gap assessment (result of analyzing / updating)
// ---------------------------------------------------------------------------

/**
 * remainingCriticalDimensions/completeness are OPTIONAL on purpose: a model
 * that does not emit them must not be misread as "no critical dimensions
 * remain" (which would compile too early). Absence = fall back to the old
 * remainingGaps-only behavior; an explicit [] means only non-critical gaps
 * are left.
 */
export const gapAssessmentSchema = z.object({
  sufficientlyClear: z.boolean(),
  remainingGaps: z.array(z.string()),
  remainingCriticalDimensions: z.array(z.string()).optional(),
  completeness: z.number().min(0).max(1).optional(),
  rationale: z.string().optional(),
});

export type GapAssessment = z.infer<typeof gapAssessmentSchema>;

export const wireGapAssessmentSchema = z.object({
  sufficientlyClear: z.boolean(),
  remainingGaps: z.array(z.string()).nullish(),
  remainingCriticalDimensions: z.array(z.string()).nullish(),
  completeness: z.number().nullish(),
  rationale: z.string().nullish(),
});

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function normalizeGapAssessment(
  raw: z.infer<typeof wireGapAssessmentSchema>,
): GapAssessment {
  return {
    sufficientlyClear: raw.sufficientlyClear,
    remainingGaps: raw.remainingGaps ?? [],
    remainingCriticalDimensions:
      raw.remainingCriticalDimensions?.filter((d) => d.trim().length > 0) ?? undefined,
    completeness: typeof raw.completeness === "number" ? clamp01(raw.completeness) : undefined,
    rationale: raw.rationale ?? undefined,
  };
}

// ---------------------------------------------------------------------------
// Clarification question
// ---------------------------------------------------------------------------

export const clarificationOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string().optional(),
});

export type ClarificationOption = z.infer<typeof clarificationOptionSchema>;

export const clarificationQuestionSchema = z
  .object({
    id: z.string(),
    question: z.string(),
    options: z.array(clarificationOptionSchema),
    recommendedOptionId: z.string().optional(),
    addressesGap: z.string().optional(),
    addressesDecision: z.string().optional(),
  })
  .refine(
    (q) => q.recommendedOptionId == null || q.options.some((o) => o.id === q.recommendedOptionId),
    { message: "recommendedOptionId must reference one of the options" },
  );

export type ClarificationQuestion = z.infer<typeof clarificationQuestionSchema>;

export const wireClarificationOptionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string().nullish(),
});

export const wireClarificationQuestionSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  // 2–5 meaningful options; fewer means the choice interaction is not useful.
  options: z.array(wireClarificationOptionSchema).min(2).max(5),
  recommendedOptionId: z.string().nullish(),
  addressesGap: z.string().nullish(),
  addressesDecision: z.string().nullish(),
});

export function normalizeClarificationQuestion(
  raw: z.infer<typeof wireClarificationQuestionSchema>,
): ClarificationQuestion {
  return {
    id: raw.id,
    question: raw.question,
    options: raw.options.map((o) => ({
      id: o.id,
      label: o.label,
      description: o.description?.trim() ? o.description : undefined,
    })),
    // Drop an invalid recommendation instead of failing the whole question.
    recommendedOptionId:
      raw.recommendedOptionId && raw.options.some((o) => o.id === raw.recommendedOptionId)
        ? raw.recommendedOptionId
        : undefined,
    addressesGap: raw.addressesGap?.trim() ? raw.addressesGap : undefined,
    addressesDecision: raw.addressesDecision?.trim() ? raw.addressesDecision : undefined,
  };
}

// ---------------------------------------------------------------------------
// Agent-ready artifact
// ---------------------------------------------------------------------------

/**
 * An Expert Default is a Prompter-proposed answer for a core dimension the
 * user never confirmed (D3): a concrete default plus a one-line rationale.
 * Provenance is exactly two-valued across the artifact (G2): user-confirmed
 * sections (requirements/constraints/decisions) vs. expertDefaults.
 */
export const expertDefaultSchema = z.object({
  dimension: z.string().optional(),
  statement: z.string().min(1),
  rationale: z.string().min(1),
});

export type ExpertDefault = z.infer<typeof expertDefaultSchema>;

export const wireExpertDefaultSchema = z.object({
  dimension: z.string().nullish(),
  statement: z.string().min(1),
  rationale: z.string().min(1),
});

export function normalizeExpertDefault(
  raw: z.infer<typeof wireExpertDefaultSchema>,
): ExpertDefault {
  return {
    dimension: raw.dimension?.trim() ? raw.dimension.trim() : undefined,
    statement: raw.statement.trim(),
    rationale: raw.rationale.trim(),
  };
}

export const agentReadyArtifactSchema = z.object({
  schemaVersion: z.string(),
  objective: z.string(),
  context: z.string(),
  requirements: z.array(z.string()),
  constraints: z.array(z.string()),
  acceptanceCriteria: z.array(z.string()),
  deliverables: z.array(z.string()),
  decisions: z.array(z.string()),
  prompterInterpretation: z.string().default(""),
  executionStrategy: z.array(z.string()).default([]),
  expertDefaults: z.array(expertDefaultSchema),
  unresolvedItems: z.array(z.string()),
});

export type AgentReadyArtifact = z.infer<typeof agentReadyArtifactSchema>;

export const wireAgentReadyArtifactSchema = z.object({
  schemaVersion: z.string().nullish(),
  objective: z.string().min(1),
  context: z.string().nullish(),
  requirements: z.array(z.string()).nullish(),
  constraints: z.array(z.string()).nullish(),
  acceptanceCriteria: z.array(z.string()).nullish(),
  deliverables: z.array(z.string()).nullish(),
  decisions: z.array(z.string()).nullish(),
  prompterInterpretation: z.string().min(1),
  executionStrategy: z.array(z.string().min(1)).min(2).max(8),
  expertDefaults: z.array(wireExpertDefaultSchema).nullish(),
  unresolvedItems: z.array(z.string()).nullish(),
});

export function normalizeAgentReadyArtifact(
  raw: z.infer<typeof wireAgentReadyArtifactSchema>,
): AgentReadyArtifact {
  return {
    schemaVersion: raw.schemaVersion ?? ARTIFACT_SCHEMA_VERSION,
    objective: raw.objective.trim(),
    context: raw.context ?? "",
    requirements: raw.requirements ?? [],
    constraints: raw.constraints ?? [],
    acceptanceCriteria: raw.acceptanceCriteria ?? [],
    deliverables: raw.deliverables ?? [],
    decisions: raw.decisions ?? [],
    prompterInterpretation: raw.prompterInterpretation.trim(),
    executionStrategy: raw.executionStrategy.map((step) => step.trim()),
    expertDefaults: (raw.expertDefaults ?? [])
      .map(normalizeExpertDefault)
      .filter((d) => d.statement.length > 0),
    unresolvedItems: raw.unresolvedItems ?? [],
  };
}

// ---------------------------------------------------------------------------
// Sources — informational "cited background" provenance class (v0.5, F3)
// ---------------------------------------------------------------------------

/**
 * A user-supplied input source (attached image or pasted link). The two
 * NORMATIVE provenance classes (user-confirmed / Prompter-recommended) are
 * unchanged; sources are cited background only: rendered in a "Sources
 * (cited background)" section, citable in Expert-Default rationales, never
 * presented as user-established requirements.
 */
export const sourceRefSchema = z.object({
  id: z.string(),
  kind: z.enum(["image", "url"]),
  label: z.string(),
  status: z.enum(["ok", "failed"]),
  reason: z.string().optional(),
  note: z.string().optional(),
});

export type SourceRef = z.infer<typeof sourceRefSchema>;

// ---------------------------------------------------------------------------
// Web research (v0.8) — Prompter-owned search evidence + the model's semantic
// research decision. Additive: every field is optional on the wire so models
// that never emit it behave exactly as before (researchNeed → null).
// ---------------------------------------------------------------------------

/**
 * One normalized web-search result (Prompter search layer). Provenance
 * origin is "web-search": it may inform interpretation, but it is NEVER
 * user-supplied material and must never be promoted into IntentState.
 */
export const searchEvidenceSchema = z.object({
  title: z.string().nullable(),
  url: z.string(),
  snippet: z.string(),
  provider: z.enum(["exa", "parallel"]),
  query: z.string(),
});

export type SearchEvidence = z.infer<typeof searchEvidenceSchema>;

/** The LLM's semantic research decision from Intent Analysis (spec §4). */
export const researchNeedSchema = z.object({
  needed: z.boolean(),
  reason: z.string().nullable(),
  queries: z.array(z.string()),
  freshness: z.enum(["current", "recent", "stable"]).nullable(),
});

export type ResearchNeed = z.infer<typeof researchNeedSchema>;

export const wireResearchNeedSchema = z.object({
  needed: z.boolean().nullish(),
  reason: z.string().nullish(),
  queries: z.array(z.string()).nullish(),
  freshness: z.enum(["current", "recent", "stable"]).nullish(),
});

export function normalizeResearchNeed(raw: z.infer<typeof wireResearchNeedSchema>): ResearchNeed {
  return {
    needed: raw.needed === true,
    reason: raw.reason?.trim() ? raw.reason.trim() : null,
    // Alpha cap: at most TWO focused queries; empties dropped, never invented.
    queries: (raw.queries ?? [])
      .map((query) => query.trim())
      .filter((query) => query.length > 0)
      .slice(0, MAX_SEARCH_QUERIES),
    freshness: raw.freshness ?? null,
  };
}

// ---------------------------------------------------------------------------
// Operation result envelopes (what /api/llm returns per operation)
// ---------------------------------------------------------------------------

/**
 * UX-4 transient fork-routing ledger entry (wire-level only). One entry per
 * unresolved fork the analysis/update model identified, recording which
 * Ask-Policy route it took and why. The engine validates registration
 * completeness against decisionFrontier (see fork-registration.ts) inside
 * the existing targeted-repair ladders, then DISCARDS the ledger:
 * normalizeAnalysisResult never copies it into app state, it is never
 * persisted, and the compiler/UI never consume it. decisionFrontier remains
 * the ONE canonical source of truth for unresolved decisions — the ledger
 * is a validation aid, never a second frontier.
 */
export const wireForkAssessmentEntrySchema = z.object({
  fork: z.string().min(1),
  /** Lenient on the wire like stopClass: casing/underscore variants tolerated. */
  route: z.string().nullish(),
  decisionId: z.string().nullish(),
  because: z.string().nullish(),
});

export const wireAnalysisResultSchema = z.object({
  intent: wireIntentSchema,
  // Fresh analysis/update output must always include a current interpretation.
  // Persistence remains nullable separately so pre-vNext sessions still load.
  understanding: wireUnderstandingStateSchema,
  gaps: wireGapAssessmentSchema,
  // v0.5: the model's extracted summary per source id. Optional — a model
  // that omits it just loses the per-source notes (fallbacks apply).
  sourceNotes: z.array(z.object({ id: z.string(), note: z.string() })).nullish(),
  // v0.8: the model's semantic research decision. Optional and absent in old
  // outputs — normalization maps it to null, which disables research.
  researchNeed: wireResearchNeedSchema.nullish(),
  // UX-4: the transient fork-routing ledger. Optional on the wire (legacy
  // outputs and execution-ready inputs stay valid); declared here ONLY so
  // the field survives schema.parse into the fork-registration guard —
  // normalization drops it.
  forkAssessment: z.array(wireForkAssessmentEntrySchema).nullish(),
});

export const wireQuestionResultSchema = z.object({
  question: wireClarificationQuestionSchema,
});

export const wireArtifactResultSchema = z.object({
  artifact: wireAgentReadyArtifactSchema,
});

export function normalizeAnalysisResult(raw: unknown): {
  intent: IntentState;
  understanding: UnderstandingState;
  gaps: GapAssessment;
  /** v0.5: model-extracted per-source notes (cited background); may be []. */
  sourceNotes: Array<{ id: string; note: string }>;
  /** v0.8: the model's semantic research decision; null when not emitted. */
  researchNeed: ResearchNeed | null;
} {
  const parsed = wireAnalysisResultSchema.parse(raw);
  return {
    intent: normalizeIntent(parsed.intent),
    understanding: normalizeUnderstandingState(parsed.understanding),
    gaps: normalizeGapAssessment(parsed.gaps),
    sourceNotes: (parsed.sourceNotes ?? [])
      .filter((note) => note.id.trim().length > 0 && note.note.trim().length > 0)
      .map((note) => ({ id: note.id, note: note.note })),
    researchNeed: parsed.researchNeed ? normalizeResearchNeed(parsed.researchNeed) : null,
  };
}

export function normalizeQuestionResult(raw: unknown): ClarificationQuestion {
  const parsed = wireQuestionResultSchema.parse(raw);
  return normalizeClarificationQuestion(parsed.question);
}

export function normalizeArtifactResult(raw: unknown): AgentReadyArtifact {
  const parsed = wireArtifactResultSchema.parse(raw);
  return normalizeAgentReadyArtifact(parsed.artifact);
}

// ---------------------------------------------------------------------------
// Session / persistence
// ---------------------------------------------------------------------------

export const userAnswerSchema = z.object({
  kind: z.enum(["option", "custom"]),
  text: z.string(),
  optionLabel: z.string().optional(),
  optionDescription: z.string().optional(),
  /**
   * AUQ-1 first-class decision commit: the exact option id the user clicked,
   * preserved from the answered question's options. Present only when
   * kind === "option"; the engine strips unverifiable ids at the `answer`
   * gate and NEVER fabricates one for a custom answer.
   */
  selectedOptionId: z.string().optional(),
});

export type UserAnswer = z.infer<typeof userAnswerSchema>;

export const answerRecordSchema = z.object({
  questionId: z.string(),
  questionText: z.string(),
  answer: userAnswerSchema,
  answeredAt: z.string(),
  /**
   * AUQ-1 first-class decision commit — machine-owned binding written by the
   * engine at the same updateOk that commits the answer. Additive and optional
   * so pre-AUQ-1 records (and sessions) load unchanged; `committedDecisions`
   * simply skips records without them. The LLM never supplies these fields:
   * the update result carries only intent/understanding/gaps.
   */
  commitId: z.string().optional(),
  decisionId: z.string().optional(),
  decisionText: z.string().optional(),
});

export type AnswerRecord = z.infer<typeof answerRecordSchema>;

/**
 * AUQ-1 read model: one committed decision, projected from the history
 * transcript (never stored separately — history remains the single
 * transcript). Machine-queryable answers to: which decision was resolved, by
 * which user answer, which option was selected, and which question produced
 * it. Records without a decision binding (pre-AUQ-1, or legacy questions
 * without a frontier target) are not commits and are skipped.
 */
export const decisionCommitSchema = z.object({
  commitId: z.string(),
  decisionId: z.string(),
  decisionText: z.string().optional(),
  questionId: z.string(),
  questionText: z.string(),
  answer: userAnswerSchema,
  committedAt: z.string(),
});

export type DecisionCommit = z.infer<typeof decisionCommitSchema>;

export function committedDecisions(history: ReadonlyArray<AnswerRecord>): DecisionCommit[] {
  const commits: DecisionCommit[] = [];
  for (const record of history) {
    if (!record.commitId || !record.decisionId) continue;
    commits.push({
      commitId: record.commitId,
      decisionId: record.decisionId,
      ...(record.decisionText ? { decisionText: record.decisionText } : {}),
      questionId: record.questionId,
      questionText: record.questionText,
      answer: record.answer,
      committedAt: record.answeredAt,
    });
  }
  return commits;
}

/**
 * Reversible clarification (v0.7.3): a deterministic per-turn snapshot of the
 * semantic state exactly as it existed BEFORE an answer was applied — taken by
 * the engine at the same updateOk that applies the answer, never replayed by
 * the LLM. One checkpoint per answered question, in lockstep with history:
 * popping the last one (the `back` action) returns to that question with the
 * state from before its answer, and any downstream turn is discarded by
 * truncation ("changing the past invalidates the future"). Purely internal —
 * the UI never renders checkpoints; it only reads `revisingAnswer` for the
 * previous-answer preselection.
 */
export const clarificationCheckpointSchema = z.object({
  intent: intentSchema,
  understanding: understandingStateSchema.nullable(),
  gapAssessment: gapAssessmentSchema,
  /** The exact question (post-reshuffle variant included) the user answered. */
  question: clarificationQuestionSchema,
  /** The full history accumulated before that answer — restoring it verbatim truncates every downstream turn. */
  history: z.array(answerRecordSchema),
  noDeltaStreak: z.number(),
  notice: z.string().nullable().default(null),
  reshuffleCount: z.number(),
});

export type ClarificationCheckpoint = z.infer<typeof clarificationCheckpointSchema>;

export const phaseSchema = z.enum([
  "idle",
  "analyzing",
  // v0.8: the one research augmentation pass (client → hosted MCP directly).
  "researching",
  "questionGenerating",
  "waitingForUser",
  "updatingIntent",
  "compiling",
  "done",
  "error",
]);

export type Phase = z.infer<typeof phaseSchema>;

export const operationKindSchema = z.enum([
  "analyzeIdea",
  "generateQuestion",
  "updateIntent",
  "compileArtifact",
  "testConnection",
]);

export type OperationKind = z.infer<typeof operationKindSchema>;

export const errorInfoSchema = z.object({
  operation: z.union([operationKindSchema, z.literal("none")]),
  phaseToRetry: phaseSchema,
  code: z.string(),
  message: z.string(),
  retryable: z.boolean(),
});

export type LlmErrorInfo = z.infer<typeof errorInfoSchema>;

export const sessionSchema = z.object({
  phase: phaseSchema,
  attempt: z.number(),
  originalIdea: z.string().nullable(),
  // v0.5: cited-background source refs. Refs+notes only — raw fetched text
  // and image bytes are NEVER persisted here (bytes live in IndexedDB keyed
  // by ref id). Defaults keep pre-v0.5 sessions loading unchanged.
  sources: z.array(sourceRefSchema).default([]),
  intent: intentSchema.nullable(),
  // Added additively: old persisted sessions have no interpretation state.
  understanding: understandingStateSchema.nullable().default(null),
  // v0.8 web research, additive with defaults so pre-research sessions load
  // unchanged: `researchNeed` is the LLM's latest semantic decision (queries
  // ride it so a restored mid-research session can re-dispatch the search),
  // `researchStatus` is the deterministic research lifecycle for the initial
  // understanding cycle ("none" → "ok" | "failed"; the running state is the
  // phase itself), and `researchEvidence` holds the normalized web evidence.
  // Evidence is web-search origin — persisted separately from user sources.
  researchNeed: researchNeedSchema.nullable().default(null),
  researchStatus: z.enum(["none", "ok", "failed"]).default("none"),
  researchEvidence: z.array(searchEvidenceSchema).default([]),
  currentQuestion: clarificationQuestionSchema.nullable(),
  pendingAnswer: userAnswerSchema.nullable(),
  history: z.array(answerRecordSchema),
  // v0.7.3 reversible clarification, additive with defaults so sessions
  // persisted before checkpoints existed still load unchanged (an empty stack
  // simply keeps Back hidden — no historical snapshots are fabricated).
  checkpoints: z.array(clarificationCheckpointSchema).default([]),
  /** The discarded answer surfaced for revision after `back`; cleared on the next applied answer. */
  revisingAnswer: userAnswerSchema.nullable().default(null),
  gapAssessment: gapAssessmentSchema.nullable(),
  artifact: agentReadyArtifactSchema.nullable(),
  artifactMarkdown: z.string().nullable(),
  reshuffleCount: z.number(),
  error: errorInfoSchema.nullable(),
  // Stall breaker state (C3) + the visible notice a breaker leaves. Defaults
  // keep sessions persisted before v0.2.5 loading unchanged.
  noDeltaStreak: z.number().default(0),
  notice: z.string().nullable().default(null),
});

export type SessionState = z.infer<typeof sessionSchema>;

// ---------------------------------------------------------------------------
// Multi-session workbench store (sessions.v1)
// ---------------------------------------------------------------------------

/** Harness binaries the desktop bridge can spawn (v0.6, S3). codex is v0.7. */
export const harnessIdSchema = z.enum(["zcode", "opencode", "claude"]);

export type HarnessId = z.infer<typeof harnessIdSchema>;

/**
 * Last-known ignite run for a session (v0.6, S6). Persisted so a restart can
 * distinguish "never ignited" from "stuck in dispatching" — the latter shows
 * an explicit [Re-ignite]; there is NEVER an auto-spawn on boot.
 */
export const sessionRunSchema = z.object({
  harnessId: harnessIdSchema,
  /**
   * "running" = a live child this app owns; "interrupted" = persisted as
   * running but no live child after an app restart (S6 → [Re-ignite]);
   * "stopped" = killed by the user; "exit" = natural end.
   */
  status: z.enum(["running", "interrupted", "stopped", "exit"]),
  startedAt: z.string(),
  endedAt: z.string().optional(),
});

export type SessionRun = z.infer<typeof sessionRunSchema>;

/**
 * One history entry of the Intent Workbench. `state` is the full session
 * machine state INCLUDING transient phases — unlike the v0.2 single-slot
 * storage, a refresh mid-LLM must persist `analyzing`/`compiling` so the
 * restore can re-trigger the interrupted call (state-machine self-healing).
 * `createdAt`/`updatedAt` are ISO strings for sidebar ordering.
 *
 * v0.6 (S2/S6): `workspacePath` anchors the session to a workspace/project
 * (undefined until first ignite — the migration is exactly "undefined ok");
 * `run` records the last harness dispatch for the status pill, Stop and
 * Re-ignite.
 */
export const storedSessionSchema = z.object({
  id: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  state: sessionSchema,
  workspacePath: z.string().optional(),
  run: sessionRunSchema.optional(),
});

export type StoredSession = z.infer<typeof storedSessionSchema>;

/**
 * The sessions.v1 localStorage document. `activeSessionId` is bookkeeping
 * only: the UI deliberately always boots on the "New Idea" home view and
 * restores a session only when the user clicks it in the sidebar.
 */
export const sessionsStoreSchema = z.object({
  schemaVersion: z.literal("1"),
  activeSessionId: z.string().nullable(),
  sessions: z.array(storedSessionSchema),
});

export type SessionsStore = z.infer<typeof sessionsStoreSchema>;

export function emptySessionsStore(): SessionsStore {
  return { schemaVersion: "1", activeSessionId: null, sessions: [] };
}

// ---------------------------------------------------------------------------
// LLM provider configuration (BYOK)
// ---------------------------------------------------------------------------

export const llmConfigSchema = z.object({
  provider: z.enum(["openai", "anthropic", "openai-compatible", "mock"]),
  model: z.string().min(1),
  apiKey: z.string(),
  baseURL: z.string().optional(),
  /**
   * User-configurable clarification cap (C1): a preset count or "unlimited".
   * Deliberately lenient (unknown) so a missing or corrupt value can never
   * invalidate the whole stored config — resolveQuestionCap() maps anything
   * unrecognized to DEFAULT_QUESTION_CAP. BYOK fields are untouched.
   */
  maxQuestions: z.unknown().optional(),
  /**
   * DeepSeek V4 transparent thinking (openai-compatible only). Lenient like
   * maxQuestions: resolveThinkingMode()/resolveReasoningEffort() in config.ts
   * map anything unrecognized to "unset", which injects NO extra parameters —
   * so other OpenAI-compatible servers never see unknown fields.
   */
  thinkingMode: z.unknown().optional(),
  reasoningEffort: z.unknown().optional(),
  /**
   * Vision toggle (v0.5, F4) — openai-compatible only, user-visible in
   * Settings ("Model supports images", default off). Lenient like the other
   * extra fields: resolveVisionCapability() maps anything but `true` to
   * "not capable", and openai/anthropic/mock are capable regardless.
   */
  supportsImages: z.unknown().optional(),
  /**
   * Web Search settings (v0.8, §8) — lenient like the other extra fields:
   * resolveWebSearch() maps anything missing or unrecognized to the
   * conservative default (disabled, auto provider), so existing persisted
   * configs never gain a third-party data flow they did not opt into.
   */
  webSearch: z.unknown().optional(),
});

export type LlmConfig = z.infer<typeof llmConfigSchema>;

// ---------------------------------------------------------------------------
// API request payloads
// ---------------------------------------------------------------------------

/**
 * analyzeIdea payload (v0.5): `images` are JPEG data URLs (≤ MAX_IDEA_IMAGES,
 * client-downscaled — attach-time budget keeps the combined payload small).
 * `sources` are user-supplied refs; the server fetches url refs (text lands
 * in `text`, failures in `failure` — both filled server-side, the client
 * never sends them) before the model sees the prompt.
 */
export const analyzeIdeaPayloadSchema = z.object({
  idea: z.string().min(1).max(8000),
  images: z.array(z.string()).max(3).nullish(),
  sources: z
    .array(
      z.object({
        id: z.string(),
        kind: z.enum(["image", "url"]),
        label: z.string(),
        text: z.string().nullish(),
        failure: z.string().nullish(),
      }),
    )
    .nullish(),
  // v0.8: normalized web evidence from Prompter's search layer, present only
  // on the SECOND (authoritative) analysis pass. Never sent by old clients.
  webEvidence: z.array(searchEvidenceSchema).nullish(),
});

/** Compact cited-background evidence safe to reuse after initial analysis. */
export const sourceNotePayloadSchema = z.object({
  id: z.string(),
  label: z.string(),
  note: z.string(),
});

export const generateQuestionPayloadSchema = z.object({
  originalIdea: z.string().min(1).max(8000),
  intent: intentSchema,
  understanding: understandingStateSchema.nullable(),
  gaps: gapAssessmentSchema,
  history: z.array(answerRecordSchema),
  reshuffle: z.boolean(),
  currentQuestion: clarificationQuestionSchema.optional(),
  sources: z.array(sourceNotePayloadSchema).optional(),
});

export const updateIntentPayloadSchema = z.object({
  originalIdea: z.string().min(1).max(8000),
  intent: intentSchema,
  understanding: understandingStateSchema.nullable(),
  gaps: gapAssessmentSchema,
  history: z.array(answerRecordSchema),
  question: clarificationQuestionSchema,
  answer: userAnswerSchema,
  sources: z.array(sourceNotePayloadSchema).optional(),
});

/**
 * compileArtifact payload (C5): carries the current gap assessment so Expert
 * Defaults target the dimensions the loop judged uncovered, and the original
 * idea verbatim so the reconcile guard has a D3-consistent objective
 * fallback. Both extra fields are optional — older payloads still validate.
 */
export const compileArtifactPayloadSchema = z.object({
  intent: intentSchema,
  understanding: understandingStateSchema.nullish(),
  history: z.array(answerRecordSchema).nullish(),
  gaps: gapAssessmentSchema.nullish(),
  originalIdea: z.string().nullish(),
  // v0.5: cited-background source NOTES only (never raw fetched text) so an
  // Expert-Default rationale may cite a source ("per README [1]").
  sources: z.array(sourceNotePayloadSchema).nullish(),
});

export const testConnectionPayloadSchema = z.object({}).optional();

/** Payload validators for each operation, applied on the API route. */
export const operationPayloadSchemas: Record<OperationKind, z.ZodTypeAny> = {
  analyzeIdea: analyzeIdeaPayloadSchema,
  generateQuestion: generateQuestionPayloadSchema,
  updateIntent: updateIntentPayloadSchema,
  compileArtifact: compileArtifactPayloadSchema,
  testConnection: testConnectionPayloadSchema,
};
