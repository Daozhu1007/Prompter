import type { AgentReadyArtifact, ExpertDefault, IntentState } from "../schemas";

/*
 * Traceability + quality guard for compilation (§25, D3/G2).
 *
 * The compile operation is LLM-based, so its output is reconciled against the
 * IntentState afterwards:
 *
 * 1. Provenance (G2): any "requirement"/"constraint"/"decision" the model
 *    produced that does not trace back to user-established content is DEMOTED
 *    into `expertDefaults` (marked Prompter-recommended with a rationale)
 *    instead of being presented as a user decision. Authoritative items from
 *    the IntentState are always restored verbatim.
 * 2. Density (G3): within-section near-paraphrase dedup — conservative, only
 *    items with heavily overlapping token sets (Jaccard >= 0.75) collapse.
 * 3. Self-consistency (D3): uncertainty entries that are contradicted by
 *    non-empty confirmed sections (their content tokens are all covered by
 *    confirmed content) are dropped. Remaining Uncertainty stays genuinely
 *    open only.
 */

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "but", "to", "of", "in", "on", "for", "with",
  "by", "at", "from", "as", "is", "are", "was", "were", "be", "been", "it",
  "its", "this", "that", "these", "those", "should", "must", "shall", "will",
  "would", "can", "could", "may", "might", "use", "user", "users", "system",
  "app", "application", "tool", "feature", "support", "supporting", "able",
]);

