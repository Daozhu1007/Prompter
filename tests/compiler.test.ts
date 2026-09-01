import { describe, expect, it } from "vitest";
import {
  isContradictedByConfirmed,
  isNearParaphrase,
  isTraceable,
  reconcileArtifact,
  tokenize,
} from "@/lib/compiler/reconcile";
import { renderArtifact } from "@/lib/compiler/render";
import { emptyIntent } from "@/lib/schemas";
import type { AgentReadyArtifact, ExpertDefault } from "@/lib/schemas";

function artifact(partial: Partial<AgentReadyArtifact>): AgentReadyArtifact {
  return {
    schemaVersion: "2",
    objective: "Build a study-material manager",
    context: "For university students.",
    requirements: [],
    constraints: [],
    acceptanceCriteria: [],
    deliverables: [],
    decisions: [],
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

describe("renderArtifact — provenance marking (G2)", () => {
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
      "## Expert Recommendations (Prompter-recommended)",
      "## Remaining Uncertainty",
    ]) {
      expect(markdown).toContain(section);
    }
    expect(markdown).toContain("- Organize materials by course");
    expect(markdown).toContain("- Persistence: local files");
    expect(markdown).toContain("- Authentication: not specified");
  });

  it("never emits a 'Not specified' blank — empty sections are omitted (D3)", () => {
    const markdown = renderArtifact(artifact({ context: "  " }));
    expect(markdown).not.toContain("Not specified");
    expect(markdown).not.toContain("not specified."); // placeholder-style fillers
    expect(markdown).not.toContain("## Constraints");
    expect(markdown).not.toContain("## Deliverables");
    // The honesty section stays, phrased without blanks.
    expect(markdown).toContain("## Remaining Uncertainty");
    expect(markdown).toContain("None identified");
  });

  it("renders recommendations with an explicit Prompter-recommended tag and rationale", () => {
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
    expect(markdown).toContain("## Expert Recommendations (Prompter-recommended)");
    expect(markdown).toContain(
      "- [Prompter-recommended] (constraints) Assume offline-first usage. — Students often work without reliable internet.",
    );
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
    );
    expect(reconciled.requirements).toContain("Materials grouped by course");
    expect(reconciled.expertDefaults).toHaveLength(0);
  });

  it("restores decisions the model dropped and keeps unresolved items visible", () => {
    const reconciled = reconcileArtifact(
      artifact({ decisions: [], unresolvedItems: [] }),
      intent,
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
    const reconciled = reconcileArtifact(artifact({}), intent);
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

  it("renders every recommendation marked with a rationale and zero blanks", () => {
    const markdown = renderArtifact(reconcileArtifact(candidate, sparseIntent));

    expect(markdown).toContain("## Expert Recommendations (Prompter-recommended)");
    expect((markdown.match(/\[Prompter-recommended\]/g) ?? []).length).toBe(3);
    for (const statement of [
      "Target a mobile web app usable on a phone.",
      "Store habit data locally so it survives restarts.",
      "Keep the first version to a single user with no accounts.",
    ]) {
      expect(markdown).toContain(statement);
    }
    // Every recommendation line carries a rationale (text after " — ").
    for (const line of markdown.split("\n").filter((l) => l.startsWith("- [Prompter-recommended]"))) {
      expect(line).toContain(" — ");
    }

    expect(markdown).not.toContain("Not specified");
    expect(markdown).not.toContain("Not provided");
    expect(markdown).not.toContain("## Assumptions");
    // The user-confirmed sections are clearly labeled as such.
    expect(markdown).toContain("## Requirements (user-confirmed)");
    expect(markdown).toContain("## Decisions (user-confirmed)");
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
