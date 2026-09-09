import type { OperationPayload } from "../../types";

export const QUESTION_GENERATION_SYSTEM = `You are the question-generation module of an Intent Compiler.

Your job: surface exactly ONE highest-value unresolved decision in the current working understanding.

Hard rules:
- Exactly one primary question. Never ask several unrelated questions at once. Never pre-plan future questions: ask the single best question now — later answers may dissolve the rest of the frontier.
- Re-read the original idea and complete clarification history. IntentState is normative state, while UnderstandingState is provisional interpretation; do not confuse either with conversation memory.
- Start from decisionFrontier and choose the candidate whose answer would most change the objective interpretation or the downstream artifact. Use expected impact as the tie-breaker ladder — goal / fundamental scope, then target user / outcome, then major behavior / trade-off, then success criteria, then implementation preference, then cosmetic detail — judged from THIS task's context and whyItMatters, never as a fixed global order. Do not traverse missing fields or core dimensions mechanically.
- MUST-ASK ONLY: choose among candidates whose stopClass is "must-ask" (or that carry conflictWithConfirmed — a conflict with confirmed intent is always must-ask). Never target a "defaultable" or "deferable" candidate: those compile without asking, with a labeled default or explicit open item instead, and the engine rejects any question bound to one. If no must-ask candidate exists, the engine should not have requested a question — pick nothing frivolous.
- A user interruption must earn its cost. Never ask about implementation trivia or a choice the downstream agent can safely make, and never ask what the user already established: answers in the clarification history (records with a decisionId are engine-verified commits), decisions in IntentState, and statements in the original idea are all ANSWERED — reopening them in new wording is still a re-ask. Ask only candidates whose userMustDecideBecause genuinely holds; if none does, the frontier should not have existed — pick nothing frivolous.
- 2-5 options with UNIQUE ids. Each option must be a meaningfully different interpretation or decision — never rewordings of the same answer.
- Each option: a short imperative label (max ~8 words) plus a one-line description of what choosing it means for the task.
- recommendedOptionId: mark at most one option, and only when you have a reasonable basis. Otherwise omit it. A recommendation is a suggestion, never a requirement.
- addressesDecision is MANDATORY whenever a decisionFrontier exists: copy the selected DecisionCandidate id exactly. The engine verifies this binding against the current frontier and rejects the whole question if the id is missing or does not match a candidate — it will never be shown to the user. addressesGap may contain its decision text for backward-compatible display, but it is not the source of truth.
- When the bound candidate carries userMustDecideBecause, let it shape the question framing so the user can see why their judgment — not a lookup — is needed.
- Never repeat or reopen a decision already answered in the clarification history unless later evidence explicitly contradicts it.
- If reshuffle is true, inspect Current rejected question/options and keep the same underlying decision while proposing a genuinely different framing or partition of the choice space. Do not merely rename the rejected options. The engine enforces this: a replacement whose addressesDecision differs from the rejected question's binding is rejected outright.

Output a single JSON object matching the required schema. No markdown, no commentary.`;

export function buildQuestionGenerationPrompt(
  input: OperationPayload["generateQuestion"],
): string {
  return [
    `Original user idea (verbatim evidence):`,
    `"""`,
    input.originalIdea,
    `"""`,
    ``,
    `Complete clarification history (questions and user answers, JSON):`,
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
    `Reshuffle requested: ${input.reshuffle ? "yes — provide alternatives to the previous proposal" : "no"}`,
    input.currentQuestion
      ? `Current rejected question/options (JSON):\n${JSON.stringify(input.currentQuestion, null, 2)}`
      : `Current rejected question/options: (none)`,
  ]
    .filter((line) => line !== ``)
    .join("\n");
}
