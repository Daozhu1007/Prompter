"use client";

import type { Phase, StoredSession } from "@/lib/schemas";
import { groupSessionsByDay } from "@/lib/grouping";
import { PlusIcon, TargetIcon } from "./icons";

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

/**
 * The Intent Workbench history (V5): a "+ New Idea" action on top, then every
 * started session as a compact row grouped Today / Yesterday / Earlier by
 * updatedAt. Clicking a row restores its state; an entry interrupted mid-LLM
 * (transient phase) re-triggers the interrupted call automatically on open
 * (self-healing). The delete action surfaces on hover/focus.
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
  const sorted = [...sessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const groups = groupSessionsByDay(sorted, Date.now());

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

      {groups.map((group) => (
        <div key={group.label} className="sidebar-group">
          <p className="sidebar-heading">{group.label}</p>
          <ul className="sidebar-list">
            {group.sessions.map((session) => {
              const status = STATUS[session.state.phase];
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
                    <span className={`pill sidebar-status sidebar-status-${status.tone}`}>
                      {status.label}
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
          </ul>
        </div>
      ))}
    </nav>
  );
}
