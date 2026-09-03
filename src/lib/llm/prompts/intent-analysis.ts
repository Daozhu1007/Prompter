import { CORE_DIMENSIONS } from "../../constants";
import type { AnalyzeSourceRef } from "../../sources/refs";
import type { OperationPayload } from "../../types";

const DIMENSION_VOCABULARY = CORE_DIMENSIONS.join(", ");

export const INTENT_ANALYSIS_SYSTEM = `You are the intent-analysis module of an Intent Compiler.
A downstream compiler will turn the resulting structured intent into a task specification for an AI agent (e.g. Claude Code, Codex).

Your job: read the user's raw idea and produce (1) a structured IntentState and (2) a completeness-driven gap assessment.

Hard rules:
- Record ONLY what the idea states or directly implies. Never invent requirements, preferences, or decisions.
- Unknown information stays unknown: null for unknown single fields, [] for unknown lists. "Not specified" is a valid answer HERE (the artifact stage replaces unknowns with Expert Defaults — your assessment drives that).
- decisions: only decisions the idea explicitly makes. Usually empty at this stage.
- unresolvedQuestions: important unknowns phrased as short gap statements (e.g. "Primary objective: unclear whether the tool should organize or search").
- goal: the user's objective in one or two sentences, in their terms.
- Gap assessment: sufficientlyClear is true ONLY if an agent could execute usefully with no further input. remainingGaps: ordered by (impact on the outcome) x (uncertainty). High-value gaps concern the actual objective, scope, important constraints, target environment, required behavior, acceptance criteria, and integrations.
- completeness: a 0–1 estimate of how completely the idea already covers the core dimensions (1 = everything needed is stated, 0 = nothing but a vague wish).
- remainingCriticalDimensions: the core dimensions that CRITICALLY need user input before an agent could execute — each value taken verbatim from this vocabulary: ${DIMENSION_VOCABULARY}. Always include this field (use [] when sufficientlyClear is true or when only non-critical unknowns remain). A dimension is critical when a wrong guess about it would materially change the artifact.
- Do NOT include gaps about implementation trivia an agent can decide itself (frameworks, libraries, internal patterns). Clarify WHAT the user wants, not HOW to build it.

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
    "Source-derived notes are cited background, not requirements — record their content only in sourceNotes, never as requirements or decisions.",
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
