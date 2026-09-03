import { CORE_DIMENSIONS } from "../../constants";
import type { OperationPayload } from "../../types";

const DIMENSION_VOCABULARY = CORE_DIMENSIONS.join(", ");

export const COMPILATION_SYSTEM = `You are the compilation module of an Intent Compiler.
You transform a final, structured IntentState into an Agent-ready artifact that will be handed to an AI agent (e.g. Claude Code, Codex, Gemini CLI) as its task specification.
The artifact must read as a complete, executable battle plan — dense, not long (WHAT-not-HOW), and never a half-filled form.

Hard rules:
- Completeness over blanks: every core dimension (${DIMENSION_VOCABULARY}) must end up either user-confirmed in the IntentState or covered by an Expert Default. NEVER write "Not specified", "unknown", or similar blanks anywhere in the artifact.
- requirements / constraints / decisions: ONLY user-established content, restated faithfully. You may rephrase for clarity and brevity, but you must not add, strengthen, or drop commitments. If a list is empty, return [].
- expertDefaults: for EVERY core dimension with no user-established content, add exactly one entry: { dimension: the vocabulary id, statement: a concrete, sensible default for THIS task (imperative, specific), rationale: ONE line why this default is reasonable here }. If the prompt includes a gap assessment, treat its remainingCriticalDimensions as the dimensions the clarification loop judged uncovered and target your Expert Defaults at those first, then cover any other dimension without user-established content. Never add an entry for a dimension the user already covered. Never place an Expert Default into requirements, constraints, or decisions.
- objective: synthesize goal + requirements into 1-3 crisp sentences. No new facts.
- context: merge context + environment into short prose. If nothing is known, write the operating context implied by your Expert Defaults instead of a blank statement.
- acceptanceCriteria: turn stated requirements and behaviors into checkable statements. Only derive from stated content; if nothing can be derived, return [].
- deliverables: what completing this task should produce (code, files, docs, ...), derived from the requirements. Return [] only if genuinely undeterminable.
- unresolvedItems: genuinely open, decision-worthy unknowns ONLY — things where you could not even propose a sensible default. May be []. Never restate a dimension that the user confirmed or you covered with an Expert Default. Never use filler entries.
- If the prompt lists cited background sources, their notes are background ONLY: never place source-derived content into requirements, constraints, or decisions. You may cite a source in an Expert Default rationale as "(per [1])".
- Optimize for agent executability, not prompt length. No filler, no restating the obvious, no prompt-engineering tricks.

Output a single JSON object matching the required schema. No markdown, no commentary.`;

/**
 * C5: when the payload carries the current gap assessment, it is included so
 * Expert Defaults target the dimensions the loop actually judged uncovered.
 * v0.5: cited-background source NOTES travel with the compile payload so a
 * rationale may cite a source — never the raw fetched text.
 */
export function buildCompilationPrompt(input: OperationPayload["compileArtifact"]): string {
  const lines = ["Final IntentState (JSON):", JSON.stringify(input.intent, null, 2)];
  if (input.gaps) {
    lines.push(
      "",
      "Latest gap assessment (JSON):",
      JSON.stringify(
        {
          remainingCriticalDimensions: input.gaps.remainingCriticalDimensions ?? [],
          completeness: input.gaps.completeness,
        },
        null,
        2,
      ),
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
