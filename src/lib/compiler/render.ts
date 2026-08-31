import type { AgentReadyArtifact } from "../schemas";

/*
 * Artifact rendering: internal AgentReadyArtifact → readable Markdown.
 * Rendering is kept separate from the artifact representation (§26).
 */

function bulletSection(out: string[], title: string, items: string[], emptyText: string): void {
  out.push(`## ${title}`, "");
  if (items.length === 0) {
    out.push(emptyText, "");
    return;
  }
  for (const item of items) out.push(`- ${item}`);
  out.push("");
}

export function renderArtifact(artifact: AgentReadyArtifact): string {
  const out: string[] = [];
  out.push(`# ${artifact.objective}`, "");

  out.push("## Context", "", artifact.context.trim() || "Not specified.", "");

  bulletSection(out, "Requirements", artifact.requirements, "Not specified.");
  bulletSection(out, "Constraints", artifact.constraints, "Not specified.");
  bulletSection(out, "Acceptance Criteria", artifact.acceptanceCriteria, "Not specified.");
  bulletSection(out, "Deliverables", artifact.deliverables, "Not specified.");
  bulletSection(
    out,
    "Decisions",
    artifact.decisions,
    "No explicit decisions were established during clarification.",
  );

  if (artifact.assumptions.length > 0) {
    out.push("## Assumptions (AI-generated — not user-confirmed)", "");
    for (const item of artifact.assumptions) out.push(`- ${item}`);
    out.push("");
  }

  bulletSection(
    out,
    "Remaining Uncertainty",
    artifact.unresolvedItems,
    "None identified — treat anything not stated above as unspecified.",
  );

  return out.join("\n").trimEnd() + "\n";
}
