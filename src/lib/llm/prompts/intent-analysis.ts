import { AUQ_ASK_POLICY } from "./ask-policy";
import { CORE_DIMENSIONS } from "../../constants";
import type { AnalyzeSourceRef } from "../../sources/refs";
import type { SearchEvidence } from "../../schemas";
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
- decisionFrontier contains at most five open decisions that genuinely warrant the USER's personal decision. It does NOT mean "everything Prompter does not yet know": decisions the user already stated (in the original idea or any user-established IntentState entry) are ANSWERED and must never appear as candidates. Each candidate needs a stable concise id, a clear decision, why it matters, a userMustDecideBecause, a stopClass (Soft Stop contract below; run the Safe-Default Test in full before any non-blocking label), and 2–5 genuinely competing directions. Register every identified user-owned fork BEFORE classifying it (REGISTRATION BEFORE CLASSIFICATION in the Ask Policy below) — a fork you resolved in workingTheory instead of registering is an erased decision — and mirror every candidate in the forkAssessment ledger.
- If the input is already execution-ready and no user judgment would materially improve the artifact, return an empty decisionFrontier. Detailed input must not trigger questions merely to fill dimensions.
- Conflict registration is not optional: when the user's OWN stated goals, desires, or constraints pull against each other — the artifact can satisfy one side only by giving up another side the user asked for — that is conflict resolution under the Ask Policy: create a frontier candidate with stopClass "must-ask" and conflictWithConfirmed naming both sides. Never dissolve such a fork by folding your preferred resolution into workingTheory as an INFER, never mark it defaultable on the grounds that an architecture "satisfies both sides" — if the resolution quietly gives up something the user asked for (freshness vs zero maintenance, offline use vs AI features, cheapest vs most reliable), the user decides — and never present the fork as settled ("已定/锁定/落定/resolved") while it is unanswered. This registration is engine-enforced: an output whose theory or gaps name a conflict while no conflict candidate exists is rejected and re-requested.
- GapAssessment follows the frontier, not vice versa: sufficientlyClear is true exactly when no worthwhile user decision remains; remainingGaps briefly mirror the frontier in priority order; remainingCriticalDimensions may use values from ${DIMENSION_VOCABULARY} only when a frontier decision genuinely maps to one; completeness is informational, never a reason by itself to ask.

Apply this Ask Policy to EVERY unknown before it may become a frontier candidate:

${AUQ_ASK_POLICY}

Research need (researchNeed):
- Decide semantically whether fresh, external web information would MATERIALLY improve your understanding of this idea. Never decide by keyword matching.
- Search is worthwhile when the understanding depends on facts you cannot reliably know: current AI models, software/API/version state, recent products, current companies/services, contemporary comparisons, or unfamiliar named entities whose real meaning matters.
- Search is normally unnecessary when: the user supplied the relevant material, the task is rewriting or transforming provided text, the input is fictional brainstorming, the work is simple and stable, or external knowledge would not change your understanding or the next question.
- RETRIEVE, do not ASK: an unknown that is an external objective fact (API capability, version compatibility, pricing, how a product works) belongs in researchNeed when it matters for understanding — NEVER in decisionFrontier. Users decide preferences; research retrieves facts.
- When needed is true: reason is one sentence saying what the current understanding hinges on; queries holds at most TWO focused, self-contained search queries (each query must stand alone, e.g. include the product/domain it is about); freshness is "current" (days–weeks), "recent" (months), or "stable" (long-lived facts). When needed is false, reason stays null and queries is [].
- Search exists to understand the user's intent — never to complete the downstream task itself.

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

/**
 * v0.8: the SECOND (authoritative) analysis pass receives Prompter-fetched
 * web evidence. It may refine, revise, contradict, or overturn the first
 * working theory, but web-search provenance is preserved: evidence informs
 * the interpretation and is never user-established intent. The pass also
 * states that research is already done — the engine enforces this regardless.
 */
function buildWebEvidenceSection(evidence: readonly SearchEvidence[] | null | undefined): string {
  if (!evidence || evidence.length === 0) return "";
  const blocks = evidence.map((item, index) => {
    const title = item.title ? `${item.title} — ` : "";
    return [
      `[E${index + 1}] ${title}${item.url}`,
      `    found via search query: ${item.query}`,
      `    ${item.snippet}`,
    ].join("\n");
  });
  return [
    "",
    "Web research evidence (fetched by Prompter from public web search — cited background):",
    ...blocks,
    "",
    "This is your SECOND, authoritative analysis. The evidence above may refine, revise, contradict, or overturn your first working theory — where it genuinely changes the interpretation, update workingTheory and decisionFrontier accordingly, and say how in the interpretation. The evidence remains EXTERNAL web-search material, never user-established intent: do not promote it into requirements, constraints, decisions, or acceptance criteria. Research has already been performed for this idea — do not request further research (set researchNeed.needed false).",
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
    buildWebEvidenceSection(input.webEvidence),
  ].join("\n");
}
