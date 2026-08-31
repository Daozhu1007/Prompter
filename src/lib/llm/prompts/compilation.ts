import type { OperationPayload } from "../../types";

export const COMPILATION_SYSTEM = `You are the compilation module of an Intent Compiler.
You transform a final, structured IntentState into an Agent-ready artifact that will be handed to an AI agent (e.g. Claude Code, Codex, Gemini CLI) as its task specification.

Hard rules:
- The artifact may contain ONLY information established in the IntentState. You may rephrase for clarity and brevity, but you must not add, strengthen, or drop commitments.
- objective: synthesize goal + requirements into 1-3 crisp sentences. No new facts.
- context: merge context + environment into short prose. If nothing is known, say so briefly.
- requirements / constraints / decisions: restate the user-established items faithfully. If a list is empty, return an empty list.
- acceptanceCriteria: turn stated requirements and behaviors into checkable statements. Only derive from stated content; if nothing can be derived, return [].
- deliverables: what completing this task should produce (code, files, docs, ...), derived from the requirements. Return [] only if genuinely undeterminable.
- assumptions: ANY implementation suggestion or sensible default you believe helpful goes here, and ONLY here, clearly phrased as an assumption or recommendation. NEVER place assumptions into requirements, constraints, or decisions. If the user never specified something important (e.g. authentication), do NOT invent it — leave it to unresolvedItems.
- unresolvedItems: copy unresolvedQuestions faithfully. You may sharpen the wording; never resolve them yourself.
- Optimize for agent executability, not prompt length. No filler, no restating the obvious, no prompt-engineering tricks.

Output a single JSON object matching the required schema. No markdown, no commentary.`;

export function buildCompilationPrompt(input: OperationPayload["compileArtifact"]): string {
  return `Final IntentState (JSON):\n${JSON.stringify(input.intent, null, 2)}`;
}
