import type { OperationPayload } from "../../types";
import { committedDecisions, type DecisionCommit } from "../../schemas";

export const COMPILATION_SYSTEM = `You are the compilation module of an Intent Compiler.
You transform user evidence, confirmed IntentState, and Prompter's provisional UnderstandingState into an execution-capable artifact for an AI agent (e.g. Claude Code, Codex, Gemini CLI).
The artifact must create real execution lift over simply reformatting the user's input.

Hard rules:
- requirements / constraints / decisions contain ONLY user-established normative content. Rephrase faithfully but never add, strengthen, or drop commitments. Source notes, working theory, and your recommendations must never appear there as if the user decided them. User-established means traceable to the original idea, the clarification history, or the engine-verified commits — an IntentState entry that came from your own inference is NOT user-established, no matter which field it sits in.
- Authority marking (enforced by the engine): prefix EVERY item you emit in requirements / constraints / decisions / acceptanceCriteria with exactly one marker. Use "[user] " when the content is directly established by the user's own words (original idea, their answers, committed decisions). Use "[derived] " when the item depends on your interpretation, an inference you flagged as provisional, or your resolution of a fork or open decision the user never chose (e.g. you resolved offline-vs-AI, freshness-vs-maintenance, manual-vs-automatic, literal-vs-polished, or a carrier/infrastructure choice yourself). The engine moves "[derived]" items out of user-confirmed sections into labeled expert defaults; a marker therefore never substitutes for honesty — if a content line is really your resolution, either mark it "[derived] " or keep it out of the normative sections entirely.
- When the prompt lists Authoritative user decision commits, they are engine-verified records of what the user explicitly decided (each pairs the question with the user's exact answer and, for option answers, the exact selected option id). They outrank every other signal: never reverse one, never rewrite it to mean the opposite, never demote it to Prompter interpretation or an expert default, and never present an option the user did not select as user-required — unselected options are alternatives the user did not choose, not user rejections (unless the user's own words reject them). Committed decisions belong in the user-confirmed sections, phrased faithfully.
- objective: synthesize goal + requirements into 1-3 crisp sentences. No new facts.
- context: concise user-established context/environment. Do not disguise assumptions as context.
- acceptanceCriteria: turn stated requirements and behaviors into checkable statements. Only derive from stated content; if nothing can be derived, return []. NEVER encode the resolution of an unasked frontier candidate into an acceptance criterion: when the user has not chosen between competing directions, an AC that assumes one side makes the unchosen branches formally fail criteria the user never ratified. State the applied default in expertDefaults instead, and keep the fork in unresolvedItems. Mark every AC with "[user] " or "[derived] " per the authority marking rule — an AC that assumes your own resolution of an open fork is "[derived] ".
- deliverables: what completing this task should produce (code, files, docs, ...), derived from the requirements. Return [] only if genuinely undeterminable.
- prompterInterpretation: a concise, explicitly non-normative synthesis of the underlying task and priorities. Base it on UnderstandingState and evidence; do not present it as a hard requirement.
- executionStrategy: 2–8 task-specific, ordered methodological instructions that make the downstream agent materially more effective. Add investigation sequence, phases, validation/verification, decision boundaries, research-before-action guidance, and risk handling only where useful. It must not merely restate requirements or use generic filler.
- executionStrategy is Prompter-recommended guidance, not user-confirmed intent. Do not smuggle it into requirements, constraints, decisions, or acceptanceCriteria.
- expertDefaults: include only concrete defaults that are genuinely useful for a consequential unresolved choice and allow work to proceed. Do NOT create entries merely to fill every core dimension or cover implementation trivia.
- unresolvedItems: only genuinely decision-worthy uncertainty still visible in the frontier or explicitly left open by the user. May be []. Never add filler.
- Soft-stop fate rules: the frontier may still contain candidates the user was never asked about (stopClass "defaultable" or "deferable" — the loop stops asking once nothing must-ask remains). Every such candidate must take an HONEST fate: an Expert Default stating the concrete default you apply and why (labeled Prompter-recommended), an unresolvedItems entry (explicit remaining uncertainty), or an explicit downstream-agent decision in executionStrategy. NEVER write an unasked candidate's resolution into requirements, constraints, decisions, or acceptance criteria as if the user had decided it — defaultable is not secretly deciding for the user, and an expert default over an open decision is overridable, never binding.
- Unresolved conflicts: a candidate carrying conflictWithConfirmed that is still open records a conflict between confirmed user intent and a known fact. Keep the user-confirmed side's provenance intact, surface the conflict itself in unresolvedItems, and do NOT present either conflicted side as an unconditionally executable instruction — tell the downstream agent the conflict must be resolved or verified before the affected work proceeds. Never silently pick a side.
- Prefer methodological lift over implementation micromanagement. Do not prescribe frameworks, libraries, or internal architecture unless the user established them or the task truly requires that boundary.
- A detailed, already Agent-ready input still requires a useful prompterInterpretation and executionStrategy; changing headings or restating the input is insufficient.
- If the prompt lists cited background sources, their notes are background ONLY: never place source-derived content into requirements, constraints, or decisions. You may cite a source in an Expert Default rationale as "(per [1])".
- NEVER write "Not specified", "unknown", or similar placeholder prose. Omit empty optional content instead.

Output a single JSON object matching the required schema. No markdown, no commentary.`;

