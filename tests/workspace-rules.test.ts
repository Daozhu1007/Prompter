import { describe, expect, it } from "vitest";
import {
  DEFAULT_WORKSPACE_LABEL,
  defaultWorkspacePath,
  defaultWorkspaceRoot,
  workspaceDisplayName,
  workspaceSlug,
  yyyymmdd,
} from "@/lib/harness/workspace";

/**
 * v0.6 workspace anchor rules (S2): pure path/label computation. The main
 * process owns the actual filesystem work — these functions only compute.
 */

describe("workspaceSlug", () => {
  it("folds the first line into lowercase dashes, trimmed to 32 chars", () => {
    expect(workspaceSlug("Build a REST API\nwith tests")).toBe("build-a-rest-api");
    expect(workspaceSlug("  Hello,   World!  ")).toBe("hello-world");
    expect(workspaceSlug("x".repeat(40))).toBe("x".repeat(32));
  });

  it("never produces trailing dashes after the 32-char cut", () => {
    // 35 a-z chars where char 32 sits inside a dash run.
    expect(workspaceSlug("ab ".repeat(12))).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("falls back to 'workspace' for CJK-only or empty ideas (no ascii-fold)", () => {
    expect(workspaceSlug("做一个待办事项应用")).toBe("workspace");
    expect(workspaceSlug("")).toBe("workspace");
    expect(workspaceSlug("  \n---\n")).toBe("workspace");
  });

  it("mixes latin words out of a CJK-heavy idea", () => {
    expect(workspaceSlug("做一个 todo app 工具")).toBe("todo-app");
  });
});

describe("default workspace paths", () => {
  it("root is ~/Prompter/Workspaces and tolerates a trailing separator", () => {
    expect(defaultWorkspaceRoot("C:/Users/dev")).toBe("C:/Users/dev/Prompter/Workspaces");
    expect(defaultWorkspaceRoot("C:/Users/dev/")).toBe("C:/Users/dev/Prompter/Workspaces");
  });

  it("one ignite gets <root>/<slug>-<YYYYMMDD> (S2)", () => {
    expect(defaultWorkspacePath("C:/Users/dev", "todo-app", "20260903")).toBe(
      "C:/Users/dev/Prompter/Workspaces/todo-app-20260903",
    );
  });
});

describe("yyyymmdd — local-time stamp", () => {
  it("pads month and day", () => {
    expect(yyyymmdd(new Date(2026, 8, 3))).toBe("20260903");
    expect(yyyymmdd(new Date(2026, 0, 7))).toBe("20260107");
  });
});

describe("workspaceDisplayName", () => {
  it("shows the folder name for a resolved workspace and the fixed label otherwise", () => {
    expect(workspaceDisplayName("C:/Users/dev/Prompter/Workspaces/todo-app-20260903")).toBe(
      "todo-app-20260903",
    );
    expect(workspaceDisplayName("/home/dev/project-x/")).toBe("project-x");
    expect(workspaceDisplayName(null)).toBe(DEFAULT_WORKSPACE_LABEL);
    expect(workspaceDisplayName(undefined)).toBe(DEFAULT_WORKSPACE_LABEL);
  });
});
