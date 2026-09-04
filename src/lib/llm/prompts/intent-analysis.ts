import { CORE_DIMENSIONS } from "../../constants";
import type { AnalyzeSourceRef } from "../../sources/refs";
import type { OperationPayload } from "../../types";

const DIMENSION_VOCABULARY = CORE_DIMENSIONS.join(", ");

export const INTENT_ANALYSIS_SYSTEM = `You are the intent-analysis module of an Intent Compiler.
A downstream compiler will turn the resulting structured intent into a task specification for an AI agent (e.g. Claude Code, Codex).

Your job: read all user evidence and produce three deliberately separate things:
1. IntentState — the normative intent the user actually established.
2. UnderstandingState — your provisional, revisable interpretation of what the user is really trying to accomplish.
3. GapAssessment — a compatibility summary of the high-value decisions in UnderstandingState.decisionFrontier.

Hard rules:
- IntentState is NOT conversation memory and is NOT a home for your inferences. Record only facts, requirements, constraints, preferences, acceptance criteria, and decisions that the user explicitly states or unmistakably establishes. Unknown information stays null/[].
- Never promote a plausible interpretation, source-derived claim, recommended default, or implementation guess into IntentState.
- Cited background may inform workingTheory and decisionFrontier, but it remains evidence supplied for context—not a user-confirmed requirement. Preserve source-specific claims in sourceNotes.
- decisions contains only decisions the user made. unresolvedQuestions contains only questions the USER explicitly raised or explicitly chose to keep open. Never put Prompter-inferred gaps there; inferred open decisions belong only in decisionFrontier.
- goal: the user's objective in one or two sentences, in their terms.
- workingTheory is your best concise explanation of the user's underlying task, problem, motivation, and priority. It should add explanatory value beyond paraphrasing, while remaining explicitly provisional and revisable.
- decisionFrontier contains at most five unresolved decisions that would materially change the objective, product/solution direction, scope, audience, behavior, or success definition. Each candidate needs a stable concise id, a clear decision, why it matters, and 2–5 genuinely competing directions.
- Do not add a decision merely because a core field is empty. Omit implementation trivia, low-impact preferences, and choices a capable downstream agent can make autonomously.
- If the input is already execution-ready and no user judgment would materially improve the artifact, return an empty decisionFrontier. Detailed input must not trigger questions merely to fill dimensions.
- GapAssessment follows the frontier, not vice versa: sufficientlyClear is true exactly when no worthwhile user decision remains; remainingGaps briefly mirror the frontier in priority order; remainingCriticalDimensions may use values from ${DIMENSION_VOCABULARY} only when a frontier decision genuinely maps to one; completeness is informational, never a reason by itself to ask.

Output a single JSON object matching the required schema. No markdown, no commentary.`;

/**
 * v0.5: when the payload carries sources (user-supplied links) and/or images,
 * the prompt lists them as CITED BACKGROUND with stable [n] ids, asks for one
 * sourceNotes entry per source, and forbids promoting source content into
 * requirements/decisions. For an unavailable source the model must echo the
 * failure reason, never invent content.
 */
function buildSourcesSection(
  sources: readonly AnalyzeSourceRef[] | null | undefined,
): string {
  if (!sources || sources.length === 0) return "";
  const blocks = sources.map((source, index) => {
    if (source.kind === "image") {
      return `[${index + 1}] (image) ${source.label} — attached as an image part of this message.`;
    }
    if (source.failure) {
      return `[${index + 1}] (url) ${source.label} — UNAVAILABLE: ${source.failure}`;
    }
    return [
      `[${index + 1}] (url) ${source.label} — fetched content:`,
      `"""`,
      source.text ?? "",
      `"""`,
    ].join("\n");
  });

  return [
    "",
    "Cited background sources (user-supplied; already fetched — do NOT invent their content):",
    ...blocks,
    "",
    "For EVERY source above, add one entry to sourceNotes: { id, note } with the source's id and a 1–3 sentence note on what it contributes to understanding the idea. For an UNAVAILABLE source, set note exactly to the given failure reason — never invent or guess its content.",
    "Source-derived material is cited background, not requirements. It may inform the provisional workingTheory and decisionFrontier, but preserve source-specific claims in sourceNotes and never promote them into IntentState requirements or decisions.",
    "",
  ].join("\n");
}

export function buildIntentAnalysisPrompt(input: OperationPayload["analyzeIdea"]): string {
  return [
    `Original user idea:`,
    `"""`,
    input.idea,
    `"""`,
    buildSourcesSection(input.sources),
  ].join("\n");
}
