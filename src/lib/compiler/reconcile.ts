import type {
  AgentReadyArtifact,
  AnswerRecord,
  ExpertDefault,
  IntentState,
  UnderstandingState,
} from "../schemas";
import { committedDecisions, type DecisionCommit } from "../schemas";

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
 *    the IntentState are always restored verbatim — but only after passing the
 *    SAME strict gate (v0.15 authority guard): an IntentState entry is a
 *    model-maintained summary, not user evidence. User authority is exactly
 *    the original idea, the engine-verified answer records, and the committed
 *    decisions; nothing else can be restored into — or anchor traceability
 *    for — a user-confirmed section.
 * 2. AUQ-2 COMMIT PROVENANCE: engine-verified DecisionCommits (from the
 *    active history only) are consumed DIRECTLY, not via the LLM:
 *    - every committed decision is (re-)injected into the user-confirmed
 *      decisions section, so a commit is authoritative without passing the
 *      lexical traceability gate;
 *    - candidate items in user-confirmed sections that sit on a committed
 *      decision's topic while sharing NOTHING with what the user actually
 *      chose are demoted out of user-confirmed provenance — and when they
 *      additionally use vocabulary the user's own answer explicitly negated,
 *      they are dropped outright (a candidate artifact must not be able to
 *      reverse a committed decision into a "user-confirmed" claim).
 * 3. Density (G3): within-section near-paraphrase dedup — conservative, only
 *    items with heavily overlapping token sets (Jaccard >= 0.75) collapse.
 * 4. Self-consistency (D3): uncertainty entries that are contradicted by
 *    non-empty confirmed sections (their content tokens are all covered by
 *    confirmed content) are dropped. Remaining Uncertainty stays genuinely
 *    open only.
 * 5. UX-2 authority guard: every frontier candidate that reaches compile is
 *    open by construction (the engine strips committed ids when a frontier
 *    lands). Such a candidate must survive compile honestly: it is projected
 *    into Remaining Uncertainty, expert defaults covering its topic are
 *    explicitly marked overridable, and a working theory that names a
 *    conflict in prose while NO conflict candidate was registered gains a
 *    deterministic open-decision entry — the C091-class "closed the fork in
 *    the theory" evasion cannot make the fork disappear silently.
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

function isSingleCjk(token: string): boolean {
  return token.length === 1 && /[\u4e00-\u9fff]/.test(token);
}

/**
 * Sliding-window bigrams over contiguous CJK runs ("中文界面" → 中文/文界/界面).
 * Authority matching requires one of these rather than a lone shared hanzi —
 * nearly every Chinese sentence shares some single character with any other
 * ("的/是/用"), which let model-inferred requirements pass as user-confirmed.
 */
export function cjkBigrams(text: string): string[] {
  const bigrams: string[] = [];
  for (const run of text.match(/[\u4e00-\u9fff]+/g) ?? []) {
    for (let i = 1; i < run.length; i++) bigrams.push(run.slice(i - 1, i + 1));
  }
  return bigrams;
}

function tokenSet(text: string): Set<string> {
  return new Set(tokenize(text));
}

function cjkBigramSet(text: string): Set<string> {
  return new Set(cjkBigrams(text));
}

/**
 * Informative overlap between two texts: a shared latin informative token, a
 * shared CJK bigram, or a shared digit run ("1br" vs "1-bedroom" lexically
 * diverge but carry the same user fact). A single shared hanzi does NOT count
 * (authority gate; dedup still uses the looser tokenize-based sets on purpose).
 */
export function sharesInformativeToken(a: string, b: string): boolean {
  const sa = tokenSet(a);
  const sb = tokenSet(b);
  for (const token of sa) {
    if (!isSingleCjk(token) && sb.has(token)) return true;
  }
  for (const digits of digitRuns(a)) {
    if (digitRuns(b).has(digits)) return true;
  }
  const ga = cjkBigramSet(a);
  if (ga.size === 0) return false;
  const gb = cjkBigramSet(b);
  for (const gram of ga) if (gb.has(gram)) return true;
  return false;
}

