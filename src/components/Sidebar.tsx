"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SIDEBAR_DRAWER_MAX_WIDTH } from "@/lib/constants";
import {
  loadKnownWorkspaces,
  loadSidebarCollapsed,
  loadSidebarView,
  saveKnownWorkspaces,
  saveSidebarCollapsed,
  saveSidebarView,
  type SidebarView,
} from "@/lib/config";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import {
  formatRelativeTime,
  groupByWorkspace,
  sessionWorkspaceKey,
  statusDotOf,
  timeFlowSessions,
  type StatusDotKind,
  type WorkspaceNode,
} from "@/lib/grouping";
import { workspaceDisplayName } from "@/lib/harness/workspace";
import type { StoredSession } from "@/lib/schemas";
import {
  ChevronIcon,
  CopyIcon,
  ExternalIcon,
  FolderIcon,
  GearIcon,
  MoreIcon,
  PlusIcon,
  StarIcon,
  StarOutlineIcon,
  TargetIcon,
  TrashIcon,
} from "./icons";

/*
 * Sidebar v3 (v0.6.1, docs/recon/sidebar-v3/sidebar-v3-spec.md §6):
 *
 *   Brand + collapse toggle (« / Ctrl+B)
 *   [+ New Idea]
 *   Pinned            — pinnedWorkspaces rows, hidden when empty; click
 *                       expands + scrolls to the group (drawer fallback:
 *                       opens the group's latest session)
 *   [Grouped|Projects] [+] — view toggle (config sidebarView; grouped = the
 *                       global time flow, projects = workspace groups) plus
 *                       Add workspace (config knownWorkspaces via the
 *                       desktop folder picker; "Recent workspaces" from
 *                       sessions)
 *   Projects / time flow
 *   Settings          — bottom sticky
 *
 * Rail mode (v0.7.4): purely user-controlled — the persisted sidebarCollapsed
 * preference, toggled by the expanded sidebar's collapse button or Ctrl/Cmd+B.
 * No width breakpoint forces it anymore (≤640px is the off-canvas drawer, not
 * a rail). The rail's top chevron is the explicit Expand control.
 *
 * Rows carry a leading StatusDot (run.status × phase mapping in grouping.ts),
 * an always-visible relative time and a hover-only delete; the old text pills
 * and the permanent × are gone. A2: NO search. Right-click menus: workspace
 * (new idea / open folder / open preview / pin / copy path) and row (open /
 * delete with confirm). Rename, archive, drag and git binding stay out (§7).
 */

const ROW_SHOWN_BY_DEFAULT = 3;
const RECENT_WORKSPACE_LIMIT = 5;

type SidebarMenu =
  | { kind: "workspace"; node: WorkspaceNode; url: string | null; x: number; y: number }
  | { kind: "row"; session: StoredSession; x: number; y: number }
  | { kind: "add"; x: number; y: number };

function titleOf(session: StoredSession): string {
  const idea = session.state.originalIdea?.trim() ?? "";
  if (!idea) return "Untitled session";
  const firstLine = idea.split("\n")[0].trim();
  return firstLine.length > 58 ? `${firstLine.slice(0, 58).trimEnd()}…` : firstLine;
}

/** Rail initial: first grapheme, uppercased (CJK keeps its glyph). */
function initialOf(name: string): string {
  const first = [...name.trim()][0];
  return first ? first.toUpperCase() : "•";
}

