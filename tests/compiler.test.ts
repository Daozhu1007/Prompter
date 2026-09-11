import { describe, expect, it } from "vitest";
import {
  fallbackObjective,
  isContradictedByConfirmed,
  isNearParaphrase,
  isTraceable,
  reconcileArtifact,
  tokenize,
} from "@/lib/compiler/reconcile";
import { AUTHORITY_PROTOCOL_LINE, renderArtifact } from "@/lib/compiler/render";
import { emptyIntent } from "@/lib/schemas";
import type { AgentReadyArtifact, ExpertDefault } from "@/lib/schemas";

function artifact(partial: Partial<AgentReadyArtifact>): AgentReadyArtifact {
  return {
    schemaVersion: "3",
    objective: "Build a study-material manager",
    context: "For university students.",
    requirements: [],
    constraints: [],
    acceptanceCriteria: [],
    deliverables: [],
    decisions: [],
    prompterInterpretation: "The user wants a dependable way to manage study material.",
    executionStrategy: [
      "Inspect the current workflow before changing it.",
      "Verify the result against the confirmed acceptance criteria.",
    ],
    expertDefaults: [],
    unresolvedItems: [],
    ...partial,
  };
}

function expertDefault(partial: Partial<ExpertDefault>): ExpertDefault {
  return {
    dimension: "edge-cases",
    statement: "Assume offline-first usage.",
    rationale: "Students often work without reliable internet.",
    ...partial,
  };
}

describe("renderArtifact — provenance marking (G2, section-level per C4)", () => {
  it("contains every populated section with its provenance header", () => {
    const markdown = renderArtifact(
      artifact({
        requirements: ["Organize materials by course"],
        constraints: ["Must work offline"],
        decisions: ["Persistence: local files"],
        expertDefaults: [expertDefault({})],
        unresolvedItems: ["Authentication: not specified"],
      }),
    );
    for (const section of [
      "# Build a study-material manager",
      "## Context",
      "## Requirements (user-confirmed)",
      "## Constraints (user-confirmed)",
      "## Decisions (user-confirmed)",
      "## Expert Recommendations (Prompter defaults — overridable)",
      "## Remaining Uncertainty",
    ]) {
      expect(markdown).toContain(section);
    }
    expect(markdown).toContain("- Organize materials by course");
    expect(markdown).toContain("- Persistence: local files");
    expect(markdown).toContain("- Authentication: not specified");
  });

  it("opens with the one-line authority protocol (C4)", () => {
    const markdown = renderArtifact(artifact({}));
    expect(markdown).toContain(`**Authority protocol:** ${AUTHORITY_PROTOCOL_LINE}`);
    // The protocol sits directly under the title, before any section body.
    const lines = markdown.split("\n");
    expect(lines[0]).toBe("# Build a study-material manager");
    expect(lines[2].startsWith("**Authority protocol:**")).toBe(true);
  });

  it("never emits a 'Not specified' blank — empty sections are omitted (D3)", () => {
    const markdown = renderArtifact(artifact({ context: "  " }));
    expect(markdown).not.toContain("Not specified");
    expect(markdown).not.toContain("not specified."); // placeholder-style fillers
    expect(markdown).not.toContain("## Constraints");
    expect(markdown).not.toContain("## Deliverables");
    // The honesty section stays, phrased without blanks.
    expect(markdown).toContain("## Remaining Uncertainty");
    // With no Expert Defaults the boilerplate must not reference that (omitted) section.
    expect(markdown).toContain("No decision-worthy uncertainty remains.");
    // With Expert Defaults present it names the authority class honestly.
    const withDefaults = renderArtifact(
      artifact({ context: "  ", expertDefaults: [expertDefault({})] }),
    );
    expect(withDefaults).toContain("No decision-worthy uncertainty remains.");
  });

  it("renders recommendations as overridable defaults WITHOUT per-item tags, rationale kept", () => {
    const markdown = renderArtifact(
      artifact({
        expertDefaults: [
          expertDefault({
            dimension: "constraints",
            statement: "Assume offline-first usage.",
            rationale: "Students often work without reliable internet.",
          }),
        ],
      }),
    );
    expect(markdown).toContain("## Expert Recommendations (Prompter defaults — overridable)");
    // The per-item tag is gone; the rationale survives as a subordinate clause.
    expect(markdown).toContain(
      "- Assume offline-first usage. (constraints) — Students often work without reliable internet.",
    );
    expect(markdown).not.toContain("[Prompter-recommended]");
  });

  it("keeps the exactly-two-provenance-classes invariant: no unmarked suggestion section", () => {
    const markdown = renderArtifact(
      artifact({
        requirements: ["Organize materials by course"],
        expertDefaults: [expertDefault({})],
      }),
    );
    expect(markdown).not.toContain("## Assumptions");
  });
});

