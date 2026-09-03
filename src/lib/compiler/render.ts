import type { AgentReadyArtifact, SourceRef } from "../schemas";

/*
 * Artifact rendering: internal AgentReadyArtifact → readable Markdown.
 * Rendering is kept separate from the artifact representation (§26).
 *
 * Provenance contract (G2, section-level per C4): provenance is conveyed by
 * SECTION headers only — user-confirmed sections say "(user-confirmed)", the
 * Expert Recommendations section says "(binding defaults)". There are NO
 * per-item provenance tags; instead, a one-line authority protocol at the top
 * tells the downstream agent how to weigh each class. Empty sections are
 * omitted — never filled with "Not specified" placeholders (D3).
 *
 * v0.5 (F3/F6): user-supplied sources render as an INFORMATIONAL "cited
 * background" class at the end of the artifact. The two NORMATIVE classes
 * stay exactly two; the authority protocol gains one clause about cited
 * background only when sources exist.
 */

/** The exact one-line authority protocol rendered at the top of every artifact. */
export const AUTHORITY_PROTOCOL_LINE =
  "User-confirmed sections are hard constraints; Expert Recommendations are binding defaults — apply unless the user explicitly overrides; implementation details may be adapted as long as objective and acceptance criteria hold.";

/** The F6 clause, appended to the authority protocol only when sources exist. */
export const AUTHORITY_SOURCES_CLAUSE =
  "Source-derived notes are cited background, not requirements — verify against the live source before relying on them.";

function bulletSection(out: string[], title: string, items: string[]): void {
  if (items.length === 0) return;
  out.push(`## ${title}`, "");
  for (const item of items) out.push(`- ${item}`);
  out.push("");
}

export function renderArtifact(artifact: AgentReadyArtifact, sources?: SourceRef[]): string {
  const out: string[] = [];
  const citedSources = sources ?? [];
  const hasSources = citedSources.length > 0;
  out.push(`# ${artifact.objective}`, "");
  // Bold-led plain paragraph: the minimal Markdown preview renders it as one
  // visually distinct line directly under the title.
  out.push(
    `**Authority protocol:** ${AUTHORITY_PROTOCOL_LINE}${
      hasSources ? ` ${AUTHORITY_SOURCES_CLAUSE}` : ""
    }`,
    "",
  );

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
    out.push("## Expert Recommendations (binding defaults)", "");
    for (const entry of artifact.expertDefaults) {
      const dimension = entry.dimension ? ` (${entry.dimension})` : "";
      out.push(`- ${entry.statement}${dimension} — ${entry.rationale}`);
    }
    out.push("");
  }

  if (artifact.unresolvedItems.length > 0) {
    bulletSection(out, "Remaining Uncertainty", artifact.unresolvedItems);
  } else if (artifact.expertDefaults.length > 0) {
    out.push(
      "## Remaining Uncertainty",
      "",
      "None identified — every core dimension above is either user-confirmed or covered by an Expert Recommendation.",
      "",
    );
  } else {
    // No Expert Defaults exist, so the boilerplate must not reference that section.
    out.push(
      "## Remaining Uncertainty",
      "",
      "None identified — every core dimension is user-confirmed.",
      "",
    );
  }

  // v0.5 (F3): informational cited-background section, last so the normative
  // sections stay primary. Failed sources stay listed with their reason —
  // honest provenance, never silently dropped. The numbering matches the [n]
  // citations in the analyze/compile prompts.
  if (hasSources) {
    out.push("## Sources (cited background)", "");
    citedSources.forEach((source, index) => {
      const detail =
        source.status === "failed"
          ? (source.reason ?? source.note ?? "unavailable")
          : (source.note ?? "");
      out.push(`- [${index + 1}] ${source.label}${detail ? ` — ${detail}` : ""}`);
    });
    out.push("");
  }

  return out.join("\n").trimEnd() + "\n";
}
