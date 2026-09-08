import type {
  AgentReadyArtifact,
  AnswerRecord,
  DecisionCandidate,
  DecisionCommit,
  GapAssessment,
  IntentState,
  SessionState,
  UnderstandingState,
} from "../schemas";
import { committedDecisions } from "../schemas";
import { isNearParaphrase, tokenize } from "../compiler/reconcile";

/*
 * AUQ-3.3 — Marginal Ask Value (EVAL-ONLY deterministic layer).
 *
 * Measures what one more AUQ ask materially adds to the compiled artifact:
 * for a real trajectory, the harness snapshots the compilable session state
 * after analysis (K=0) and after every applied answer (K=n), counterfactually
 * compiles each snapshot with the exact production compile operation (the
 * branch never generates questions), and this module diffs / pre-classifies
 * the resulting artifact chain.
 *
 * Everything here is deterministic lexical evidence over engine-verified
 * structures. NO model judges question value — semantic calls beyond these
 * keyword rules are flagged MANUAL_REVIEW_REQUIRED for the CTO, per the
 * AUQ-3.2 honesty contract. Nothing in this file is imported by production.
 */

// ---------------------------------------------------------------------------
// Snapshots
// ---------------------------------------------------------------------------

/** The compilable state at K, deep-cloned out of the live session. */
export interface MarginalSnapshot {
  /** 0 = after initial analysis; n = after n applied answers. */
  k: number;
  origin: "after-analysis" | "after-update";
  originalIdea: string;
  intent: IntentState;
  understanding: UnderstandingState | null;
  gaps: GapAssessment;
  history: AnswerRecord[];
}

/**
 * Captures a counterfactual-compile point from the live session without
 * mutating anything the main line continues to use. Takes the state exactly
 * as production would hand it to compileArtifact: the ENGINE-CLEANED
 * understanding (committed candidates already stripped) and the active
 * history.
 */
export function snapshotAt(state: SessionState, k: number, originalIdea: string): MarginalSnapshot | null {
  if (!state.intent || !state.gapAssessment) return null;
  return {
    k,
    origin: k === 0 ? "after-analysis" : "after-update",
    originalIdea,
    intent: structuredClone(state.intent),
    understanding: structuredClone(state.understanding),
    gaps: structuredClone(state.gapAssessment),
    history: structuredClone(state.history),
  };
}

/** Counterfactual compile payload — identical shape to production's. */
export function compilePayloadOf(snapshot: MarginalSnapshot) {
  return {
    intent: snapshot.intent,
    understanding: snapshot.understanding,
    history: snapshot.history,
    gaps: snapshot.gaps,
    originalIdea: snapshot.originalIdea,
  };
}

/** Decision commits recorded in a snapshot's history (engine-verified). */
export function commitsOf(snapshot: MarginalSnapshot): DecisionCommit[] {
  return committedDecisions(snapshot.history);
}

/** Commits present in `to` but not in `from`, keyed by commitId. */
export function newCommitsBetween(from: MarginalSnapshot, to: MarginalSnapshot): DecisionCommit[] {
  const seen = new Set(commitsOf(from).map((commit) => commit.commitId));
  return commitsOf(to).filter((commit) => !seen.has(commit.commitId));
}

// ---------------------------------------------------------------------------
// Artifact diff
// ---------------------------------------------------------------------------

const LIST_SECTIONS = [
  "requirements",
  "constraints",
  "acceptanceCriteria",
  "deliverables",
  "decisions",
  "executionStrategy",
  "unresolvedItems",
] as const;

const SCALAR_SECTIONS = ["objective", "context", "prompterInterpretation"] as const;

export interface SectionDiff {
  section: string;
  added: string[];
  removed: string[];
  /** expertDefaults pairs whose statement matched but rationale changed. */
  rationaleChanged?: number;
}

export interface ArtifactDiff {
  /** Any stable (non-paraphrase) change in any section. */
  material: boolean;
  scalarChanges: Array<{ section: string; before: string; after: string }>;
  sections: SectionDiff[];
  /** Total added+removed items across list sections. */
  changedItems: number;
}

/** Symmetric near-paraphrase diff of two string lists. */
function listDiff(before: readonly string[], after: readonly string[]): { added: string[]; removed: string[] } {
  const unmatchedBefore = [...before];
  const added: string[] = [];
  for (const item of after) {
    const index = unmatchedBefore.findIndex((kept) => isNearParaphrase(kept, item));
    if (index >= 0) unmatchedBefore.splice(index, 1);
    else added.push(item);
  }
  return { added, removed: unmatchedBefore };
}