/** Digit runs ("1br under $1800" → {"1","1800"}): strong user-fact anchors. */
function digitRuns(text: string): Set<string> {
  return new Set(text.match(/\d+/g) ?? []);
}

/**
 * Lenient traceability: an item counts as traceable when it shares at least
 * one informative token (latin word or CJK bigram — a lone shared hanzi is
 * not enough) with any user-established content. Undecidable items (no tokens
 * at all) are kept rather than demoted. False negatives only cost a demotion
 * into the marked `expertDefaults` list — never silent data loss.
 */
export function isTraceable(item: string, sources: string[]): boolean {
  const tokens = tokenize(item);
  if (tokens.length === 0) return true;
  return sources.some((source) => sharesInformativeToken(item, source));
}

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------------------
// AUQ-2: commit-backed provenance (deterministic, engine-verified)
// ---------------------------------------------------------------------------

/** Tokens that put what FOLLOWS them under negation inside one answer. */
const NEGATION_TOKENS = new Set([
  "no", "not", "never", "nor", "none", "nothing", "neither", "don't", "dont",
  "cannot", "can't", "without", "avoid", "prohibited", "forbidden", "excluded",
]);

/** How many following informative tokens a negation cue scopes over. */
const NEGATION_SCOPE = 3;

/**
 * Tokens of `text` that sit inside a negation scope ("do not upload study
 * data" negates upload/study/data; the topic words around the choice stay
 * out). Deliberately shallow — a polarity signal, not a parse.
 */
export function negatedTokens(text: string): Set<string> {
  const negated = new Set<string>();
  let scope = 0;
  for (const token of tokenize(text)) {
    if (NEGATION_TOKENS.has(token)) {
      scope = NEGATION_SCOPE;
      continue;
    }
    if (scope > 0) {
      negated.add(token);
      scope -= 1;
    }
  }
  return negated;
}

/** How many of `source`'s tokens are covered by `target` (inflection-tolerant). */
function countCovered(source: Set<string>, target: Set<string>): number {
  let count = 0;
  for (const token of source) if (tokenCovered(token, target)) count += 1;
  return count;
}

/**
 * Everything reconcile may know about one committed decision. The TOPIC is
 * the decision/question framing (shared by every competing direction); the
 * CHOICE splits into what the user positively picked and the vocabulary their
 * own answer explicitly negated — a reversal shares the negated words and
 * none of the positive ones.
 */
export interface CommitGuard {
  topic: Set<string>;
  choicePositive: Set<string>;
  choiceNegated: Set<string>;
}

export function buildCommitGuard(commit: DecisionCommit): CommitGuard {
  const choice = tokenSet(
    [commit.answer.text, commit.answer.optionLabel ?? "", commit.answer.optionDescription ?? ""].join(
      " ",
    ),
  );
  const choiceNegated = negatedTokens(commit.answer.text);
  return {
    topic: tokenSet([commit.decisionText ?? "", commit.questionText].join(" ")),
    choiceNegated,
    choicePositive: new Set([...choice].filter((token) => !choiceNegated.has(token))),
  };
}

/**
 * True when `item` is anchored to user-established content through tokens
 * that are NEITHER the commit topic NOR the vocabulary the user's answer
 * negated — i.e. it has independent grounding beyond merely echoing the
 * answered decision (the negated phrase itself is not independent evidence of
 * anything). A genuinely user-sourced requirement that merely shares a topic
 * word with a question stays user-confirmed; only items whose everything
 * hangs on the commit topic (and nothing on the user's actual choice) lose
 * confirmed provenance.
 */