describe("reconcileArtifact — no hallucinated requirements (§25, G2)", () => {
  const intent = {
    ...emptyIntent(),
    goal: "A tool that helps students manage study materials",
    context: "University context",
    requirements: ["Organize materials by course"],
    constraints: ["Must work offline"],
    decisions: ["Persistence: local files"],
    unresolvedQuestions: ["Authentication: not specified", "Target platform: unknown"],
  };

  it("demotes an invented requirement into a marked Expert Recommendation", () => {
    const reconciled = reconcileArtifact(
      artifact({
        requirements: ["Organize materials by course", "Implement Google OAuth authentication"],
      }),
      intent,
      "I need help organizing my study materials by course.",
    );
    expect(reconciled.requirements).toEqual(["Organize materials by course"]);
    expect(reconciled.expertDefaults).toHaveLength(1);
    expect(reconciled.expertDefaults[0].statement).toBe("Implement Google OAuth authentication");
    expect(reconciled.expertDefaults[0].rationale).toContain("Not established by you");
  });

  it("keeps a paraphrase that shares user-established content", () => {
    const reconciled = reconcileArtifact(
      artifact({ requirements: ["Materials grouped by course"] }),
      intent,
      "Organize my study materials by course.",
    );
    expect(reconciled.requirements).toContain("Materials grouped by course");
    expect(reconciled.expertDefaults).toHaveLength(0);
  });

  it("restores decisions the model dropped and keeps unresolved items visible", () => {
    const reconciled = reconcileArtifact(
      artifact({ decisions: [], unresolvedItems: [] }),
      intent,
      "Keep persistence in local files.",
    );
    expect(reconciled.decisions).toContain("Persistence: local files");
    expect(reconciled.unresolvedItems).toContain("Authentication: not specified");
    expect(reconciled.unresolvedItems).toContain("Target platform: unknown");
  });

  it("falls back to the intent goal when the objective is blank", () => {
    const reconciled = reconcileArtifact(artifact({ objective: "  " }), intent);
    expect(reconciled.objective).toBe(intent.goal);
  });

  it("supports Chinese content via CJK token traceability", () => {
    const chineseIntent = {
      ...emptyIntent(),
      goal: "帮学生管理学习资料",
      requirements: ["按课程整理资料"],
      decisions: [],
    };
    expect(isTraceable("按课程整理学习资料", [chineseIntent.goal, ...chineseIntent.requirements])).toBe(true);
    expect(isTraceable("接入微信支付", [chineseIntent.goal, ...chineseIntent.requirements])).toBe(false);
  });
});

describe("reconcileArtifact — deterministic post-processing (D3)", () => {
  const intent = {
    ...emptyIntent(),
    goal: "A study-material manager",
    requirements: ["Organize materials by course"],
    decisions: ["Persistence: local files, data survives restarts"],
    unresolvedQuestions: ["Data persistence: unclear whether data survives restarts"],
  };

  it("collapses near-paraphrase duplicates within a section, keeping the first", () => {
    const reconciled = reconcileArtifact(
      artifact({
        requirements: [
          "Organize materials by course",
          "Organize all materials by course", // near-paraphrase of the first
          "Track deadlines per course", // genuinely different
        ],
      }),
      intent,
      "Organize my study materials by course.",
    );
    expect(reconciled.requirements).toEqual([
      "Organize materials by course",
      "Track deadlines per course",
    ]);
  });

  it("never dedupes merely related items (conservative threshold)", () => {
    expect(isNearParaphrase("Organize materials by course", "Materials grouped by course")).toBe(
      false,
    );
    expect(isNearParaphrase("Organize materials by course", "Organize all materials by course")).toBe(
      true,
    );
  });

  it("keeps candidate expertDefaults and dedupes them by statement", () => {
    const reconciled = reconcileArtifact(
      artifact({
        expertDefaults: [
          expertDefault({ dimension: "edge-cases", statement: "Assume offline-first usage." }),
          expertDefault({
            dimension: "constraints",
            statement: "Assume offline-first usage by default.", // near-paraphrase
            rationale: "Different reason.",
          }),
          expertDefault({ dimension: "scope", statement: "Scope the first version to one workflow." }),
        ],
      }),
      intent,
    );
    expect(reconciled.expertDefaults.map((d) => d.statement)).toEqual([
      "Assume offline-first usage.",
      "Scope the first version to one workflow.",
    ]);
  });

  it("drops uncertainty entries contradicted by non-empty confirmed sections", () => {
    const reconciled = reconcileArtifact(artifact({}), intent, "Persistence must be local files; data survives restarts.");
    expect(reconciled.unresolvedItems).not.toContain(
      "Data persistence: unclear whether data survives restarts",
    );
  });

  it("keeps uncertainty entries whose substance is not confirmed", () => {
    const reconciled = reconcileArtifact(
      artifact({}),
      { ...intent, decisions: [] }, // nothing confirmed about persistence anymore
    );
    expect(reconciled.unresolvedItems).toContain(
      "Data persistence: unclear whether data survives restarts",
    );
  });
});

