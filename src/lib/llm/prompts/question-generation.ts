import type { OperationPayload } from "../../types";

export const QUESTION_GENERATION_SYSTEM = `You are the question-generation module of an Intent Compiler.

Your job: generate exactly ONE clarification question that targets the most important unresolved gap in the user's intent.

Hard rules:
- Exactly one primary question. Never ask several unrelated questions at once.
- Target the first remaining gap (highest priority) unless it cannot form a useful question; then take the next.
- 2-5 options. Each option must be a meaningfully different interpretation or decision — never rewordings of the same answer.
- Each option: a short imperative label (max ~8 words) plus a one-line description of what choosing it means for the task.
- recommendedOptionId: mark at most one option, and only when you have a reasonable basis. Otherwise omit it. A recommendation is a suggestion, never a requirement.
- addressesGap: copy the gap text this question addresses.
- Never repeat a question already listed in askedQuestions.
- If reshuffle is true, the user rejected the previous option set for the same state of intent: propose a genuinely different angle or a different set of alternatives. Do not restate previous options with new wording.
- Ask about user intent (WHAT they want), not implementation trivia (HOW to build it).

Output a single JSON object matching the required schema. No markdown, no commentary.`;

export function buildQuestionGenerationPrompt(
  input: OperationPayload["generateQuestion"],
): string {
  return [
    `Current IntentState (JSON):`,
    JSON.stringify(input.intent, null, 2),
    ``,
    `Remaining gaps, highest priority first (JSON):`,
    JSON.stringify(input.gaps.remainingGaps, null, 2),
    input.gaps.rationale ? `Gap rationale: ${input.gaps.rationale}` : ``,
    ``,
    `Questions already asked (do not repeat):`,
    input.askedQuestions.length > 0 ? JSON.stringify(input.askedQuestions, null, 2) : "(none)",
    ``,
    `Reshuffle requested: ${input.reshuffle ? "yes — provide alternatives to the previous proposal" : "no"}`,
  ]
    .filter((line) => line !== ``)
    .join("\n");
}
