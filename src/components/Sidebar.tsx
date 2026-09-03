"use client";

import { useState } from "react";
import type { StoredSession } from "@/lib/schemas";
import { formatRelativeTime, groupByWorkspace, type WorkspaceNode } from "@/lib/grouping";
import {
  ChevronIcon,
  FolderIcon,
  ExternalIcon,
  PlusIcon,
  StarIcon,
  StarOutlineIcon,
  TargetIcon,
} from "./icons";

/*
 * Sidebar IA v2 (S7): "+ New Idea" on top, then sessions grouped under
 * workspace/project nodes (folder name; sessions never ignited sit under the
 * "Prompter 默认工作区" node). Nodes are pinnable (pinnedWorkspaces in the
 * config document) and collapsible; a right-click context menu offers
 * [Open folder] / [Open preview]. Task rows show the truncated idea, the
 * status pill (⟳ running / clarifying / Ready / error) and relative time;
 * day-grouping is replaced (time is row metadata now).
 */

const ROW_SHOWN_BY_DEFAULT = 3;

type RowStatus = { label: string; tone: "muted" | "busy" | "ok" | "error" };

function rowStatusOf(session: StoredSession): RowStatus {
  if (session.run?.status === "running") return { label: "⟳ Running", tone: "busy" };
  // "interrupted" runs keep the phase-based pill — the Ignite card owns the
  // [Re-ignite] affordance (S6), the row must not claim a live agent.
  const phase = session.state.phase;
  if (phase === "error") return { label: "Error", tone: "error" };
  if (phase === "done") return { label: "Ready", tone: "ok" };
  if (phase === "idle") return { label: "Draft", tone: "muted" };
  return { label: "Clarifying", tone: "busy" };
}

function titleOf(session: StoredSession): string {
  const idea = session.state.originalIdea?.trim() ?? "";
  if (!idea) return "Untitled session";
  const firstLine = idea.split("\n")[0].trim();
  return firstLine.length > 58 ? `${firstLine.slice(0, 58).trimEnd()}…` : firstLine;
}

export function Sidebar({
  sessions,
  activeId,
  pinned,
  onNew,
  onOpen,
  onDelete,
  onTogglePin,
  onOpenFolder,
  onOpenPreview,
  previewUrlFor,
}: {
  sessions: StoredSession[];
  activeId: string | null;
  pinned: string[];
  onNew: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onTogglePin: (key: string) => void;
  onOpenFolder: (path: string) => void;
  onOpenPreview: (sessionId: string, url: string | null) => void;
  previewUrlFor: (node: WorkspaceNode) => string | null;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ node: WorkspaceNode; url: string | null; x: number; y: number } | null>(null);

  const now = Date.now();
  const sorted = [...sessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const nodes = groupByWorkspace(sorted, pinned);

  const toggle = (set: Set<string>, key: string): Set<string> => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  };

  return (
    <nav className="sidebar" aria-label="Session history">
      <div className="sidebar-brand">
        <TargetIcon className="brand-icon" />
        <span className="brand-name">Prompter</span>
      </div>

      <button type="button" className="btn btn-primary sidebar-new" onClick={onNew}>
        <PlusIcon width={16} height={16} /> New Idea
      </button>

      {sorted.length === 0 && <p className="sidebar-empty">No sessions yet.</p>}

      {nodes.map((node) => {
        const isCollapsed = collapsed.has(node.key);
        const isExpanded = expanded.has(node.key);
        const shown = isExpanded ? node.sessions : node.sessions.slice(0, ROW_SHOWN_BY_DEFAULT);
        const url = previewUrlFor(node);
        return (
          <div key={node.key} className="sidebar-group">
            <div className="sidebar-node">
              <button
                type="button"
                className="sidebar-node-main"
                aria-expanded={!isCollapsed}
                title={node.workspacePath ?? node.label}
                onClick={() => setCollapsed((current) => toggle(current, node.key))}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setMenu({ node, url: previewUrlFor(node), x: event.clientX, y: event.clientY });
                }}
              >
                <span className={`sidebar-node-caret${isCollapsed ? " collapsed" : ""}`}>
                  <ChevronIcon width={12} height={12} />
                </span>
                <span className="sidebar-node-label">{node.label}</span>
                <span className="sidebar-node-count">{node.sessions.length}</span>
              </button>
              <button
                type="button"
                className="sidebar-node-pin"
                aria-label={node.pinned ? `Unpin ${node.label}` : `Pin ${node.label}`}
                aria-pressed={node.pinned}
                title={node.pinned ? "Unpin workspace" : "Pin workspace"}
                onClick={() => onTogglePin(node.key)}
              >
                {node.pinned ? <StarIcon width={13} height={13} /> : <StarOutlineIcon width={13} height={13} />}
              </button>
            </div>

            {!isCollapsed && (
              <ul className="sidebar-list">
                {shown.map((session) => {
                  const status = rowStatusOf(session);
                  return (
                    <li
                      key={session.id}
                      className={session.id === activeId ? "sidebar-item active" : "sidebar-item"}
                    >
                      <button
                        type="button"
                        className="sidebar-item-main"
                        onClick={() => onOpen(session.id)}
                        title={session.state.originalIdea ?? titleOf(session)}
                      >
                        <span className="sidebar-item-title">{titleOf(session)}</span>
                        <span className="sidebar-item-meta">
                          <span className={`pill sidebar-status sidebar-status-${status.tone}`}>
                            {status.label}
                          </span>
                          <span className="sidebar-item-time">
                            {formatRelativeTime(session.updatedAt, now)}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="sidebar-item-delete"
                        aria-label={`Delete session: ${titleOf(session)}`}
                        title="Delete session"
                        onClick={() => onDelete(session.id)}
                      >
                        ×
                      </button>
                    </li>
                  );
                })}
                {node.sessions.length > ROW_SHOWN_BY_DEFAULT && (
                  <li>
                    <button
                      type="button"
                      className="sidebar-show-more"
                      onClick={() => setExpanded((current) => toggle(current, node.key))}
                    >
                      {isExpanded ? "Show less" : `Show more (${node.sessions.length - ROW_SHOWN_BY_DEFAULT})`}
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>
        );
      })}

      {menu && (
        <>
          <div
            className="sidebar-menu-scrim"
            onClick={() => setMenu(null)}
            onContextMenu={(event) => {
              event.preventDefault();
              setMenu(null);
            }}
          />
          <div className="sidebar-menu" role="menu" style={{ left: menu.x, top: menu.y }}>
            <button
              type="button"
              role="menuitem"
              disabled={!menu.node.workspacePath}
              title={menu.node.workspacePath ?? "This workspace has no folder yet"}
              onClick={() => {
                if (menu.node.workspacePath) onOpenFolder(menu.node.workspacePath);
                setMenu(null);
              }}
            >
              <FolderIcon width={14} height={14} /> Open folder
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!menu.url}
              title={menu.url ?? "No localhost URL detected in this workspace"}
              onClick={() => {
                if (menu.url && menu.node.sessions[0]) onOpenPreview(menu.node.sessions[0].id, menu.url);
                setMenu(null);
              }}
            >
              <ExternalIcon width={14} height={14} /> Open preview
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onTogglePin(menu.node.key);
                setMenu(null);
              }}
            >
              {menu.node.pinned ? (
                <>
                  <StarOutlineIcon width={14} height={14} /> Unpin workspace
                </>
              ) : (
                <>
                  <StarIcon width={14} height={14} /> Pin workspace
                </>
              )}
            </button>
          </div>
        </>
      )}
    </nav>
  );
}
