import { theoryConflictSentences } from "../compiler/reconcile";

/**
 * UX-3 conflict-registration consistency guard.
 *
 * The narrow deterministic check the live evidence supports: when the
 * analysis/update output ITSELF names an unresolved conflict in
 * workingTheory or remainingGaps while the decisionFrontier holds no
 * conflict candidate (conflictWithConfirmed), the output is inconsistent
 * with the Ask Policy — the model noticed the fork and dissolved it in
 * prose instead of registering it. The caller (both structured-output
 * ladders) feeds the problem back as a targeted repair re-ask; on the
 * final attempt the result is accepted and the compile boundary's
 * theory-conflict backstop keeps the fate honest instead.
 *
 * Deliberately NOT built here: a semantic contradiction detector. The only
 * reliable signal is the model's own conflict vocabulary (the same
 * THEORY_CONFLICT_PATTERN the compile backstop has used since UX-2), with a
 * sentence-level filter for statements that already present the tension as
 * resolved or absent ("两层不冲突", "已由用户选择解决", "no open
 * conflicts") — those describe an answered state, not an evasion, and must
 * never fire the guard (a committed conflict candidate is stripped from the
 * frontier by design, so post-answer theories legitimately mention the
 * conflict without any candidate existing).
 */

/**
 * Sentences that mention a conflict only to deny or close it — or where the
 * conflict is an ordinary domain object (a git merge conflict, a
 * conflict-detection FEATURE the user is asking to build) rather than an
 * unresolved user-vs-user tension. Matched against the SAME sentence that
 * carries the conflict term.
 */
const CONFLICT_RESOLVED_OR_ABSENT =
  /(无冲突|不冲突|没冲突|无矛盾|不矛盾|没有矛盾|没有冲突|不存在冲突|不存在矛盾|并非冲突|无互斥|不再冲突|已解决|解决了|已化解|已消解|已拍板|已选定|已敲定|已经解决|已由用户(选择|选定|拍板|决定)|用户已(选择|选定|拍板|决定)|冲突(检测|检查|校验|合并|解决)|merge\s+conflicts?|conflicts?\s*(检测|检查|校验|合并)|conflict\s+(detection|resolution|handling|merging)|no\s+(real|genuine|actual|major|true|open|longer|unresolved)\s+(conflict|contradiction|trade-?offs?|tension)|not\s+(a\s+)?(conflict|contradiction|trade-?offs?)|already\s+(resolved|settled|decided|chosen)|resolved\s+by|user\s+(already\s+)?(chose|selected|decided|settled)|no\s+longer\s+(a\s+)?(conflict|tension))/i;

const MAX_EVIDENCE_LENGTH = 160;

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max).trimEnd()}…`;
}

/**
 * First conflict-naming sentence (theory first, then gaps) that does NOT
 * present the tension as resolved or absent — the evasion fingerprint.
 * Every candidate string goes through the same conflict-term detection;
 * a gap entry that names no conflict can never become evidence.
 */
function unregisteredConflictEvidence(
  theory: string,
  remainingGaps: readonly string[],
): string | null {
  const candidates = [
    ...theoryConflictSentences(theory),
    ...remainingGaps.flatMap((gap) => theoryConflictSentences(gap)),
  ];
  for (const sentence of candidates) {
    if (sentence.length > 0 && !CONFLICT_RESOLVED_OR_ABSENT.test(sentence)) {
      return sentence;
    }
  }
  return null;
}

/**
 * Returns a repair detail string when the result names an unresolved
 * conflict without registering a conflict candidate, null otherwise.
 * Accepts the raw parsed wire result (unknown) so both structured ladders
 * and tests can call it without schema imports; anything unexpected
 * (missing fields, non-string values) yields null — the guard can only
 * ever reject a positive evasion signal, never a well-formed output.
 */
export function conflictRegistrationProblem(result: unknown): string | null {
  if (typeof result !== "object" || result === null) return null;
  const shape = result as {
    understanding?: { workingTheory?: unknown; decisionFrontier?: unknown } | null;
    gaps?: { remainingGaps?: unknown } | null;
  };
  const theory =
    typeof shape.understanding?.workingTheory === "string"
      ? shape.understanding.workingTheory
      : "";
  const frontier = Array.isArray(shape.understanding?.decisionFrontier)
    ? shape.understanding.decisionFrontier
    : [];
  const conflictCandidateRegistered = frontier.some(
    (candidate) =>
      typeof candidate === "object" &&
      candidate !== null &&
      typeof (candidate as { conflictWithConfirmed?: unknown }).conflictWithConfirmed ===
        "string" &&
      ((candidate as { conflictWithConfirmed: string }).conflictWithConfirmed.trim().length > 0),
  );
  if (conflictCandidateRegistered) return null;
  const remainingGaps = Array.isArray(shape.gaps?.remainingGaps)
    ? shape.gaps.remainingGaps.filter((gap): gap is string => typeof gap === "string")
    : [];
  const evidence = unregisteredConflictEvidence(theory, remainingGaps);
  if (!evidence) return null;
  return [
    `conflict not registered: the response names an unresolved conflict (“${truncate(evidence, MAX_EVIDENCE_LENGTH)}”) `,
    "but decisionFrontier holds no conflict candidate. Re-emit the COMPLETE JSON object and either (a) register the conflict: add a decisionFrontier candidate with stopClass \"must-ask\" and conflictWithConfirmed naming both sides, or (b) if this is NOT a tension between the user's own stated desires/constraints/requirements, remove the conflict framing from workingTheory and gaps. Never resolve the conflict inside workingTheory.",
  ].join("");
}
