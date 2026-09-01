import type { AgentReadyArtifact } from "../schemas";

/*
 * Artifact rendering: internal AgentReadyArtifact → readable Markdown.
 * Rendering is kept separate from the artifact representation (§26).
 *
 * Provenance contract (G2): every statement is either user-confirmed (section
 * header says so) or Prompter-recommended (explicit [Prompter-recommended]
 * tag + rationale). Empty sections are omitted — never filled with "Not
 * specified" placeholders (D3).
 */

function bulletSection(out: string[], title: string, items: string[]): void {
  if (items.length === 0) return;
  out.push(`## ${title}`, "");
  for (const item of items) out.push(`- ${item}`);
  out.push("");
}

export function renderArtifact(artifact: AgentReadyArtifact): string {
  const out: string[] = [];
  out.push(`# ${artifact.objective}`, "");

  const context = artifact.context.trim();
  if (context) out.push("## Context", "", context, "");

  bulletSection(out, "Requirements (user-confirmed)", artifact.requirements);
  bulletSection(out, "Constraints (user-confirmed)", artifact.constraints);
  bulletSection(
    out,
    "Acceptance Criteria (derived from confirmed requirements)",
    artifact.acceptanceCriteria,
  );
  bulletSection(out, "Deliverables (derived by Prompter)", artifact.deliverables);
  bulletSection(out, "Decisions (user-confirmed)", artifact.decisions);

  if (artifact.expertDefaults.length > 0) {
    out.push("## Expert Recommendations (Prompter-recommended)", "");
    for (const entry of artifact.expertDefaults) {
      const dimension = entry.dimension ? ` (${entry.dimension})` : "";
      out.push(`- [Prompter-recommended]${dimension} ${entry.statement} — ${entry.rationale}`);
    }
    out.push("");
  }

  if (artifact.unresolvedItems.length > 0) {
    bulletSection(out, "Remaining Uncertainty", artifact.unresolvedItems);
  } else {
    out.push(
      "## Remaining Uncertainty",
      "",
      "None identified — every core dimension above is either user-confirmed or covered by a marked recommendation.",
      "",
    );
  }

  return out.join("\n").trimEnd() + "\n";
}