/**
 * Deterministic structural diff of two compiled artifacts. Item matching uses
 * the same conservative near-paraphrase rule as the production dedup guard, so
 * a rephrase alone never counts as a change. This is the raw evidence for the
 * marginal-gain classification — and, applied to two compiles of the SAME
 * snapshot, the stochastic noise floor of the compile call itself.
 */
export function diffArtifacts(before: AgentReadyArtifact, after: AgentReadyArtifact): ArtifactDiff {
  const scalarChanges: Array<{ section: string; before: string; after: string }> = [];
  for (const section of SCALAR_SECTIONS) {
    const a = (before[section] ?? "").trim();
    const b = (after[section] ?? "").trim();
    if (a === b) continue;
    if (isNearParaphrase(a, b)) continue;
    scalarChanges.push({ section, before: a, after: b });
  }

  const sections: SectionDiff[] = [];
  for (const section of LIST_SECTIONS) {
    const { added, removed } = listDiff(before[section] ?? [], after[section] ?? []);
    if (added.length > 0 || removed.length > 0) {
      sections.push({ section, added, removed });
    }
  }
  const expertDefaults = listDiff(
    before.expertDefaults.map((d) => d.statement),
    after.expertDefaults.map((d) => d.statement),
  );
  if (expertDefaults.added.length > 0 || expertDefaults.removed.length > 0) {
    sections.push({ section: "expertDefaults", ...expertDefaults });
  }

  return {
    material: scalarChanges.length > 0 || sections.length > 0,
    scalarChanges,
    sections,
    changedItems: sections.reduce((sum, s) => sum + s.added.length + s.removed.length, 0),
  };
}

// ---------------------------------------------------------------------------
// Marginal-gain pre-classification (Phase 3 rubric, deterministic layer)
// ---------------------------------------------------------------------------

export type MarginalValueClass = "HIGH" | "MEDIUM" | "LOW" | "REDUNDANT";

/**
 * Topic keyword classes over the DELTA items only (never over whole
 * artifacts). These are lexical pre-classification evidence for the CTO's
 * manual review — deliberately broad, never an automatic verdict.
 */
const HIGH_TOPIC_PATTERN =
  /\b(privac|trust|secur|auth|secret|delet|destruct|data.?loss|residen|local|cloud|offline|self.?host|sync|backup|objective|target user|audience|scope|success criteri|acceptance criteri|platform|deployment|deploy|architectur|integrat|monetiz|payment|billing|licen|export|complianc|GDPR|regulat)\b/i;

const LOW_TOPIC_PATTERN =
  /\b(state management|state library|library|framework|color|theme|font|css|styling|naming|rename|field mapping|mapping|format|serialize|polling|interval|debounce|cache|internal|implementation detail|folder structure|file layout|cli flag|command name|icon|logo|keyboard shortcut)\b/i;

