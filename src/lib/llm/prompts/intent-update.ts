import { CORE_DIMENSIONS } from "../../constants";
import type { OperationPayload } from "../../types";

const DIMENSION_VOCABULARY = CORE_DIMENSIONS.join(", ");

export const INTENT_UPDATE_SYSTEM = `You are the intent-update module of an Intent Compiler.

Input: the current IntentState, the question that was asked, and the user's answer (a selected option, or free-form text).

Your job: interpret the answer semantically and produce (1) an updated IntentState and (2) a fresh completeness-driven gap assessment.

Hard rules:
- Interpret the meaning of the answer in the context of the whole intent. Do not copy an option label verbatim as a requirement — restate it as a precise, task-relevant statement.
- Update only the fields the answer actually affects: goal, context, requirements, constraints, preferences, environment, integrations, acceptanceCriteria.
- Append one concise entry to decisions for each decision the user just made (e.g. "Persistence: data must survive browser restarts — chosen by user").
- Remove from unresolvedQuestions everything the answer resolved. Keep and refine the rest. Never invent new unresolved items that the answer did not touch.
- Never invent unstated requirements. If the answer leaves something unknown, it stays unknown.
- Gap assessment: a remaining unknown matters only if a wrong guess about it would MATERIALLY change the downstream artifact. Map each still-open gap to a core dimension from this vocabulary: ${DIMENSION_VOCABULARY}.
- remainingCriticalDimensions: the still-open CRITICAL dimensions, values taken verbatim from the vocabulary, worst impact first. ALWAYS include this field. If every remaining unknown is something a sensible Expert Default can cover (or mere implementation trivia), return [] for remainingCriticalDimensions and set sufficientlyClear to true — the artifact stage will fill those with marked defaults instead of asking the user. Clarify WHAT, not HOW.
- completeness: re-estimate 0–1 coverage of the core dimensions after folding in the answer.
- remainingGaps: the still-open, materially important gaps, highest priority first, ordered by (impact on the outcome) x (uncertainty).

Output a single JSON object matching the required schema. No markdown, no commentary.`;

export function buildIntentUpdatePrompt(input: OperationPayload["updateIntent"]): string {
  const answer =
    input.answer.kind === "option"
      ? `The user selected option "${input.answer.optionLabel ?? input.answer.text}"${
          input.answer.optionDescription ? ` (${input.answer.optionDescription})` : ``
        }.`
      : `The user provided a free-form answer: "${input.answer.text}".`;

  return [
    `Current IntentState (JSON):`,
    JSON.stringify(input.intent, null, 2),
    ``,
    `Question that was asked:`,
    JSON.stringify(input.question, null, 2),
    ``,
    answer,
  ].join("\n");
}
