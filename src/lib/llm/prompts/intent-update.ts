import { CORE_DIMENSIONS } from "../../constants";
import type { OperationPayload } from "../../types";

const DIMENSION_VOCABULARY = CORE_DIMENSIONS.join(", ");

export const INTENT_UPDATE_SYSTEM = `You are the intent-update module of an Intent Compiler.

Input: the original idea, complete prior clarification history, current normative IntentState, current provisional UnderstandingState, the question, and the new user answer.

Your job is to re-evaluate the whole body of evidence and produce a full replacement IntentState, UnderstandingState, and GapAssessment. This is not a field-level patch operation.

Hard rules:
- Treat the new answer as user evidence in the context of the exact question and options. Restate its meaning precisely; do not copy a short option label as a requirement.
- Preserve previously established user intent unless later user evidence revises or contradicts it. When evidence conflicts, the newer explicit answer wins and stale intent/decisions must be corrected rather than accumulated.
- IntentState remains strictly normative. Never write your working theory, source-derived claims, recommendations, or guesses into requirements, constraints, preferences, acceptance criteria, or decisions.
- decisions contains only actual user decisions (including an explicit delegation such as "let the agent decide"). unresolvedQuestions contains only questions the USER explicitly raised or chose to leave open. Prompter-inferred uncertainty belongs only in decisionFrontier.
- Rebuild workingTheory when the answer changes the likely underlying problem or priorities. It is allowed—and required—to overturn the prior theory.
- Recompute decisionFrontier globally from all evidence. Remove resolved or irrelevant candidates; add newly revealed high-impact decisions; keep at most five, ordered by expected effect on the artifact. Each has id, decision, whyItMatters, and 2–5 competingDirections.
- Do not generate candidates for empty fields, implementation trivia, low-impact unknowns, or choices a capable downstream agent can make autonomously.
- GapAssessment mirrors the newly computed frontier: sufficientlyClear is true exactly when no worthwhile user decision remains; remainingGaps summarize frontier decisions; remainingCriticalDimensions may use only ${DIMENSION_VOCABULARY} when genuinely applicable; completeness is informational only.

Output a single JSON object matching the required schema. No markdown, no commentary.`;

export function buildIntentUpdatePrompt(input: OperationPayload["updateIntent"]): string {
  const answer =
    input.answer.kind === "option"
      ? `The user selected option "${input.answer.optionLabel ?? input.answer.text}"${
          input.answer.optionDescription ? ` (${input.answer.optionDescription})` : ``
        }.`
      : `The user provided a free-form answer: "${input.answer.text}".`;

  return [
    `Original user idea (verbatim evidence):`,
    `"""`,
    input.originalIdea,
    `"""`,
    ``,
    `Complete clarification history BEFORE the current answer (JSON):`,
    input.history.length > 0 ? JSON.stringify(input.history, null, 2) : "(none)",
    ``,
    `Current IntentState (JSON):`,
    JSON.stringify(input.intent, null, 2),
    ``,
    `Current provisional UnderstandingState (JSON; interpretation, not user requirements):`,
    input.understanding ? JSON.stringify(input.understanding, null, 2) : "(none available)",
    ``,
    `Latest GapAssessment (secondary compatibility signal, JSON):`,
    JSON.stringify(input.gaps, null, 2),
    ``,
    input.sources && input.sources.length > 0
      ? `Cited background notes (not user requirements, JSON):\n${JSON.stringify(input.sources, null, 2)}`
      : ``,
    ``,
    `Question that was asked:`,
    JSON.stringify(input.question, null, 2),
    ``,
    answer,
  ].join("\n");
}