function independentlyGroundedOutsideTopic(
  itemTokens: Set<string>,
  topic: Set<string>,
  negated: Set<string>,
  userContent: string[],
): boolean {
  const outside = [...itemTokens].filter(
    (token) => !tokenCovered(token, topic) && !tokenCovered(token, negated),
  );
  const outsideDigits = new Set(
    [...itemTokens].flatMap((token) => [...token.match(/\d+/g) ?? []]).filter(
      // A digit that only echoes the commit's own framing is not grounding.
      (digits) => !tokenCovered(digits, topic) && !tokenCovered(digits, negated),
    ),
  );
  if (outside.length === 0 && outsideDigits.size === 0) return false;
  return userContent.some((source) => {
    const set = tokenSet(source);
    const sourceDigits = digitRuns(source);
    if ([...outsideDigits].some((digits) => sourceDigits.has(digits))) return true;
    return outside.some((token) => tokenCovered(token, set));
  });
}

/**
 * A candidate item rides AGAINST a committed decision when it echoes the
 * decision's topic, shares zero vocabulary with what the user positively
 * chose, and has no independent grounding in the user's other evidence — the
 * user just answered exactly this topic, so such an item is unsupported as
 * user-confirmed. When it ALSO uses words the user's answer itself negated,
 * it is not merely unsupported but an inversion ("do not upload" → "upload …").
 */
export function isCommitUnsupported(
  item: string,
  guard: CommitGuard,
  userContent: string[],
): boolean {
  const tokens = tokenSet(item);
  if (tokens.size === 0) return false;
  if (countCovered(tokens, guard.topic) < 1) return false;
  if (countCovered(tokens, guard.choicePositive) > 0) return false;
  return !independentlyGroundedOutsideTopic(tokens, guard.topic, guard.choiceNegated, userContent);
}

export function isCommitReversal(item: string, guard: CommitGuard, userContent: string[]): boolean {
  return isCommitUnsupported(item, guard, userContent) && countCovered(tokenSet(item), guard.choiceNegated) >= 1;
}

/**
 * The user-confirmed decisions-section text for one commit: the user's own
 * answer (which embeds the selected option's wording), prefixed with the
 * decision framing when that adds information. Built only from engine-verified
 * record fields — never from model output.
 */
export function commitConfirmedItem(commit: DecisionCommit): string {
  const answer = commit.answer.text.trim();
  const decision = (commit.decisionText ?? commit.questionText).trim();
  if (!decision || normalizeText(answer).includes(normalizeText(decision))) return answer;
  return `${decision} — ${answer}`;
}

/** Rationale for candidates demoted for riding against a committed decision. */
const COMMIT_UNSUPPORTED_RATIONALE =
  "Not supported by your committed decision on this topic — verify before treating it as a requirement.";

/**
 * UX-2 attribution contract (minimal, wire-level): the compile model may mark
 * each normative item with its authority at the source. "[derived]" flags
 * content that depends on Prompter's inference or on its resolution of a
 * fork the user never decided — the engine DEMOTES those deterministically,
 * because self-reported provenance must never upgrade itself into user
 * authority. "[user]" claims full user grounding and is verified by the
 * normal strict traceability gate like any unmarked item.
 */
const DERIVED_MARKER = /^\s*\[(derived|prompter|inferred|inference|interpretation)\]\s*/i;
const USER_MARKER = /^\s*\[(user|user-confirmed|confirmed)\]\s*/i;

const DERIVED_DEMOTION_RATIONALE =
  "Marked by the compiler as depending on Prompter's own inference or on a decision you have not made — verify before treating it as a requirement.";

export function stripAuthorityMarker(item: string): {
  statement: string;
  derived: boolean;
  userClaimed: boolean;
} {
  const derived = DERIVED_MARKER.test(item);
  const userClaimed = !derived && USER_MARKER.test(item);
  return { statement: item.replace(derived ? DERIVED_MARKER : USER_MARKER, "").trim(), derived, userClaimed };
}

/**
 * Applies the authority markers + commit guards to one candidate
 * user-confirmed section. Reversals are dropped outright (presenting a
 * reversed user decision as a "Prompter recommendation" would launder it);
 * self-marked [derived] items and merely unsupported items are demoted with
 * a conflict-aware rationale, so nothing silently disappears.
 */