function toggleSet(set: Set<string>, key: string): Set<string> {
  const next = new Set(set);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

/** SSR-safe viewport band; the drawer media query lives in constants + globals.css. */
function measureViewport(): "wide" | "drawer" {
  if (typeof window === "undefined") return "wide";
  if (window.matchMedia(`(max-width: ${SIDEBAR_DRAWER_MAX_WIDTH}px)`).matches) return "drawer";
  return "wide";
}

function StatusDot({ kind }: { kind: StatusDotKind }) {
  return <span className={`sidebar-dot sidebar-dot-${kind}`} aria-hidden="true" />;
}

function SessionRow({
  session,
  active,
  now,
  projectLabel,
  onOpen,
  onMenu,
  onDelete,
}: {
  session: StoredSession;
  active: boolean;
  now: number;
  /** Grouped view only: the owning workspace's basename chip. */
  projectLabel?: string;
  onOpen: (id: string) => void;
  onMenu: (session: StoredSession, x: number, y: number) => void;
  onDelete: (session: StoredSession) => void;
}) {
  const dot = statusDotOf(session);
  const title = titleOf(session);
  return (
    <li className={active ? "sidebar-item active" : "sidebar-item"}>
      <button
        type="button"
        className="sidebar-item-main"
        title={session.state.originalIdea ?? title}
        onClick={() => onOpen(session.id)}
        onContextMenu={(event) => {
          event.preventDefault();
          onMenu(session, event.clientX, event.clientY);
        }}
      >
        <StatusDot kind={dot} />
        <span className="sidebar-item-title">{title}</span>
        {dot === "waiting" && <span className="sidebar-item-wait">awaiting answer</span>}
        {projectLabel && (
          <span className="sidebar-item-chip" title={projectLabel}>
            {projectLabel}
          </span>
        )}
        <span className="sidebar-item-time">{formatRelativeTime(session.updatedAt, now)}</span>
      </button>
      <button
        type="button"
        className="sidebar-item-delete"
        aria-label={`Delete session: ${title}`}
        title="Delete session"
        onClick={() => onDelete(session)}
      >
        <TrashIcon width={14} height={14} />
      </button>
    </li>
  );
}

export function Sidebar({
  sessions,
  activeId,
  pinned,
  onNew,
  onOpenSettings,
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
  onNew: (workspacePath?: string) => void;
  onOpenSettings: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onTogglePin: (key: string) => void;
  onOpenFolder: (path: string) => void;
  onOpenPreview: (sessionId: string, url: string | null) => void;
  previewUrlFor: (node: WorkspaceNode) => string | null;
}) {
  const [foldedGroups, setFoldedGroups] = useState<Set<string>>(new Set());
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<SidebarMenu | null>(null);
  const [view, setView] = useState<SidebarView>(() => loadSidebarView());
  const [userCollapsed, setUserCollapsed] = useState(() => loadSidebarCollapsed());
  const [known, setKnown] = useState<string[]>(() => loadKnownWorkspaces());
  const [viewport, setViewport] = useState<"wide" | "drawer">(() => measureViewport());
  const [desktopAvailable] = useState(() => getDesktopBridge() !== null);
  const [pendingLocate, setPendingLocate] = useState<string | null>(null);
  const groupRefs = useRef(new Map<string, HTMLDivElement>());

  const now = Date.now();
  const sorted = timeFlowSessions(sessions);
  const nodes = groupByWorkspace(sorted, pinned, known);
  const pinnedNodes = nodes.filter((node) => node.pinned);
  const activeSession = activeId ? (sessions.find((entry) => entry.id === activeId) ?? null) : null;
  const showEmptyState = sorted.length === 0 && known.length === 0;
  // v0.7.4: the rail is user-controlled, never forced by a width breakpoint —
  // desktop/tablet-ish widths default to the full sidebar and the rail only
  // appears via the persisted sidebarCollapsed preference. The ≤640px drawer
  // viewport keeps rendering the full sidebar off-canvas (no rail).
  const rail = viewport === "wide" && userCollapsed;

  const changeView = useCallback((next: SidebarView) => {
    setView(next);
    saveSidebarView(next);
  }, []);

  const toggleRail = useCallback(() => {
    setUserCollapsed((current) => {
      const next = !current;
      saveSidebarCollapsed(next);
      return next;
    });
  }, []);

  /** Rail's explicit Expand control (v0.7.4) — deterministic, always expands. */
  const expandSidebar = useCallback(() => {
    setUserCollapsed(false);
    saveSidebarCollapsed(false);
  }, []);

  useEffect(() => {
    const drawerMq = window.matchMedia(`(max-width: ${SIDEBAR_DRAWER_MAX_WIDTH}px)`);
    const apply = () => setViewport(measureViewport());
    apply();
    drawerMq.addEventListener("change", apply);
    return () => drawerMq.removeEventListener("change", apply);
  }, []);

  // A1: Ctrl+B (Cmd+B on mac) collapses/expands the sidebar — kept as a
  // convenience; the rail's Expand button is the discoverable affordance.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        toggleRail();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleRail]);

  // Pinned-row click: switch to Projects, unfold, then scroll into view.
  useEffect(() => {
    if (!pendingLocate) return;
    if (!nodes.some((node) => node.key === pendingLocate)) {
      setPendingLocate(null);
      return;
    }
    const el = groupRefs.current.get(pendingLocate);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      setPendingLocate(null);
    }
  }, [pendingLocate, view, nodes]);

  const locateNode = (key: string) => {
    if (viewport !== "wide") {
      // Drawer viewport: scroll-into-view is moot while off-canvas — fall
      // back to the spec's alternative of opening the latest session.
      const latest = nodes.find((node) => node.key === key)?.sessions[0];
      if (latest) onOpen(latest.id);
      return;
    }
    setUserCollapsed(false);
    saveSidebarCollapsed(false);
    changeView("projects");
    setFoldedGroups((current) => {
      const next = new Set(current);
      next.delete(key);
      return next;
    });
    setPendingLocate(key);
  };

  const confirmDelete = (session: StoredSession) => {
    if (window.confirm(`Delete session "${titleOf(session)}"? This cannot be undone.`)) {
      onDelete(session.id);
    }
  };

  const registerKnown = (paths: string[]) => {
    setKnown(paths);
    saveKnownWorkspaces(paths);
  };

  const pickWorkspace = async () => {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    const picked = await bridge.pickWorkspaceFolder();
    if (!picked) return;
    registerKnown(known.includes(picked) ? known : [...known, picked]);
    changeView("projects");
  };

  const recentWorkspacePaths = () => {
    const result: string[] = [];
    for (const session of sorted) {
      const path = session.workspacePath;
      if (!path || known.includes(path) || result.includes(path)) continue;
      result.push(path);
      if (result.length >= RECENT_WORKSPACE_LIMIT) break;
    }
    return result;
  };

  if (rail) {
    const activeTitle = activeSession ? titleOf(activeSession) : null;
    return (
      <nav className="sidebar sidebar-rail" aria-label="Session history">
        <button
          type="button"
          className="sidebar-rail-expand"
          aria-label="Expand sidebar"
          title="Expand sidebar (Ctrl+B)"
          onClick={expandSidebar}
        >
          <ChevronIcon width={14} height={14} />
        </button>
        <div className="sidebar-rail-head" title={activeTitle ?? "Prompter"}>
          {activeTitle ?? <TargetIcon className="brand-icon" width={16} height={16} />}
        </div>
        <button
          type="button"
          className="btn btn-primary sidebar-rail-new"
          aria-label="New Idea"
          title="New Idea"
          onClick={() => onNew()}
        >
          <PlusIcon width={16} height={16} />
        </button>
        {pinnedNodes.map((node) => (
          <button
            key={node.key}
            type="button"
            className="sidebar-rail-item"
            title={`Pinned · ${node.label}`}
            aria-label={node.label}
            onClick={() => locateNode(node.key)}
          >
            {initialOf(node.label)}
          </button>
        ))}
        {activeSession && (
          <button
            type="button"
            className="sidebar-rail-item sidebar-rail-active"
            title={titleOf(activeSession)}
            aria-label="Current session"
            onClick={() => locateNode(sessionWorkspaceKey(activeSession))}
          >
            {initialOf(titleOf(activeSession))}
          </button>
        )}
        <div className="sidebar-rail-spacer" />
        <button
          type="button"
          className="sidebar-rail-settings"
          aria-label="Settings"
          title="Settings"
          onClick={onOpenSettings}
        >
          <GearIcon width={15} height={15} />
        </button>
      </nav>
    );
  }

  return (
    <nav className="sidebar" aria-label="Session history">
      <div className="sidebar-brand">
        <TargetIcon className="brand-icon" />
        <span className="brand-name">Prompter</span>
        <button
          type="button"
          className="sidebar-collapse"
          aria-label="Collapse sidebar"
          title="Collapse sidebar (Ctrl+B)"
          onClick={toggleRail}
        >
          <ChevronIcon width={14} height={14} />
        </button>
      </div>

      <button type="button" className="btn btn-primary sidebar-new" onClick={() => onNew()}>
        <PlusIcon width={16} height={16} /> New Idea
      </button>

      {pinnedNodes.length > 0 && (
        <section className="sidebar-section" aria-label="Pinned workspaces">
          <h2 className="sidebar-heading">Pinned</h2>
          <ul className="sidebar-list">
            {pinnedNodes.map((node) => (
              <li key={node.key} className="sidebar-pinned">
                <button
                  type="button"
                  className="sidebar-pinned-main"
                  title={node.workspacePath ?? node.label}
                  onClick={() => locateNode(node.key)}
                >
                  <FolderIcon className="sidebar-pinned-folder" width={14} height={14} />
                  <span className="sidebar-pinned-name">{node.label}</span>
                  <span className="sidebar-node-count">{node.sessions.length}</span>
                </button>
                <button
                  type="button"
                  className="sidebar-pinned-unpin"
                  aria-label={`Unpin ${node.label}`}
                  title="Unpin workspace"
                  onClick={() => onTogglePin(node.key)}
                >
                  <StarIcon width={13} height={13} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="sidebar-viewrow">
        <div className="sidebar-viewtoggle" role="tablist" aria-label="Sidebar view">
          <button
            type="button"
            role="tab"
            aria-selected={view === "grouped"}
            title="Grouped: by time"
            onClick={() => changeView("grouped")}
          >
            Grouped
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "projects"}
            title="Projects: by workspace"
            onClick={() => changeView("projects")}
          >
            Projects
          </button>
        </div>
        <button
          type="button"
          className="sidebar-add"
          aria-label="Add workspace"
          title="Add workspace"
          onClick={(event) => setMenu({ kind: "add", x: event.clientX, y: event.clientY })}
        >
          <PlusIcon width={14} height={14} />
        </button>
      </div>

      {showEmptyState && (
        <div className="sidebar-empty-state">
          <TargetIcon className="sidebar-empty-icon" width={22} height={22} />
          <p className="sidebar-empty-title">Start with a small idea</p>
          <p className="sidebar-empty-hint">
            Describe it in the composer and press Ctrl/Cmd+Enter.
          </p>
        </div>
      )}

      {view === "projects" ? (
        <section className="sidebar-section" aria-label="Projects">
          {!showEmptyState && <h2 className="sidebar-heading">Projects</h2>}
          {nodes.map((node) => {
            const isFolded = foldedGroups.has(node.key);
            const isExpandedAll = expandedGroups.has(node.key);
            const shown = isExpandedAll ? node.sessions : node.sessions.slice(0, ROW_SHOWN_BY_DEFAULT);
            const url = previewUrlFor(node);
            return (
              <div
                key={node.key}
                className="sidebar-group"
                ref={(el) => {
                  if (el) groupRefs.current.set(node.key, el);
                  else groupRefs.current.delete(node.key);
                }}
              >
                <div className="sidebar-node">
                  <button
                    type="button"
                    className="sidebar-node-main"
                    aria-expanded={!isFolded}
                    title={node.workspacePath ?? node.label}
                    onClick={() => setFoldedGroups((current) => toggleSet(current, node.key))}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      setMenu({ kind: "workspace", node, url, x: event.clientX, y: event.clientY });
                    }}
                  >
                    <span className={`sidebar-node-caret${isFolded ? " collapsed" : ""}`}>
                      <ChevronIcon width={12} height={12} />
                    </span>
                    <FolderIcon className="sidebar-node-folder" width={14} height={14} />
                    <span className="sidebar-node-label">{node.label}</span>
                    <span className="sidebar-node-count">{node.sessions.length}</span>
                  </button>
                  <span className="sidebar-node-actions">
                    <button
                      type="button"
                      className="sidebar-node-action"
                      aria-label={`New idea in ${node.label}`}
                      title={`New idea in ${node.label}`}
                      onClick={() => onNew(node.workspacePath ?? undefined)}
                    >
                      <PlusIcon width={13} height={13} />
                    </button>
                    <button
                      type="button"
                      className="sidebar-node-action"
                      aria-label={`${node.label} options`}
                      title="Workspace options"
                      onClick={(event) =>
                        setMenu({ kind: "workspace", node, url, x: event.clientX, y: event.clientY })
                      }
                    >
                      <MoreIcon width={14} height={14} />
                    </button>
                  </span>
                </div>

                {!isFolded && (
                  <ul className="sidebar-list">
                    {node.sessions.length === 0 ? (
                      <li>
                        <button
                          type="button"
                          className="sidebar-group-empty"
                          onClick={() => onNew(node.workspacePath ?? undefined)}
                        >
                          No tasks yet · New idea +
                        </button>
                      </li>
                    ) : (
                      shown.map((session) => (
                        <SessionRow
                          key={session.id}
                          session={session}
                          active={session.id === activeId}
                          now={now}
                          onOpen={onOpen}
                          onMenu={(target, x, y) => setMenu({ kind: "row", session: target, x, y })}
                          onDelete={confirmDelete}
                        />
                      ))
                    )}
                    {node.sessions.length > ROW_SHOWN_BY_DEFAULT && (
                      <li>
                        <button
                          type="button"
                          className="sidebar-show-more"
                          onClick={() => setExpandedGroups((current) => toggleSet(current, node.key))}
                        >
                          {isExpandedAll
                            ? "Show less"
                            : `Show more (${node.sessions.length - ROW_SHOWN_BY_DEFAULT})`}
                        </button>
                      </li>
                    )}
                  </ul>
                )}
              </div>
            );
          })}
        </section>
      ) : (
        <section className="sidebar-section" aria-label="All sessions by time">
          {sorted.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              active={session.id === activeId}
              now={now}
              projectLabel={workspaceDisplayName(session.workspacePath)}
              onOpen={onOpen}
              onMenu={(target, x, y) => setMenu({ kind: "row", session: target, x, y })}
              onDelete={confirmDelete}
            />
          ))}
        </section>
      )}

      <div className="sidebar-footer">
        <button type="button" className="sidebar-settings" onClick={onOpenSettings}>
          <GearIcon width={14} height={14} /> Settings
        </button>
      </div>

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
            {menu.kind === "workspace" && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onNew(menu.node.workspacePath ?? undefined);
                    setMenu(null);
                  }}
                >
                  <PlusIcon width={14} height={14} /> New idea
                  {menu.node.isDefault ? "" : " (in this workspace)"}
                </button>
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
                    if (menu.url && menu.node.sessions[0]) {
                      onOpenPreview(menu.node.sessions[0].id, menu.url);
                    }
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
                      <StarIcon width={14} height={14} /> Unpin workspace
                    </>
                  ) : (
                    <>
                      <StarOutlineIcon width={14} height={14} /> Pin workspace
                    </>
                  )}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!menu.node.workspacePath}
                  title={menu.node.workspacePath ?? "Nothing to copy"}
                  onClick={() => {
                    if (menu.node.workspacePath) void navigator.clipboard?.writeText(menu.node.workspacePath);
                    setMenu(null);
                  }}
                >
                  <CopyIcon width={14} height={14} /> Copy path
                </button>
              </>
            )}
            {menu.kind === "row" && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onOpen(menu.session.id);
                    setMenu(null);
                  }}
                >
                  <ChevronIcon width={14} height={14} /> Open
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    confirmDelete(menu.session);
                    setMenu(null);
                  }}
                >
                  <TrashIcon width={14} height={14} /> Delete
                </button>
              </>
            )}
            {menu.kind === "add" && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!desktopAvailable}
                  title={desktopAvailable ? undefined : "Requires the desktop app"}
                  onClick={() => {
                    void pickWorkspace();
                    setMenu(null);
                  }}
                >
                  <FolderIcon width={14} height={14} /> Open existing workspace…
                </button>
                {recentWorkspacePaths().length > 0 && (
                  <p className="sidebar-menu-label">Recent workspaces</p>
                )}
                {recentWorkspacePaths().map((path) => (
                  <button
                    key={path}
                    type="button"
                    role="menuitem"
                    title={path}
                    onClick={() => {
                      registerKnown([...known, path]);
                      changeView("projects");
                      setMenu(null);
                    }}
                  >
                    <FolderIcon width={14} height={14} /> {workspaceDisplayName(path)}
                  </button>
                ))}
              </>
            )}
          </div>
        </>
      )}
    </nav>
  );
}
