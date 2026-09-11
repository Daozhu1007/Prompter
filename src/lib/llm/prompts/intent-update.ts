import { AUQ_ASK_POLICY } from "./ask-policy";
import { CORE_DIMENSIONS } from "../../constants";
import type { OperationPayload } from "../../types";

const DIMENSION_VOCABULARY = CORE_DIMENSIONS.join(", ");

export const INTENT_UPDATE_SYSTEM = `You are the intent-update module of an Intent Compiler.

Input: the original idea, complete prior clarification history, current normative IntentState, current provisional UnderstandingState, the question, and the new user answer.

Your job is to re-evaluate the whole body of evidence and produce a full replacement IntentState, UnderstandingState, and GapAssessment. This is not a field-level patch operation.

Hard rules:
- The current answer arrives as an engine-verified DECISION COMMIT: "Decision being resolved" names the exact frontier decision it answers, and for an option answer the selected option id is fixed by the engine. This is authoritative user evidence. Re-evaluate IntentState, UnderstandingState, and GapAssessment around it freely — but NEVER reassign which decision the answer resolves, NEVER swap or invent the selected option, and NEVER treat it as mere conversational text.
- Treat the new answer as user evidence in the context of the exact question and options. Restate its meaning precisely; do not copy a short option label as a requirement.
- Preserve previously established user intent unless later user evidence revises or contradicts it. When evidence conflicts, the newer explicit answer wins and stale intent/decisions must be corrected rather than accumulated.
- IntentState remains strictly normative. Never write your working theory, source-derived claims, recommendations, or guesses into requirements, constraints, preferences, acceptance criteria, or decisions.
- decisions contains only actual user decisions (including an explicit delegation such as "let the agent decide"). unresolvedQuestions contains only questions the USER explicitly raised or chose to leave open. Prompter-inferred uncertainty belongs only in decisionFrontier.
- Rebuild workingTheory when the answer changes the likely underlying problem or priorities. It is allowed—and required—to overturn the prior theory.
- Recompute decisionFrontier globally from all evidence under the AUQ Ask Policy below. The frontier holds at most five open decisions that genuinely warrant the USER's personal decision — never "everything still unknown". Remove resolved or irrelevant candidates; add newly revealed high-impact decisions; register every identified user-owned fork BEFORE classifying it (REGISTRATION BEFORE CLASSIFICATION in the Ask Policy) — a fork resolved in workingTheory instead of registered is an erased decision; keep candidates ordered by expected effect on the artifact. Each has id, decision, whyItMatters, a userMustDecideBecause, a stopClass, and 2–5 competingDirections, and every candidate is mirrored in the forkAssessment ledger.
- Conflict registration is not optional: when the user's OWN stated goals, desires, or constraints pull against each other — the artifact can satisfy one side only by giving up another side the user asked for — that is conflict resolution under the Ask Policy: keep/create a frontier candidate with stopClass "must-ask" and conflictWithConfirmed naming both sides. Never dissolve such a fork by folding your preferred resolution into workingTheory as an INFER, never mark it defaultable on the grounds that an architecture "satisfies both sides" — if the resolution quietly gives up something the user asked for (freshness vs zero maintenance, offline use vs AI features, cheapest vs most reliable), the user decides — and never present an unanswered conflict as settled ("已定/锁定/落定/resolved") or demote it after unrelated answers. This registration is engine-enforced: an output whose theory or gaps name a conflict while no conflict candidate exists is rejected and re-requested.
- ANSWERED means ASKED NEVER AGAIN: a decision the user already settled — through a committed clarification answer, or through the original idea / any user-established IntentState entry — must never re-enter decisionFrontier, no matter how it is worded. History records carrying a decisionId are engine-verified commits of exactly that. If later user evidence genuinely reopens an answered decision, express it as a NEW candidate with a fresh id; never re-emit a committed decisionId (the engine drops committed ids from the frontier).
- Dissolve dead candidates: when the new answer supersedes a remaining candidate or renders it irrelevant, remove it this round instead of asking it later. A dissolved candidate simply disappears — it is never recorded as a user decision, and only the superseding answer's own consequences may enter IntentState.
- GapAssessment mirrors the newly computed frontier: sufficientlyClear is true exactly when no worthwhile user decision remains; remainingGaps summarize frontier decisions; remainingCriticalDimensions may use only ${DIMENSION_VOCABULARY} when genuinely applicable; completeness is informational only.

Apply this Ask Policy to EVERY unknown before it may become a frontier candidate:

${AUQ_ASK_POLICY}

Output a single JSON object matching the required schema. No markdown, no commentary.`;

export function buildIntentUpdatePrompt(input: OperationPayload["updateIntent"]): string {
  const answer =
    input.answer.kind === "option"
      ? `The user selected option "${input.answer.optionLabel ?? input.answer.text}"${
          input.answer.optionDescription ? ` (${input.answer.optionDescription})` : ``
        }.`
      : `The user provided a free-form answer: "${input.answer.text}".`;

  // AUQ-1 first-class decision commit: the engine owns the binding, so the
  // model is told exactly which decision this answer resolves and which
  // option was selected — it never has to guess from "The user selected …".
  const decisionBlock = [
    `Decision being resolved by this answer (engine-verified, authoritative):`,
    input.question.addressesDecision
      ? `- decision id: ${input.question.addressesDecision}${
          input.question.addressesGap ? ` — "${input.question.addressesGap}"` : ``
        }`
      : `- decision id: (this question predates decision binding — resolve it in the context of the question text)`,
    input.answer.kind === "option"
      ? `- selected option: ${input.answer.selectedOptionId ?? "(unrecorded legacy answer)"} — "${input.answer.optionLabel ?? input.answer.text}" (fixed; the engine recorded this selection)`
      : `- custom free-form answer (no option was selected; do not map it onto any preset option)`,
  ].join("\n");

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
    decisionBlock,
    ``,
    answer,
  ].join("\n");
}