function applyAuthorityGuards(
  candidateItems: string[],
  guards: CommitGuard[],
  userContent: string[],
  demoted: ExpertDefault[],
): string[] {
  const kept: string[] = [];
  for (const raw of candidateItems) {
    const { statement, derived } = stripAuthorityMarker(raw);
    if (derived) {
      demoted.push({ statement, rationale: DERIVED_DEMOTION_RATIONALE });
      continue;
    }
    if (guards.some((guard) => isCommitReversal(statement, guard, userContent))) continue;
    if (guards.some((guard) => isCommitUnsupported(statement, guard, userContent))) {
      demoted.push({ statement, rationale: COMMIT_UNSUPPORTED_RATIONALE });
      continue;
    }
    kept.push(statement);
  }
  return kept;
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

/**
 * Strict user evidence: the only sources that can make an item
 * "user-confirmed". The original idea verbatim plus what the user actually
 * answered (typed text and the option wording they saw and picked). Prompter-
 * authored question framing, the working theory, frontier candidates, and the
 * model-maintained IntentState are deliberately NOT evidence.
 */
function strictUserEvidence(
  originalIdea: string | null | undefined,
  history: AnswerRecord[] | undefined,
): string[] {
  return [
    originalIdea ?? "",
    ...(history ?? []).flatMap((entry) => [
      entry.answer.text,
      entry.answer.optionLabel ?? "",
      entry.answer.optionDescription ?? "",
    ]),
  ].filter((s) => s.trim().length > 0);
}

/** Rationale suffix marking a default that applies to a still-open decision. */
const OPEN_DEFAULT_MARKER =
  "Open decision — you have not chosen this; it is Prompter's default and overridable.";

/**
 * UX-2 backstop for the C091-class evasion: a working theory that NAMES a
 * conflict in prose ("核心矛盾是…", "trade-off between…") while no conflict
 * candidate was registered. The model dissolved the fork before it could
 * reach the frontier, so the normal projection has nothing to protect — this
 * re-opens it deterministically as an honest Remaining-Uncertainty entry.
 */
const THEORY_CONFLICT_PATTERN =
  /(矛盾|冲突|互斥|难以兼得|无法同时|两难|trade-?off|mutually exclusive|incompatible|cannot both|can't both)/i;

/** Every theory sentence that names a conflict (in order of appearance). */
export function theoryConflictSentences(workingTheory: string): string[] {
  return workingTheory
    .split(/[。.!?；;\n]/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0 && THEORY_CONFLICT_PATTERN.test(sentence));
}

export function theoryConflictSentence(workingTheory: string): string | null {
  const first = theoryConflictSentences(workingTheory)[0];
  if (!first) return null;
  return first.length > 140 ? `${first.slice(0, 140).trimEnd()}…` : first;
}

export function reconcileArtifact(
  candidate: AgentReadyArtifact,
  intent: IntentState,
  originalIdea?: string | null,
  understanding?: UnderstandingState | null,
  history?: AnswerRecord[],
): AgentReadyArtifact {
  // v0.15 authority guard: provenance evidence is ONLY what the user actually
  // supplied (original idea) or answered (engine-verified history). Intent
  // fields are model-maintained summaries — they may re-enter the artifact
  // verbatim below, but only item-by-item through the same strict gate any
  // candidate must pass, and they never anchor another item's traceability.
  const userContent = strictUserEvidence(originalIdea, history);
  const isUserEstablished = (item: string) => isTraceable(item, userContent);

  // AUQ-2: commit guards derive ONLY from the active history's committed
  // decisions — Back-truncated turns and pre-commit legacy records simply
  // yield no guards, which keeps the legacy reconcile path byte-identical.
  const commits = committedDecisions(history ?? []);
  const guards = commits.map(buildCommitGuard);

  const demoted: ExpertDefault[] = [];

  // Restore intent entries ONLY when they independently trace to strict user
  // evidence. An intent requirement the analyze/update model inferred from
  // nothing the user said (C093 "无需人工干预", inferred Chinese UI, watering
  // rhythm) can no longer be re-injected as user-confirmed.
  const restoreGated = (items: string[]) => items.filter(isUserEstablished);

  const requirements = mergeTraceable(
    applyAuthorityGuards(candidate.requirements, guards, userContent, demoted),
    restoreGated(intent.requirements),
    userContent,
    demoted,
  );
  const constraints = mergeTraceable(
    applyAuthorityGuards(candidate.constraints, guards, userContent, demoted),
    restoreGated(intent.constraints),
    userContent,
    demoted,
  );
  // Committed decisions are authoritative regardless of what the candidate
  // preserved: each commit's user-confirmed item is appended directly (the
  // near-paraphrase dedup collapses a faithful candidate rephrase onto it),
  // so a commit never depends on the lexical traceability gate.
  const decisions = dedupeNear([
    ...mergeTraceable(
      applyAuthorityGuards(candidate.decisions, guards, userContent, demoted),
      restoreGated(intent.decisions),
      userContent,
      demoted,
    ),
    ...commits.map(commitConfirmedItem),
  ]);
  const acceptanceCriteria = mergeTraceable(
    applyAuthorityGuards(candidate.acceptanceCriteria, guards, userContent, demoted),
    restoreGated(intent.acceptanceCriteria),
    userContent,
    demoted,
  );

  const candidateDefaults = dedupeExpertDefaults([...demoted, ...candidate.expertDefaults]);

  // UX-2: every frontier candidate reaching compile is open by construction —
  // the engine strips committed decisionIds when a frontier lands, and the
  // filter below is belt-and-suspenders. An open candidate must survive
  // compile honestly: keep it in Remaining Uncertainty (projection below) and
  // mark every expert default that applies to its topic as Prompter's
  // overridable choice, never as a settled resolution.
  const openCandidates = (understanding?.decisionFrontier ?? []).filter(
    (item) => !commits.some((commit) => commit.decisionId === item.id),
  );
  const expertDefaults = candidateDefaults.map((entry) => {
    const applies = openCandidates.some((item) => sharesInformativeToken(entry.statement, item.decision));
    if (applies && !entry.rationale.includes(OPEN_DEFAULT_MARKER)) {
      return { ...entry, rationale: `${entry.rationale} ${OPEN_DEFAULT_MARKER}` };
    }
    return entry;
  });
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
  // confirmed sections already settle. AUQ-3.4: a conflict-class candidate
  // (confirmed intent vs known fact) is projected with its conflict stated, so
  // the downstream agent can never read the confirmed side as an
  // unconditionally executable instruction without seeing the flag.
  const confirmedTokens = new Set(
    [...requirements, ...constraints, ...decisions, ...acceptanceCriteria].flatMap(
      (item) => tokenize(item),
    ),
  );
  const projectedOpen = openCandidates.map((item) =>
    item.conflictWithConfirmed?.trim()
      ? `${item.decision} — unresolved conflict: ${item.conflictWithConfirmed.trim()}`
      : item.decision,
  );
  const unresolvedItems = dedupeNear([
    ...intent.unresolvedQuestions,
    ...projectedOpen,
    ...candidate.unresolvedItems,
  ]).filter((item) => !isContradictedByConfirmed(item, confirmedTokens));

  // UX-2 backstop: the theory named a conflict but the frontier holds no
  // conflict candidate — the fork was dissolved in prose. Append the honest
  // open-decision entry AFTER the confirmed-contradiction filter: its purpose
  // is to stay visible even though the compiled sections echo the theory.
  const conflictSentence = workingTheory
    ? theoryConflictSentence(workingTheory)
    : null;
  const theoryNamesConflict = conflictSentence !== null;
  const conflictCandidateRegistered = (understanding?.decisionFrontier ?? []).some(
    (item) => item.conflictWithConfirmed?.trim(),
  );
  if (theoryNamesConflict && !conflictCandidateRegistered) {
    unresolvedItems.push(
      `Working understanding names an unresolved conflict — "${conflictSentence}" — the compiled resolution is Prompter's recommendation; the user has not chosen a side.`,
    );
  }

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
