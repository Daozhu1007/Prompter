"use client";

import type { Phase, StoredSession } from "@/lib/schemas";

const STATUS: Record<Phase, { label: string; tone: "muted" | "busy" | "ok" | "error" }> = {
  idle: { label: "Draft", tone: "muted" },
  analyzing: { label: "Analyzing…", tone: "busy" },
  questionGenerating: { label: "Thinking…", tone: "busy" },
  waitingForUser: { label: "Needs input", tone: "busy" },
  updatingIntent: { label: "Updating…", tone: "busy" },
  compiling: { label: "Compiling…", tone: "busy" },
  done: { label: "Ready", tone: "ok" },
  error: { label: "Failed", tone: "error" },
};

function titleOf(session: StoredSession): string {
  const idea = session.state.originalIdea?.trim() ?? "";
  if (!idea) return "Untitled session";
  const firstLine = idea.split("\n")[0].trim();
  return firstLine.length > 58 ? `${firstLine.slice(0, 58).trimEnd()}…` : firstLine;
}

function relativeTime(iso: string, now: number): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(then).toLocaleDateString();
}

/**
 * The Intent Workbench history: every started session, newest first. Clicking
 * an entry restores its state; an entry interrupted mid-LLM (transient phase)
 * re-triggers the interrupted call automatically on open (self-healing).
 */
export function Sidebar({
  sessions,
  activeId,
  onNew,
  onOpen,
  onDelete,
}: {
  sessions: StoredSession[];
  activeId: string | null;
  onNew: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const now = Date.now();
  const sorted = [...sessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <nav className="sidebar" aria-label="Session history">
      <button type="button" className="btn btn-primary sidebar-new" onClick={onNew}>
        + New Idea
      </button>

      <p className="sidebar-heading">History</p>

      {sorted.length === 0 && <p className="sidebar-empty">No sessions yet.</p>}

      <ul className="sidebar-list">
        {sorted.map((session) => {
          const status = STATUS[session.state.phase];
          return (
            <li key={session.id} className={session.id === activeId ? "sidebar-item active" : "sidebar-item"}>
              <button
                type="button"
                className="sidebar-item-main"
                onClick={() => onOpen(session.id)}
                title={session.state.originalIdea ?? titleOf(session)}
              >
                <span className="sidebar-item-title">{titleOf(session)}</span>
                <span className="sidebar-item-meta">
                  <span className={`pill sidebar-status sidebar-status-${status.tone}`}>{status.label}</span>
                  <time dateTime={session.updatedAt}>{relativeTime(session.updatedAt, now)}</time>
                </span>
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-icon sidebar-item-delete"
                aria-label={`Delete session: ${titleOf(session)}`}
                title="Delete session"
                onClick={() => onDelete(session.id)}
              >
                ×
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
