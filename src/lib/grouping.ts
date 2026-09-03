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
 */
export function groupByWorkspace(sessions: StoredSession[], pinned: string[]): WorkspaceNode[] {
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
