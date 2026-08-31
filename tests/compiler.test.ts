import { describe, expect, it } from "vitest";
import { isTraceable, reconcileArtifact, tokenize } from "@/lib/compiler/reconcile";
import { renderArtifact } from "@/lib/compiler/render";
import { emptyIntent } from "@/lib/schemas";
import type { AgentReadyArtifact } from "@/lib/schemas";

function artifact(partial: Partial<AgentReadyArtifact>): AgentReadyArtifact {
  return {
    schemaVersion: "1",
    objective: "Build a study-material manager",
    context: "For university students.",
    requirements: [],
    constraints: [],
    acceptanceCriteria: [],
    deliverables: [],
    decisions: [],
    assumptions: [],
    unresolvedItems: [],
    ...partial,
  };
}

describe("renderArtifact", () => {
  it("contains every required semantic section", () => {
    const markdown = renderArtifact(
      artifact({
        requirements: ["Organize materials by course"],
        unresolvedItems: ["Authentication: not specified"],
      }),
    );
    for (const section of [
      "# Build a study-material manager",
      "## Context",
      "## Requirements",
      "## Constraints",
      "## Acceptance Criteria",
      "## Deliverables",
      "## Decisions",
      "## Remaining Uncertainty",
    ]) {
      expect(markdown).toContain(section);
    }
    expect(markdown).toContain("- Organize materials by course");
    expect(markdown).toContain("- Authentication: not specified");
  });

  it("keeps unspecified information visible instead of inventing content", () => {
    const markdown = renderArtifact(artifact({}));
    expect(markdown).toContain("Not specified.");
    expect(markdown).toContain("None identified");
  });

  it("renders assumptions under an explicitly AI-generated heading", () => {
    const markdown = renderArtifact(artifact({ assumptions: ["Use SQLite for storage."] }));
    expect(markdown).toContain("## Assumptions (AI-generated — not user-confirmed)");
    expect(markdown).toContain("- Use SQLite for storage.");
  });
});

describe("reconcileArtifact — no hallucinated requirements (§25)", () => {
  const intent = {
    ...emptyIntent(),
    goal: "A tool that helps students manage study materials",
    context: "University context",
    requirements: ["Organize materials by course"],
    constraints: ["Must work offline"],
    decisions: ["Persistence: local files"],
    unresolvedQuestions: ["Authentication: not specified", "Target platform: unknown"],
  };

  it("demotes an invented requirement into assumptions", () => {
    const reconciled = reconcileArtifact(
      artifact({
        requirements: ["Organize materials by course", "Implement Google OAuth authentication"],
      }),
      intent,
    );
    expect(reconciled.requirements).toEqual(["Organize materials by course"]);
    expect(reconciled.assumptions).toContain("Implement Google OAuth authentication");
  });

  it("keeps a paraphrase that shares user-established content", () => {
    const reconciled = reconcileArtifact(
      artifact({ requirements: ["Materials grouped by course"] }),
      intent,
    );
    expect(reconciled.requirements).toContain("Materials grouped by course");
    expect(reconciled.assumptions).toHaveLength(0);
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
