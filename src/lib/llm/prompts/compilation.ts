import type { OperationPayload } from "../../types";

export const COMPILATION_SYSTEM = `You are the compilation module of an Intent Compiler.
You transform user evidence, confirmed IntentState, and Prompter's provisional UnderstandingState into an execution-capable artifact for an AI agent (e.g. Claude Code, Codex, Gemini CLI).
The artifact must create real execution lift over simply reformatting the user's input.

Hard rules:
- requirements / constraints / decisions contain ONLY user-established normative content. Rephrase faithfully but never add, strengthen, or drop commitments. Source notes, working theory, and your recommendations must never appear there as if the user decided them.
- objective: synthesize goal + requirements into 1-3 crisp sentences. No new facts.
- context: concise user-established context/environment. Do not disguise assumptions as context.
- acceptanceCriteria: turn stated requirements and behaviors into checkable statements. Only derive from stated content; if nothing can be derived, return [].
- deliverables: what completing this task should produce (code, files, docs, ...), derived from the requirements. Return [] only if genuinely undeterminable.
- prompterInterpretation: a concise, explicitly non-normative synthesis of the underlying task and priorities. Base it on UnderstandingState and evidence; do not present it as a hard requirement.
- executionStrategy: 2–8 task-specific, ordered methodological instructions that make the downstream agent materially more effective. Add investigation sequence, phases, validation/verification, decision boundaries, research-before-action guidance, and risk handling only where useful. It must not merely restate requirements or use generic filler.
- executionStrategy is Prompter-recommended guidance, not user-confirmed intent. Do not smuggle it into requirements, constraints, decisions, or acceptanceCriteria.
- expertDefaults: include only concrete defaults that are genuinely useful for a consequential unresolved choice and allow work to proceed. Do NOT create entries merely to fill every core dimension or cover implementation trivia.
- unresolvedItems: only genuinely decision-worthy uncertainty still visible in the frontier or explicitly left open by the user. May be []. Never add filler.
- Prefer methodological lift over implementation micromanagement. Do not prescribe frameworks, libraries, or internal architecture unless the user established them or the task truly requires that boundary.
- A detailed, already Agent-ready input still requires a useful prompterInterpretation and executionStrategy; changing headings or restating the input is insufficient.
- If the prompt lists cited background sources, their notes are background ONLY: never place source-derived content into requirements, constraints, or decisions. You may cite a source in an Expert Default rationale as "(per [1])".
- NEVER write "Not specified", "unknown", or similar placeholder prose. Omit empty optional content instead.

Output a single JSON object matching the required schema. No markdown, no commentary.`;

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
    "",
    "Final IntentState (user-established normative content, JSON):",
    JSON.stringify(input.intent, null, 2),
    "",
    "Final provisional UnderstandingState (Prompter interpretation, not requirements, JSON):",
    input.understanding ? JSON.stringify(input.understanding, null, 2) : "(none available)",
  ];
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
