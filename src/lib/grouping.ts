import { DEFAULT_WORKSPACE_LABEL, workspaceDisplayName } from "./harness/workspace";
import type { StoredSession } from "./schemas";

/*
 * Sidebar IA v2 (S7): sessions group under WORKSPACE/PROJECT nodes, replacing
 * the v0.5 day grouping (time becomes row metadata via formatRelativeTime).
 *
 * Pure and deterministic. Node key: "default" for sessions without a
 * workspacePath (never ignited), else the workspace path. Node order:
 * pinned nodes first (in pin order), then the default node, then custom
 * workspaces by their most recent session. Sessions inside a node are
 * newest-first by updatedAt.
 */

export type WorkspaceNode = {
  key: string;
  label: string;
  workspacePath: string | null;
  isDefault: boolean;
  pinned: boolean;
  sessions: StoredSession[];
};

export function sessionWorkspaceKey(session: StoredSession): string {
  return session.workspacePath ? `ws:${session.workspacePath}` : "default";
}

/**
 * Groups sessions into workspace nodes. `pinned` holds node keys in pin
 * order; unknown pinned keys produce no node. Newest-first within groups.
 *
 * v0.6.1: `knownPaths` are workspaces registered via [Add workspace] that may
 * have no sessions yet — each becomes an empty node (so the group renders
 * with its empty-state CTA) unless a session already produced the same node.
 */
export function groupByWorkspace(
  sessions: StoredSession[],
  pinned: string[],
  knownPaths: string[] = [],
): WorkspaceNode[] {
  const byKey = new Map<string, WorkspaceNode>();

  for (const session of sessions) {
    const key = sessionWorkspaceKey(session);
    const isDefault = !session.workspacePath;
    let node = byKey.get(key);
    if (!node) {
      node = {
        key,
        label: isDefault ? DEFAULT_WORKSPACE_LABEL : workspaceDisplayName(session.workspacePath),
        workspacePath: session.workspacePath ?? null,
        isDefault,
        pinned: false,
        sessions: [],
      };
      byKey.set(key, node);
    }
    node.sessions.push(session);
  }

  for (const knownPath of knownPaths) {
    const key = `ws:${knownPath}`;
    if (!byKey.has(key)) {
      byKey.set(key, {
        key,
        label: workspaceDisplayName(knownPath),
        workspacePath: knownPath,
        isDefault: false,
        pinned: false,
        sessions: [],
      });
    }
  }

  const nodes = [...byKey.values()];
  for (const node of nodes) {
    node.pinned = pinned.includes(node.key);
    node.sessions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  const pinnedNodes = pinned
    .map((key) => byKey.get(key))
    .filter((node): node is WorkspaceNode => Boolean(node));
  const rest = nodes
    .filter((node) => !node.pinned)
    .sort((a, b) => {
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      const aLatest = a.sessions[0]?.updatedAt ?? "";
      const bLatest = b.sessions[0]?.updatedAt ?? "";
      return bLatest.localeCompare(aLatest);
    });

  return [...pinnedNodes, ...rest];
}

/**
 * v0.6.1 grouped view (§6.5): the global time flow — every session across
 * workspaces, newest-first by updatedAt. Pure; no date headers are invented.
 */
export function timeFlowSessions(sessions: StoredSession[]): StoredSession[] {
  return [...sessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

// ---------------------------------------------------------------------------
// StatusDot mapping (v0.6.1 §6.2 / A3): run.status × phase → one dot kind.
// Replaces the v0.6 text pills. `stopped` and `interrupted` runs merge into a
// single hollow-gray "stopped" dot — the Ignite card owns [Re-ignite].
// ---------------------------------------------------------------------------

export type StatusDotKind =
  | "running" // live harness child → pulsing accent dot
  | "waiting" // phase=waitingForUser → amber dot + "awaiting answer" mini pill
  | "error" // phase=error → red dot
  | "stopped" // run stopped/interrupted (merged per A3) → hollow gray dot
  | "done" // phase=done → gray dot
  | "busy" // transient LLM phase (analyzing/…) → pulsing accent dot
  | "idle"; // draft → faint dot

const TRANSIENT_PHASES: ReadonlySet<string> = new Set([
  "analyzing",
  "questionGenerating",
  "updatingIntent",
  "compiling",
]);

/**
 * Precedence follows spec §6.2: live run > awaiting answer > error >
 * stopped/interrupted > done > transient LLM work > idle draft.
 */
export function statusDotOf(session: StoredSession): StatusDotKind {
  if (session.run?.status === "running") return "running";
  const phase = session.state.phase;
  if (phase === "waitingForUser") return "waiting";
  if (phase === "error") return "error";
  if (session.run?.status === "stopped" || session.run?.status === "interrupted") return "stopped";
  if (phase === "done") return "done";
  if (TRANSIENT_PHASES.has(phase)) return "busy";
  return "idle";
}

/**
 * Row metadata (S7): compact relative time against the injected `now`.
 * Deterministic and locale-agnostic (matches the English UI); unparseable
 * timestamps degrade to an em dash instead of "NaN ago".
 */
export function formatRelativeTime(iso: string, now: number): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "—";
  const seconds = Math.max(0, Math.round((now - parsed) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}
