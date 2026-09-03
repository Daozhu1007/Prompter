import { describe, expect, it } from "vitest";
import { formatRelativeTime, groupByWorkspace, sessionWorkspaceKey } from "@/lib/grouping";
import type { StoredSession } from "@/lib/schemas";

/**
 * Sidebar IA v2 (S7): sessions group under workspace/project nodes, replacing
 * the v0.5 day grouping. Timestamps are built relative to a fixed `now`
 * (2026-09-03, 15:00 local) so ordering and relative time are deterministic.
 */

const NOW = new Date(2026, 8, 3, 15, 0, 0, 0).getTime(); // local 2026-09-03 15:00

function session(id: string, updatedAt: Date, workspacePath?: string): StoredSession {
  return {
    id,
    createdAt: updatedAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    ...(workspacePath ? { workspacePath } : {}),
    state: {
      phase: "idle",
      attempt: 0,
      originalIdea: `idea ${id}`,
      sources: [],
      intent: null,
      currentQuestion: null,
      pendingAnswer: null,
      history: [],
      gapAssessment: null,
      artifact: null,
      artifactMarkdown: null,
      reshuffleCount: 0,
      error: null,
      noDeltaStreak: 0,
      notice: null,
    },
  };
}

const WS_A = "D:/work/project-a";
const WS_B = "D:/work/project-b";

describe("groupByWorkspace — IA v2 nodes", () => {
  it("groups sessions under their workspace path; never-ignited sessions share the default node", () => {
    const nodes = groupByWorkspace(
      [
        session("ignited", new Date(NOW), `${WS_A}`),
        session("fresh1", new Date(NOW - 60_000)),
        session("fresh2", new Date(NOW - 120_000)),
        session("other", new Date(NOW - 180_000), WS_B),
      ],
      [],
    );

    // Custom nodes order by their most recent session (A is newer than B).
    expect(nodes.map((node) => node.key)).toEqual(["default", `ws:${WS_A}`, `ws:${WS_B}`]);
    expect(nodes[0].label).toBe("Prompter 默认工作区");
    expect(nodes[0].isDefault).toBe(true);
    expect(nodes[0].sessions.map((s) => s.id)).toEqual(["fresh1", "fresh2"]);
    expect(nodes[1].label).toBe("project-a");
  });

  it("sorts sessions newest-first inside every node regardless of input order", () => {
    const nodes = groupByWorkspace(
      [
        session("old", new Date(NOW - 90_000), WS_A),
        session("new", new Date(NOW), WS_A),
        session("mid", new Date(NOW - 30_000), WS_A),
      ],
      [],
    );
    expect(nodes).toHaveLength(1);
    expect(nodes[0].sessions.map((s) => s.id)).toEqual(["new", "mid", "old"]);
  });

  it("puts pinned nodes first in pin order, then the default node, then custom by recency", () => {
    const nodes = groupByWorkspace(
      [
        session("b1", new Date(NOW - 10_000), WS_B),
        session("never", new Date(NOW - 5_000)),
        session("a1", new Date(NOW - 20_000), WS_A),
      ],
      [`ws:${WS_A}`, "default"],
    );

    expect(nodes.map((node) => node.key)).toEqual([`ws:${WS_A}`, "default", `ws:${WS_B}`]);
    expect(nodes[0].pinned).toBe(true);
    expect(nodes[1].pinned).toBe(true);
    expect(nodes[2].pinned).toBe(false);
  });

  it("drops pinned keys that match no node and is deterministic under them", () => {
    const nodes = groupByWorkspace([session("s", new Date(NOW), WS_A)], ["ws:D:/gone"]);
    expect(nodes.map((node) => node.key)).toEqual([`ws:${WS_A}`]);
    expect(groupByWorkspace([], [`ws:${WS_A}`])).toEqual([]);
  });

  it("labels a node by the folder name of the workspace path and carries its path", () => {
    const [node] = groupByWorkspace([session("s", new Date(NOW), "C:/Users/dev/My App")], []);
    expect(node.label).toBe("My App");
    expect(node.workspacePath).toBe("C:/Users/dev/My App");
    expect(node.isDefault).toBe(false);
  });

  it("keys a workspace session off its path (same folder → same node)", () => {
    expect(sessionWorkspaceKey(session("x", new Date(NOW), WS_A))).toBe(`ws:${WS_A}`);
    expect(sessionWorkspaceKey(session("y", new Date(NOW)))).toBe("default");
  });
});

describe("formatRelativeTime — row metadata", () => {
  it("renders compact buckets: just now, minutes, hours, days", () => {
    expect(formatRelativeTime(new Date(NOW - 30_000).toISOString(), NOW)).toBe("just now");
    expect(formatRelativeTime(new Date(NOW - 5 * 60_000).toISOString(), NOW)).toBe("5m ago");
    expect(formatRelativeTime(new Date(NOW - 3 * 3_600_000).toISOString(), NOW)).toBe("3h ago");
    expect(formatRelativeTime(new Date(NOW - 2 * 86_400_000).toISOString(), NOW)).toBe("2d ago");
  });

  it("clamps future timestamps to just now and degrades unparseable input", () => {
    expect(formatRelativeTime(new Date(NOW + 60_000).toISOString(), NOW)).toBe("just now");
    expect(formatRelativeTime("not-a-date", NOW)).toBe("—");
  });
});