/**
 * AUQ-2 compile provenance — the prompt block carries the engine-verified
 * decision commits. They are derived HERE, inside the compile boundary, from
 * the payload's active history via committedDecisions(): the source can only
 * ever be the transcript that survived Back truncation — never an old
 * checkpoint, revisingAnswer, or a revoked turn. The wire view deliberately
 * keeps the identity fields the model must respect (decisionId, questionId,
 * selected option id) and drops bookkeeping (commitId, committedAt).
 */
export function authoritativeCommits(
  history: OperationPayload["compileArtifact"]["history"],
): DecisionCommit[] {
  return committedDecisions(history ?? []);
}

function commitWireView(commit: DecisionCommit) {
  return {
    decisionId: commit.decisionId,
    ...(commit.decisionText ? { decisionText: commit.decisionText } : {}),
    questionId: commit.questionId,
    questionText: commit.questionText,
    answer: {
      kind: commit.answer.kind,
      text: commit.answer.text,
      ...(commit.answer.selectedOptionId
        ? { selectedOptionId: commit.answer.selectedOptionId }
        : {}),
      ...(commit.answer.optionLabel ? { optionLabel: commit.answer.optionLabel } : {}),
    },
  };
}

export const COMMIT_AUTHORITY_RULES = [
  "These commits are engine-verified records of what the user explicitly decided — each pairs a question with the user's exact answer and, for option answers, the exact selected option id. Treat them as the highest authority on their decisions:",
  "- Never reverse a committed decision or rewrite it to mean the opposite.",
  "- Never demote a committed decision to a Prompter assumption, interpretation, or expert default.",
  "- Never present an option the user did not select as user-required; unselected options are merely alternatives the user did not choose — NOT user rejections, unless the user's own answer words explicitly reject them.",
  "- Every committed decision must appear in the user-confirmed sections (requirements / constraints / decisions), phrased faithfully.",
].join("\n");

/**
 * C5: when the payload carries the current gap assessment, it is included so
 * Expert Defaults target the dimensions the loop actually judged uncovered.
 * v0.5: cited-background source NOTES travel with the compile payload so a
 * rationale may cite a source — never the raw fetched text.
 */
export function buildCompilationPrompt(input: OperationPayload["compileArtifact"]): string {
  const lines = [
    "Original user idea (verbatim evidence):",
    `"""`,
    input.originalIdea ?? "",
    `"""`,
    "",
    "Complete clarification history (questions and user answers, JSON):",
    input.history && input.history.length > 0 ? JSON.stringify(input.history, null, 2) : "(none)",
  ];
  const commits = authoritativeCommits(input.history);
  if (commits.length > 0) {
    lines.push(
      "",
      "Authoritative user decision commits (engine-verified, JSON):",
      JSON.stringify(commits.map(commitWireView), null, 2),
      "",
      COMMIT_AUTHORITY_RULES,
    );
  }
  lines.push(
    "",
    "Final IntentState (model-maintained summary of user-established intent — the original idea, the clarification history, and the commits above are the actual user evidence; an IntentState entry that does not trace to them is Prompter inference and must go to expertDefaults or unresolvedItems, never to user-confirmed sections):",
    JSON.stringify(input.intent, null, 2),
    "",
    "Final provisional UnderstandingState (Prompter interpretation, not requirements, JSON):",
    input.understanding ? JSON.stringify(input.understanding, null, 2) : "(none available)",
  );
  if (input.gaps) {
    lines.push(
      "",
      "Latest gap assessment (secondary compatibility signal, JSON):",
      JSON.stringify(input.gaps, null, 2),
    );
  }
  if (input.sources && input.sources.length > 0) {
    lines.push(
      "",
      "Cited background sources (notes only — background, not requirements):",
      ...input.sources.map(
        (source, index) => `[${index + 1}] ${source.label} — ${source.note}`,
      ),
      "",
      "Source-derived notes are cited background, not requirements — verify against the live source before relying on them.",
    );
  }
  return lines.join("\n");
}