describe("isContradictedByConfirmed", () => {
  const confirmed = tokenSetOf("Persistence: local files, data survives restarts");

  function tokenSetOf(text: string): Set<string> {
    return new Set(tokenize(text));
  }

  it("flags an open question about an already-settled topic", () => {
    expect(
      isContradictedByConfirmed(
        "Data persistence: unclear whether data survives restarts",
        confirmed,
      ),
    ).toBe(true);
  });

  it("keeps open questions about topics the user never confirmed", () => {
    expect(isContradictedByConfirmed("Authentication: not specified", confirmed)).toBe(false);
  });

  it("never flags anything when the confirmed sections are empty", () => {
    expect(isContradictedByConfirmed("Persistence: unclear?", new Set())).toBe(false);
  });
});

describe("provenance end-to-end (G2/D3) — incomplete intent → complete artifact", () => {
  // Fixture: the user only stated a goal and one requirement; every other
  // core dimension is missing and must surface as a MARKED recommendation.
  const sparseIntent = {
    ...emptyIntent(),
    goal: "A habit tracker for my phone",
    requirements: ["Let me check off daily habits"],
    decisions: ["Daily check-off happens in the evening"],
  };

  const candidate: AgentReadyArtifact = artifact({
    objective: "A habit tracker for my phone",
    context: "",
    requirements: ["Let me check off daily habits"],
    expertDefaults: [
      expertDefault({
        dimension: "audience-environment",
        statement: "Target a mobile web app usable on a phone.",
        rationale: "The goal mentions a phone but no platform was chosen.",
      }),
      expertDefault({
        dimension: "key-behaviors",
        statement: "Store habit data locally so it survives restarts.",
        rationale: "A tracker is useless if entries vanish between sessions.",
      }),
      expertDefault({
        dimension: "constraints",
        statement: "Keep the first version to a single user with no accounts.",
        rationale: "Nothing suggests multi-user needs; accounts add friction.",
      }),
    ],
    unresolvedItems: ["Reminder behavior: undecided"],
  });

  it("renders recommendations section-marked with rationale and zero blanks (C4)", () => {
    const markdown = renderArtifact(
      reconcileArtifact(
        candidate,
        sparseIntent,
        "A habit tracker for my phone. Let me check off daily habits in the evening.",
      ),
    );

    expect(markdown).toContain("## Expert Recommendations (Prompter defaults — overridable)");
    // Section-level provenance: ZERO per-item tags remain.
    expect((markdown.match(/\[Prompter-recommended\]/g) ?? []).length).toBe(0);
    for (const statement of [
      "Target a mobile web app usable on a phone.",
      "Store habit data locally so it survives restarts.",
      "Keep the first version to a single user with no accounts.",
    ]) {
      expect(markdown).toContain(statement);
    }
    // Every recommendation line (between the section header and the next
    // section) carries a rationale (text after " — ").
    const sectionStart = markdown.indexOf("## Expert Recommendations");
    const sectionEnd = markdown.indexOf("## Remaining Uncertainty");
    const recommendationLines = markdown
      .slice(sectionStart, sectionEnd)
      .split("\n")
      .filter((l) => l.startsWith("- "));
    expect(recommendationLines.length).toBe(3);
    for (const line of recommendationLines) {
      expect(line).toContain(" — ");
    }

    // The authority protocol opens the artifact.
    expect(markdown).toContain(`**Authority protocol:** ${AUTHORITY_PROTOCOL_LINE}`);

    expect(markdown).not.toContain("Not specified");
    expect(markdown).not.toContain("Not provided");
    expect(markdown).not.toContain("## Assumptions");
    // The user-confirmed sections are clearly labeled as such.
    expect(markdown).toContain("## Requirements (user-confirmed)");
    expect(markdown).toContain("## Decisions (user-confirmed)");
  });
});