/** Lowercase latin words (lenient length) plus individual CJK characters. */
export function tokenize(text: string): string[] {
  const tokens: string[] = [];
  for (const word of text.toLowerCase().match(/[a-z0-9][a-z0-9'-]*/g) ?? []) {
    if (word.length >= 2 && !STOPWORDS.has(word)) tokens.push(word);
  }
  for (const ch of text.match(/[\u4e00-\u9fff]/g) ?? []) tokens.push(ch);
  return tokens;
}

function tokenSet(text: string): Set<string> {
  return new Set(tokenize(text));
}

/**
 * Lenient traceability: an item counts as traceable when it shares at least
 * one informative token with any user-established content. Undecidable items
 * (no tokens at all) are kept rather than demoted. False negatives only cost
 * a demotion into the marked `expertDefaults` list — never silent data loss.
 */
export function isTraceable(item: string, sources: string[]): boolean {
  const tokens = tokenize(item);
  if (tokens.length === 0) return true;
  return sources.some((source) => {
    const set = tokenSet(source);
    return tokens.some((t) => set.has(t));
  });
}

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Conservative semantic dedup: two items are near-paraphrases when their
 * token sets overlap heavily (Jaccard >= 0.75). Anything looser stays —
 * breadth matters more than brevity in the artifact.
 */
export function isNearParaphrase(a: string, b: string): boolean {
  const sa = tokenSet(a);
  const sb = tokenSet(b);
  if (sa.size === 0 || sb.size === 0) return normalizeText(a) === normalizeText(b);
  let intersection = 0;
  for (const token of sa) if (sb.has(token)) intersection += 1;
  const union = sa.size + sb.size - intersection;
  return intersection / union >= 0.75;
}

export function dedupeNear(items: string[]): string[] {
  const out: string[] = [];
  for (const item of items) {
    if (!normalizeText(item)) continue;
    if (out.some((kept) => normalizeText(kept) === normalizeText(item) || isNearParaphrase(kept, item))) {
      continue;
    }
    out.push(item);
  }
  return out;
}

function dedupeExpertDefaults(defaults: ExpertDefault[]): ExpertDefault[] {
  const out: ExpertDefault[] = [];
  for (const entry of defaults) {
    if (!normalizeText(entry.statement)) continue;
    if (out.some((kept) => isNearParaphrase(kept.statement, entry.statement))) continue;
    out.push(entry);
  }
  return out;
}

/** Tokens that mark an entry as an open question rather than a decision. */
const UNCERTAINTY_MARKERS = new Set([
  "unclear", "unknown", "unspecified", "whether", "maybe", "possibly",
  "unsure", "undecided", "uncertain", "tbd", "not",
]);

function tokenCovered(token: string, set: Set<string>): boolean {
  if (set.has(token)) return true;
  // Tolerate inflections: plural/verb forms share a >=5-char prefix
  // (e.g. "persist"/"persistence", "course"/"courses").
  if (token.length >= 5) {
    for (const candidate of set) {
      if (candidate.length >= 5 && (candidate.startsWith(token) || token.startsWith(candidate))) {
        return true;
      }
    }
  }
  return false;
}

/**
 * An uncertainty entry contradicts the confirmed sections when everything it
 * doubts (its content tokens, minus uncertainty markers) is already covered
 * by user-confirmed content — asking the agent to keep it open would invite
 * it to second-guess a settled decision (D3: no contradictions).
 */
export function isContradictedByConfirmed(item: string, confirmedTokens: Set<string>): boolean {
  if (confirmedTokens.size === 0) return false;
  if (!/[?]|unclear|unknown|unspecified|whether|unsure|undecided|tbd|not specified/i.test(item)) {
    return false;
  }
  const contentTokens = tokenize(item).filter((t) => !UNCERTAINTY_MARKERS.has(t));
  if (contentTokens.length === 0) return false;
  return contentTokens.every((t) => tokenCovered(t, confirmedTokens));
}

/** Rationale attached to items the demotion guard moves into expertDefaults. */
const DEMOTION_RATIONALE =
  "Not established by you — Prompter suggestion, verify before treating it as a requirement.";

const OBJECTIVE_FALLBACK_MAX_CHARS = 200;

/**
 * D3-consistent objective fallback (C4 follow-up): when neither the compiled
 * objective nor the intent goal exists, use the user's original idea verbatim
 * (truncated) — never a "Not specified"-style blank.
 */
export function fallbackObjective(originalIdea: string | null | undefined): string {
  const text = (originalIdea ?? "").trim();
  if (!text) return "Agent task specification";
  if (text.length <= OBJECTIVE_FALLBACK_MAX_CHARS) return text;
  return `${text.slice(0, OBJECTIVE_FALLBACK_MAX_CHARS).trimEnd()}…`;
}

function mergeTraceable(
  candidateItems: string[],
  authoritativeItems: string[],
  userContent: string[],
  demoted: ExpertDefault[],
): string[] {
  const kept: string[] = [];
  for (const item of candidateItems) {
    if (isTraceable(item, userContent)) kept.push(item);
    else demoted.push({ statement: item, rationale: DEMOTION_RATIONALE });
  }
  for (const item of authoritativeItems) {
    if (!kept.some((k) => normalizeText(k) === normalizeText(item))) kept.push(item);
  }
  return dedupeNear(kept);
}

export function reconcileArtifact(
  candidate: AgentReadyArtifact,
  intent: IntentState,
  originalIdea?: string | null,
): AgentReadyArtifact {
  const userContent = [
    intent.goal ?? "",
    intent.context ?? "",
    intent.environment ?? "",
    ...intent.requirements,
    ...intent.constraints,
    ...intent.preferences,
    ...intent.integrations,
    ...intent.acceptanceCriteria,
    ...intent.decisions,
  ].filter((s) => s.trim().length > 0);

  const demoted: ExpertDefault[] = [];

  const requirements = mergeTraceable(candidate.requirements, intent.requirements, userContent, demoted);
  const constraints = mergeTraceable(candidate.constraints, intent.constraints, userContent, demoted);
  const decisions = mergeTraceable(candidate.decisions, intent.decisions, userContent, demoted);

  const expertDefaults = dedupeExpertDefaults([...demoted, ...candidate.expertDefaults]);

  // Unresolved questions are authoritative: the agent must see what the user
  // never specified, even if the model dropped them — minus entries the
  // confirmed sections already settle.
  const confirmedTokens = new Set(
    [...requirements, ...constraints, ...decisions, ...candidate.acceptanceCriteria].flatMap(
      (item) => tokenize(item),
    ),
  );
  const unresolvedItems = dedupeNear([
    ...intent.unresolvedQuestions,
    ...candidate.unresolvedItems,
  ]).filter((item) => !isContradictedByConfirmed(item, confirmedTokens));

  return {
    schemaVersion: candidate.schemaVersion,
    objective: candidate.objective.trim() || intent.goal || fallbackObjective(originalIdea),
    context: candidate.context,
    requirements,
    constraints,
    acceptanceCriteria: candidate.acceptanceCriteria,
    deliverables: candidate.deliverables,
    decisions,
    expertDefaults,
    unresolvedItems,
  };
}
