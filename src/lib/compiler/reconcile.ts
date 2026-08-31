import type { AgentReadyArtifact, IntentState } from "../schemas";

/*
 * Traceability guard for compilation (§25 — no hallucinated requirements).
 *
 * The compile operation is LLM-based, so its output is reconciled against the
 * IntentState afterwards: any "requirement"/"constraint"/"decision" the model
 * produced that does not trace back to user-established content is DEMOTED to
 * `assumptions` (clearly marked as AI suggestions) instead of being presented
 * as a user decision. Authoritative items from the IntentState are always
 * restored verbatim, and unresolved questions are always kept visible.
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
 * a demotion into the visible `assumptions` list — never silent data loss.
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

function dedupe(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const key = normalizeText(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function mergeTraceable(
  candidateItems: string[],
  authoritativeItems: string[],
  userContent: string[],
  assumptions: string[],
): string[] {
  const kept: string[] = [];
  for (const item of candidateItems) {
    if (isTraceable(item, userContent)) kept.push(item);
    else assumptions.push(item);
  }
  for (const item of authoritativeItems) {
    if (!kept.some((k) => normalizeText(k) === normalizeText(item))) kept.push(item);
  }
  return dedupe(kept);
}

export function reconcileArtifact(
  candidate: AgentReadyArtifact,
  intent: IntentState,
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

  const assumptions = [...candidate.assumptions];

  const requirements = mergeTraceable(candidate.requirements, intent.requirements, userContent, assumptions);
  const constraints = mergeTraceable(candidate.constraints, intent.constraints, userContent, assumptions);
  const decisions = mergeTraceable(candidate.decisions, intent.decisions, userContent, assumptions);

  // Unresolved questions are authoritative: the agent must see what the user
  // never specified, even if the model dropped them.
  const unresolvedItems = dedupe([...intent.unresolvedQuestions, ...candidate.unresolvedItems]);

  return {
    schemaVersion: candidate.schemaVersion,
    objective: candidate.objective.trim() || intent.goal || "Unspecified objective",
    context: candidate.context,
    requirements,
    constraints,
    acceptanceCriteria: candidate.acceptanceCriteria,
    deliverables: candidate.deliverables,
    decisions,
    assumptions: dedupe(assumptions),
    unresolvedItems,
  };
}