describe("objective fallback (D3, C4 follow-up)", () => {
  const blankGoalIntent = { ...emptyIntent(), goal: null };

  it("falls back to the original idea verbatim when objective and goal are blank", () => {
    const reconciled = reconcileArtifact(
      artifact({ objective: "  " }),
      blankGoalIntent,
      "Build something for my students, quickly",
    );
    expect(reconciled.objective).toBe("Build something for my students, quickly");
  });

  it("truncates a long original idea deterministically", () => {
    const longIdea = "x".repeat(500);
    const reconciled = reconcileArtifact(artifact({ objective: " " }), blankGoalIntent, longIdea);
    expect(reconciled.objective).toHaveLength(201); // 200 chars + ellipsis
    expect(reconciled.objective.endsWith("…")).toBe(true);
    expect(fallbackObjective(longIdea)).toBe(`${"x".repeat(200)}…`);
  });

  it("never emits the old 'Unspecified objective' blank (D3)", () => {
    const reconciled = reconcileArtifact(artifact({ objective: "" }), blankGoalIntent, null);
    expect(reconciled.objective).not.toContain("Unspecified");
    expect(reconciled.objective.length).toBeGreaterThan(0);
    expect(fallbackObjective("   ")).not.toContain("Unspecified");
  });

  it("prefers the compiled objective, then the intent goal, then the original idea", () => {
    const intent = { ...emptyIntent(), goal: "Intent goal" };
    expect(reconcileArtifact(artifact({ objective: "Compiled" }), intent, "Original").objective).toBe("Compiled");
    expect(reconcileArtifact(artifact({ objective: "  " }), intent, "Original").objective).toBe("Intent goal");
  });
});

describe("tokenize", () => {
  it("drops stopwords and short tokens", () => {
    const tokens = tokenize("The app should be able to organize materials by course!");
    expect(tokens).toContain("organize");
    expect(tokens).toContain("materials");
    expect(tokens).toContain("course");
    expect(tokens).not.toContain("the");
    expect(tokens).not.toContain("by");
  });
});

describe("long-sentence rephrase dedup (v0.3 patch)", () => {  // The v0.2.5 failure: the same Remaining Uncertainty restated in different
  // words — strict Jaccard is diluted by paraphrase filler (0.43 here) while
  // the content vocabulary is nearly identical.
  const cathodeStable =
    "Whether the cathode material supply chain can remain stable through 2027, given the concentration of lithium refining capacity in a single region";
  const cathodeRephrased =
    "Uncertainty: lithium refining capacity is concentrated in one region, so the cathode supply chain through 2027 may not stay stable";
  const anodeRecycling =
    "Whether the recycling process for spent anode materials can scale to meet 2030 demand in Europe at acceptable cost";

  it("merges a rephrased long uncertainty that strict Jaccard keeps apart", () => {
    // Sanity: the pair fails the old threshold…
    const sa = new Set(tokenize(cathodeStable));
    const sb = new Set(tokenize(cathodeRephrased));
    let intersection = 0;
    for (const token of sa) if (sb.has(token)) intersection += 1;
    const union = sa.size + sb.size - intersection;
    expect(intersection / union).toBeLessThan(0.75);
    // …and still collapses under the rephrase rule.
    expect(isNearParaphrase(cathodeStable, cathodeRephrased)).toBe(true);
  });

  it("dedupes rephrased uncertainties inside reconcileArtifact (Remaining Uncertainty)", () => {
    const intent = {
      ...emptyIntent(),
      goal: "Energy materials investment memo",
      unresolvedQuestions: [],
    };
    const reconciled = reconcileArtifact(
      artifact({ unresolvedItems: [cathodeStable, cathodeRephrased, anodeRecycling] }),
      intent,
    );
    expect(reconciled.unresolvedItems).toEqual([cathodeStable, anodeRecycling]);
  });

  it("keeps genuinely different long uncertainties (conservative)", () => {
    expect(isNearParaphrase(cathodeStable, anodeRecycling)).toBe(false);
  });

  it("keeps the strict short-item behavior: related-but-different items stay", () => {
    expect(isNearParaphrase("Organize materials by course", "Materials grouped by course")).toBe(
      false,
    );
    expect(isNearParaphrase("Data persistence?", "Platform choice?")).toBe(false);
  });

  it("collapses rephrased long expert defaults (dedupeExpertDefaults)", () => {
    const markdownExport =
      "Compile a plain markdown export of the final artifact so the agent can consume it without the Prompter interface";
    const markdownRephrased =
      "The final artifact should also be exportable as plain markdown, so an agent can consume it without needing the Prompter interface";
    // The rephrased pair fails strict Jaccard (synonym substitution) but shares
    // essentially the same content vocabulary.
    expect(isNearParaphrase(markdownExport, markdownRephrased)).toBe(true);

    const intent = {
      ...emptyIntent(),
      goal: "An agent-ready prompt compiler",
      requirements: [],
      constraints: [],
      decisions: [],
    };
    const reconciled = reconcileArtifact(
      artifact({
        expertDefaults: [
          expertDefault({ statement: markdownExport, rationale: "Portability." }),
          expertDefault({ statement: markdownRephrased, rationale: "Same default, other words." }),
        ],
      }),
      intent,
    );
    expect(reconciled.expertDefaults.map((d) => d.statement)).toEqual([markdownExport]);
  });
});

