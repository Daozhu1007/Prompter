import { describe, expect, it } from "vitest";
import {
  formatRelativeTime,
  groupByWorkspace,
  sessionWorkspaceKey,
  statusDotOf,
  timeFlowSessions,
} from "@/lib/grouping";
import type { StoredSession } from "@/lib/schemas";

/**
 * Sidebar v3 (v0.6.1) grouping + StatusDot mapping, on top of the IA v2
 * workspace nodes (S7). Timestamps are built relative to a fixed `now`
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
      understanding: null,
      currentQuestion: null,
      pendingAnswer: null,
      history: [],
      checkpoints: [],
      revisingAnswer: null,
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
    expect(nodes[0].label).toBe("Default workspace");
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

// ---------------------------------------------------------------------------
// v0.6.1 Sidebar v3
// ---------------------------------------------------------------------------

describe("groupByWorkspace — known workspaces (v0.6.1 A2)", () => {
  it("materializes registered workspaces without sessions as empty nodes", () => {
    const nodes = groupByWorkspace(
      [session("s", new Date(NOW), WS_A)],
      [],
      ["D:/code/registered-repo", WS_B],
    );
    expect(nodes.map((node) => node.key)).toEqual([
      `ws:${WS_A}`,
      "ws:D:/code/registered-repo",
      `ws:${WS_B}`,
    ]);
    expect(nodes[1].sessions).toHaveLength(0);
    expect(nodes[1].label).toBe("registered-repo");
    expect(nodes[1].isDefault).toBe(false);
  });

  it("never duplicates a node whose workspace already has sessions", () => {
    const nodes = groupByWorkspace([session("s", new Date(NOW), WS_A)], [], [WS_A]);
    expect(nodes).toHaveLength(1);
    expect(nodes[0].sessions.map((s) => s.id)).toEqual(["s"]);
  });

  it("lets an empty known workspace be pinned like any node", () => {
    const nodes = groupByWorkspace([], ["ws:D:/code/registered-repo"], ["D:/code/registered-repo"]);
    expect(nodes).toHaveLength(1);
    expect(nodes[0].pinned).toBe(true);
    expect(nodes[0].sessions).toHaveLength(0);
  });
});

describe("timeFlowSessions — grouped view (v0.6.1 §6.5)", () => {
  it("returns every session newest-first across workspaces without mutating input", () => {
    const a = session("a", new Date(NOW), WS_A);
    const b = session("b", new Date(NOW - 60_000), WS_B);
    const c = session("c", new Date(NOW - 120_000));
    const input = [c, a, b];
    const flow = timeFlowSessions(input);
    expect(flow.map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(flow).not.toBe(input);
    expect(input.map((s) => s.id)).toEqual(["c", "a", "b"]);
  });

  it("keeps ties and empty input deterministic", () => {
    const same = new Date(NOW);
    const x = session("x", same, WS_A);
    const y = session("y", same, WS_B);
    expect(timeFlowSessions([x, y]).map((s) => s.id)).toEqual(["x", "y"]);
    expect(timeFlowSessions([])).toEqual([]);
  });
});

describe("statusDotOf — StatusDot mapping (v0.6.1 §6.2 / A3)", () => {
  function dotSession(
    phase: StoredSession["state"]["phase"],
    run?: StoredSession["run"],
  ): StoredSession {
    const base = session("s", new Date(NOW));
    base.state.phase = phase;
    if (run) base.run = run;
    return base;
  }

  const runOf = (status: "running" | "interrupted" | "stopped" | "exit"): StoredSession["run"] => ({
    harnessId: "zcode",
    status,
    startedAt: "2026-09-03T14:00:00.000Z",
  });

  it("maps the live harness run to the pulsing accent dot", () => {
    expect(statusDotOf(dotSession("done", runOf("running")))).toBe("running");
  });

  it("maps waitingForUser to the amber dot (the awaiting-answer pill case)", () => {
    expect(statusDotOf(dotSession("waitingForUser"))).toBe("waiting");
  });

  it("maps phase=error to red", () => {
    expect(statusDotOf(dotSession("error"))).toBe("error");
  });

  it("merges stopped and interrupted runs into one hollow-gray dot (A3)", () => {
    expect(statusDotOf(dotSession("done", runOf("stopped")))).toBe("stopped");
    expect(statusDotOf(dotSession("done", runOf("interrupted")))).toBe("stopped");
  });

  it("keeps naturally exited runs on their phase dot", () => {
    expect(statusDotOf(dotSession("done", runOf("exit")))).toBe("done");
    expect(statusDotOf(dotSession("waitingForUser", runOf("exit")))).toBe("waiting");
  });

  it("maps transient LLM phases to busy and drafts to idle", () => {
    expect(statusDotOf(dotSession("analyzing"))).toBe("busy");
    expect(statusDotOf(dotSession("questionGenerating"))).toBe("busy");
    expect(statusDotOf(dotSession("updatingIntent"))).toBe("busy");
    expect(statusDotOf(dotSession("compiling"))).toBe("busy");
    expect(statusDotOf(dotSession("idle"))).toBe("idle");
  });
});
