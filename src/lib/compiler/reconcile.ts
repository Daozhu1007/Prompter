import type {
  AgentReadyArtifact,
  AnswerRecord,
  ExpertDefault,
  IntentState,
  UnderstandingState,
} from "../schemas";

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
 * Rephrase rule for long sentences (v0.3 dedup patch). Strict Jaccard is
 * diluted by paraphrase filler: the same Remaining-Uncertainty restated with
 * different sentence structure drops well below 0.75 while sharing nearly all
 * of its content vocabulary. Once the smaller side has enough content tokens,
 * paraphrase is judged by
 *
 * 1. overlap coefficient |covered| / |smaller| — the smaller item's content
 *    vocabulary is essentially contained in the larger one (inflection
 *    tolerant, via tokenCovered + a 6-char stem rule); or
 * 2. a Jaccard floor plus shared word bigrams — synonym-heavy rephrasings
 *    where containment fails but sentence structure survives.
 *
 * Short items (< REPHRASE_MIN_TOKENS) keep the strict Jaccard-only behavior:
 * breadth matters more than brevity, and two genuinely different short gaps
 * often share a word.
 */
const REPHRASE_MIN_TOKENS = 8;
const REPHRASE_OVERLAP_THRESHOLD = 0.65;
const REPHRASE_JACCARD_FLOOR = 0.45;
const REPHRASE_BIGRAM_THRESHOLD = 0.5;
/** Morphological siblings (stable/stability) share a stem of this length. */
const REPHRASE_STEM_LENGTH = 6;

/**
 * Coverage of the smaller token set in the larger one, tolerant of inflection:
 * exact tokens, >=5-char prefixes (persist/persistence — tokenCovered), and
 * shared 6-char stems (stable/stability, concentration/concentrated) count.
 */
function coveredTokens(small: Set<string>, large: Set<string>): number {
  let covered = 0;
  for (const token of small) {
    if (tokenCovered(token, large)) {
      covered += 1;
      continue;
    }
    if (token.length >= REPHRASE_STEM_LENGTH) {
      const stem = token.slice(0, REPHRASE_STEM_LENGTH);
      for (const candidate of large) {
        if (candidate.length >= REPHRASE_STEM_LENGTH && candidate.slice(0, REPHRASE_STEM_LENGTH) === stem) {
          covered += 1;
          break;
        }
      }
    }
  }
  return covered;
}

function bigramSet(text: string): Set<string> {
  const tokens = tokenize(text);
  const grams = new Set<string>();
  for (let i = 1; i < tokens.length; i++) grams.add(`${tokens[i - 1]} ${tokens[i]}`);
  return grams;
}

/**
 * Conservative semantic dedup: two items are near-paraphrases when their
 * token sets overlap heavily (Jaccard >= 0.75), or — for long sentences —
 * when the rephrase rules above fire. Anything looser stays.
 */
export function isNearParaphrase(a: string, b: string): boolean {
  const sa = tokenSet(a);
  const sb = tokenSet(b);
  if (sa.size === 0 || sb.size === 0) return normalizeText(a) === normalizeText(b);
  let intersection = 0;
  for (const token of sa) if (sb.has(token)) intersection += 1;
  const union = sa.size + sb.size - intersection;
  if (intersection / union >= 0.75) return true;

  const [small, large] = sa.size <= sb.size ? [sa, sb] : [sb, sa];
  if (small.size < REPHRASE_MIN_TOKENS) return false;

  if (coveredTokens(small, large) / small.size >= REPHRASE_OVERLAP_THRESHOLD) return true;

  const jaccard = intersection / union;
  if (jaccard < REPHRASE_JACCARD_FLOOR) return false;
  const ga = bigramSet(a);
  const gb = bigramSet(b);
  const shorter = Math.min(ga.size, gb.size);
  if (shorter === 0) return false;
  let shared = 0;
  for (const gram of ga) if (gb.has(gram)) shared += 1;
  return shared / shorter >= REPHRASE_BIGRAM_THRESHOLD;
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
  understanding?: UnderstandingState | null,
  history?: AnswerRecord[],
): AgentReadyArtifact {
  // Provenance evidence is intentionally limited to what the user actually
  // supplied or confirmed. Prompter-authored question text and the provisional
  // working theory are context for reasoning, never evidence that a normative
  // requirement came from the user.
  const userContent = [
    originalIdea ?? "",
    ...(history ?? []).map((entry) => entry.answer.text),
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
  const acceptanceCriteria = mergeTraceable(
    candidate.acceptanceCriteria,
    intent.acceptanceCriteria,
    userContent,
    demoted,
  );

  const expertDefaults = dedupeExpertDefaults([...demoted, ...candidate.expertDefaults]);
  // Execution guidance is explicitly Prompter-authored. Keep it useful and
  // dense, but never run it through a path that could promote it into a
  // user-confirmed section.
  const executionStrategy = dedupeNear(candidate.executionStrategy ?? []);

  const workingTheory = understanding?.workingTheory;
  const prompterInterpretation =
    workingTheory && workingTheory.trim().length > 0
      ? workingTheory
      : (candidate.prompterInterpretation ?? "").trim();

  // Unresolved questions are authoritative: the agent must see what the user
  // never specified, even if the model dropped them — minus entries the
  // confirmed sections already settle.
  const confirmedTokens = new Set(
    [...requirements, ...constraints, ...decisions, ...acceptanceCriteria].flatMap(
      (item) => tokenize(item),
    ),
  );
  const unresolvedItems = dedupeNear([
    ...intent.unresolvedQuestions,
    ...(understanding?.decisionFrontier ?? []).map((item) => item.decision),
    ...candidate.unresolvedItems,
  ]).filter((item) => !isContradictedByConfirmed(item, confirmedTokens));

  // Context is rendered as user-established, so only authoritative intent
  // fields may populate it. Provisional interpretation belongs in the
  // separately labelled prompterInterpretation field above.
  const context = [intent.context, intent.environment]
    .filter((item): item is string => Boolean(item?.trim()))
    .join(" — ");

  return {
    schemaVersion: candidate.schemaVersion,
    objective: candidate.objective.trim() || intent.goal || fallbackObjective(originalIdea),
    prompterInterpretation,
    context,
    requirements,
    constraints,
    acceptanceCriteria,
    deliverables: candidate.deliverables,
    decisions,
    executionStrategy,
    expertDefaults,
    unresolvedItems,
  };
}