// ---------------------------------------------------------------------------
// v0.5 — Sources as an INFORMATIONAL "cited background" provenance class (F3/F6)
// ---------------------------------------------------------------------------

import { AUTHORITY_SOURCES_CLAUSE } from "@/lib/compiler/render";
import type { SourceRef } from "@/lib/schemas";

const sourcesFixture: SourceRef[] = [
  {
    id: "url-1",
    kind: "url",
    label: "https://github.com/owner/repo",
    status: "ok",
    note: "The repo README describes a CLI-first workflow.",
  },
  {
    id: "url-2",
    kind: "url",
    label: "https://dead.example.com",
    status: "failed",
    reason: "The link returned HTTP 404.",
  },
  { id: "img-1", kind: "image", label: "shot-1.png", status: "ok", note: "A dashboard mockup." },
];

describe("renderArtifact — Sources (cited background) section (v0.5, F3)", () => {
  it("renders every source with its [n] id, label and note — failed ones stay honest", () => {
    const markdown = renderArtifact(artifact({}), sourcesFixture);
    expect(markdown).toContain("## Sources (cited background)");
    expect(markdown).toContain(
      "- [1] https://github.com/owner/repo — The repo README describes a CLI-first workflow.",
    );
    expect(markdown).toContain("- [2] https://dead.example.com — The link returned HTTP 404.");
    expect(markdown).toContain("- [3] shot-1.png — A dashboard mockup.");
  });

  it("appends the authority-protocol clause about cited background only when sources exist", () => {
    const withoutSources = renderArtifact(artifact({}));
    expect(withoutSources).not.toContain(AUTHORITY_SOURCES_CLAUSE);

    const withSources = renderArtifact(artifact({}), sourcesFixture);
    expect(withSources).toContain(`**Authority protocol:** ${AUTHORITY_PROTOCOL_LINE}`);
    expect(withSources).toContain(AUTHORITY_SOURCES_CLAUSE);
  });

  it("keeps the two-normative-class invariant: sources are NOT a normative class", () => {
    const markdown = renderArtifact(
      artifact({
        requirements: ["Organize materials by course"],
        expertDefaults: [expertDefault({})],
      }),
      sourcesFixture,
    );
    // Exactly the two normative classes, unchanged.
    expect(markdown).toContain("## Requirements (user-confirmed)");
    expect(markdown).toContain("## Expert Recommendations (Prompter defaults — overridable)");
    expect(markdown).not.toContain("## Assumptions");
    expect(markdown).not.toContain("(cited requirement)");
    // The Sources section is informational and comes last.
    const sourcesIndex = markdown.indexOf("## Sources (cited background)");
    expect(sourcesIndex).toBeGreaterThan(markdown.indexOf("## Expert Recommendations"));
    expect(sourcesIndex).toBeGreaterThan(markdown.indexOf("## Remaining Uncertainty"));
  });

  it("user-confirmed sections contain no source-derived lines", () => {
    // The model tried to sneak a requirement that only traces to a source
    // note, not to anything the user established → reconcile must demote it.
    const reconciled = reconcileArtifact(
      artifact({
        requirements: ["Organize materials by course", "Adopt a CLI-first workflow per the README"],
      }),
      { ...emptyIntent(), requirements: ["Organize materials by course"] },
      "Organize my study materials by course.",
    );
    expect(reconciled.requirements).toEqual(["Organize materials by course"]);
    expect(reconciled.expertDefaults.map((d) => d.statement)).toContain(
      "Adopt a CLI-first workflow per the README",
    );
    // And the rendered artifact shows the source-derived line ONLY in the
    // marked recommendation context, never as user-confirmed.
    const markdown = renderArtifact(reconciled, sourcesFixture);
    const confirmedSection = markdown.slice(
      markdown.indexOf("## Requirements (user-confirmed)"),
      markdown.indexOf("## Expert Recommendations"),
    );
    expect(confirmedSection).not.toContain("CLI-first");
  });
});