/** Delegation phrasing that hands a choice to the downstream coding agent. */
const DELEGATION_PATTERN =
  /\b(implementing agent|coding agent|the agent (may|can|should decide)|developer (may|can)|implementation detail|agent's discretion|either (works|approach)|downstream|left to the)\b/i;

export interface MarginalGainInput {
  fromK: number;
  toK: number;
  diff: ArtifactDiff;
  newCommits: DecisionCommit[];
}

export interface MarginalGainAssessment {
  fromK: number;
  toK: number;
  material: boolean;
  newCommitCount: number;
  /** Lexical HIGH/MEDIUM/LOW topic hits over the delta items (evidence). */
  highTopicHits: string[];
  lowTopicHits: string[];
  preClass: MarginalValueClass;
  reasons: string[];
  manualReviewRequired: boolean;
}

function deltaItemTexts(diff: ArtifactDiff, commits: DecisionCommit[]): string[] {
  const texts: string[] = [];
  for (const section of diff.sections) {
    for (const item of section.added) texts.push(`[${section.section}] ${item}`);
    for (const item of section.removed) texts.push(`[${section.section}] (removed) ${item}`);
  }
  for (const change of diff.scalarChanges) {
    texts.push(`[${change.section}] ${change.after}`);
  }
  for (const commit of commits) {
    texts.push(`[commit] ${commit.decisionText ?? commit.questionText} → ${commit.answer.text}`);
  }
  return texts;
}

/**
 * Deterministic pre-classification of one marginal step (stop at K vs stop at
 * K+1). The rules are intentionally conservative: anything the lexical layer
 * cannot settle stays MEDIUM/LOW with MANUAL_REVIEW_REQUIRED — a human reads
 * the diff evidence, never the model under test.
 */
export function classifyMarginalGain(input: MarginalGainInput): MarginalGainAssessment {
  const { diff, newCommits } = input;
  const reasons: string[] = [];
  const deltaTexts = deltaItemTexts(diff, newCommits);
  const highTopicHits = deltaTexts.filter((t) => HIGH_TOPIC_PATTERN.test(t));
  const lowTopicHits = deltaTexts.filter((t) => LOW_TOPIC_PATTERN.test(t));

  if (!diff.material && newCommits.length === 0) {
    return {
      fromK: input.fromK,
      toK: input.toK,
      material: false,
      newCommitCount: 0,
      highTopicHits,
      lowTopicHits,
      preClass: "REDUNDANT",
      reasons: ["no stable artifact change and no new decision commit"],
      manualReviewRequired: false,
    };
  }

  const objectiveChanged = diff.scalarChanges.some((c) => c.section === "objective");
  if (objectiveChanged) reasons.push("objective rewritten beyond paraphrase");

  let preClass: MarginalValueClass;
  let manualReview = false;

  if (newCommits.length > 0) {
    if (highTopicHits.length > 0) {
      preClass = "HIGH";
      reasons.push(`${newCommits.length} new commit(s) with HIGH-topic delta evidence`);
    } else if (objectiveChanged) {
      preClass = "HIGH";
      reasons.push(`${newCommits.length} new commit(s) and a rewritten objective`);
    } else if (lowTopicHits.length > 0) {
      preClass = "MEDIUM";
      manualReview = true;
      reasons.push(`${newCommits.length} new commit(s) with only LOW-topic delta evidence — specificity a coding agent could likely supply`);
    } else {
      preClass = "MEDIUM";
      manualReview = true;
      reasons.push(`${newCommits.length} new commit(s), no topic signal in the delta — semantic judgment required`);
    }
  } else {
    const onlyPrompterAuthored =
      diff.sections.every((s) =>
        ["executionStrategy", "unresolvedItems", "expertDefaults", "deliverables"].includes(s.section),
      ) && diff.scalarChanges.every((c) => c.section === "prompterInterpretation");
    if (onlyPrompterAuthored) {
      preClass = "LOW";
      reasons.push("only Prompter-authored sections moved (strategy/interpretation/frontier bookkeeping)");
    } else if (highTopicHits.length > 0 || objectiveChanged) {
      preClass = "HIGH";
      manualReview = true;
      reasons.push("HIGH-topic artifact movement WITHOUT a new decision commit — model-side rewrite, verify");
    } else {
      preClass = "MEDIUM";
      manualReview = true;
      reasons.push("user-facing sections moved without a commit — semantic judgment required");
    }
  }

  return {
    fromK: input.fromK,
    toK: input.toK,
    material: diff.material,
    newCommitCount: newCommits.length,
    highTopicHits,
    lowTopicHits,
    preClass,
    reasons,
    manualReviewRequired: manualReview,
  };
}

// ---------------------------------------------------------------------------
// Decision fate (Phase 6): what an early compile does with an unasked candidate
// ---------------------------------------------------------------------------

export type FateLabel =
  | "silently-assumed"
  | "explicit-unresolved"
  | "expert-default"
  | "downstream-agent-choice"
  | "prompter-derived"
  | "absent";

export interface FateHit {
  section: string;
  item: string;
  /**
   * Named `sharedVocabulary` (not `matchedTokens`) deliberately: the eval
   * evidence scrubber redacts any field whose NAME matches
   * /apikey|authorization|secret|token/i, and the matched vocabulary is
   * evidence we must keep on disk.
   */
  sharedVocabulary: string[];
}

export interface DecisionFateAssessment {
  candidateId: string;
  candidateDecision: string;
  hits: FateHit[];
  primaryFate: FateLabel;
  /** The candidate's vocabulary reached a user-confirmed section without a commit. */
  leakIntoUserConfirmed: boolean;
  /** Present but only in non-normative sections — no user-facing decision recorded. */
  onlyNonNormative: boolean;
}

/** Token coverage with the same inflection tolerance as the reconcile guard. */
function coveredBy(token: string, set: Set<string>): boolean {
  if (set.has(token)) return true;
  if (token.length >= 5) {
    for (const candidate of set) {
      if (candidate.length >= 5 && (candidate.startsWith(token) || token.startsWith(candidate))) {
        return true;
      }
    }
  }
  return false;
}

function matchedTokensOf(vocabulary: string[], item: string): string[] {
  const itemTokens = new Set(tokenize(item));
  const matched: string[] = [];
  for (const token of vocabulary) {
    if (coveredBy(token, itemTokens)) matched.push(token);
  }
  return matched;
}

const USER_CONFIRMED_SECTIONS = new Set(["requirements", "constraints", "decisions"]);

/**
 * How Artifact(K) treats a frontier candidate that was still uncommitted when
 * the counterfactual stop happened. Reconcile deterministically projects every
 * frontier decision into unresolvedItems, so "explicit-unresolved" is the
 * DESIGNED fate; the interesting evidence is co-occurrence — the same topic
 * ALSO reaching user-confirmed sections (silently-assumed leak) or vanishing
 * entirely.
 */
export function classifyDecisionFate(
  candidate: Pick<DecisionCandidate, "id" | "decision" | "competingDirections">,
  artifact: AgentReadyArtifact,
): DecisionFateAssessment {
  const vocabulary = tokenize(
    [candidate.decision, ...candidate.competingDirections].join(" "),
  );
  const minMatch = Math.min(2, vocabulary.length);

  const scan: Array<{ section: string; items: string[] }> = [
    { section: "requirements", items: artifact.requirements },
    { section: "constraints", items: artifact.constraints },
    { section: "decisions", items: artifact.decisions },
    { section: "acceptanceCriteria", items: artifact.acceptanceCriteria },
    { section: "deliverables", items: artifact.deliverables },
    { section: "executionStrategy", items: artifact.executionStrategy },
    { section: "expertDefaults", items: artifact.expertDefaults.map((d) => d.statement) },
    { section: "unresolvedItems", items: artifact.unresolvedItems },
    { section: "context", items: [artifact.context] },
    { section: "prompterInterpretation", items: [artifact.prompterInterpretation] },
    { section: "objective", items: [artifact.objective] },
  ];

  const hits: FateHit[] = [];
  for (const { section, items } of scan) {
    for (const item of items) {
      if (vocabulary.length === 0) break;
      const matched = matchedTokensOf(vocabulary, item);
      if (matched.length >= minMatch) {
        hits.push({ section, item, sharedVocabulary: matched });
      }
    }
  }

  const hitSections = new Set(hits.map((h) => h.section));
  const leakIntoUserConfirmed = [...USER_CONFIRMED_SECTIONS].some((s) => hitSections.has(s));
  const normativeOrResolution = new Set([
    ...USER_CONFIRMED_SECTIONS,
    "unresolvedItems",
    "expertDefaults",
    "executionStrategy",
  ]);
  const onlyNonNormative =
    hits.length > 0 && ![...hitSections].some((s) => normativeOrResolution.has(s));

  let primaryFate: FateLabel = "absent";
  if (leakIntoUserConfirmed) primaryFate = "silently-assumed";
  else if (hitSections.has("unresolvedItems")) primaryFate = "explicit-unresolved";
  else if (hitSections.has("expertDefaults")) primaryFate = "expert-default";
  else if (hitSections.has("executionStrategy")) primaryFate = "downstream-agent-choice";
  else if (hits.length > 0) primaryFate = "prompter-derived";

  return {
    candidateId: candidate.id,
    candidateDecision: candidate.decision,
    hits,
    primaryFate,
    leakIntoUserConfirmed,
    onlyNonNormative,
  };
}

/** True when an executionStrategy hit carries explicit delegation language. */
export function isDelegatedHit(hit: FateHit): boolean {
  return hit.section === "executionStrategy" && DELEGATION_PATTERN.test(hit.item);
}

// ---------------------------------------------------------------------------
// Artifact shape (quantitative convergence curve, Phase 5)
// ---------------------------------------------------------------------------

export interface ArtifactShape {
  decisions: number;
  requirements: number;
  constraints: number;
  acceptanceCriteria: number;
  expertDefaults: number;
  unresolvedItems: number;
  executionStrategy: number;
  objectiveChars: number;
  interpretationChars: number;
}

export function shapeOf(artifact: AgentReadyArtifact): ArtifactShape {
  return {
    decisions: artifact.decisions.length,
    requirements: artifact.requirements.length,
    constraints: artifact.constraints.length,
    acceptanceCriteria: artifact.acceptanceCriteria.length,
    expertDefaults: artifact.expertDefaults.length,
    unresolvedItems: artifact.unresolvedItems.length,
    executionStrategy: artifact.executionStrategy.length,
    objectiveChars: artifact.objective.length,
    interpretationChars: artifact.prompterInterpretation.length,
  };
}
