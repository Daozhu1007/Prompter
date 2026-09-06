"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { TheaterEvent } from "@/lib/harness/theater";
import { CloseIcon, ExternalIcon, FolderIcon, StopIcon } from "./icons";

/*
 * v0.6 Theater (S4): the live surface of a dispatched harness run — event
 * stream (thinking/tool/file/text/status/url), the workspace file tree
 * growing out of file events, [Open Preview] for a detected localhost URL,
 * and [Stop]. Presentational only: the event state is owned by App.
 */

export type TheaterFiles = Record<string, "add" | "change" | "unlink">;

export type TheaterState = {
  events: TheaterEvent[];
  files: TheaterFiles;
  lastUrl: string | null;
  running: boolean;
  exitCode: number | null;
};

export function emptyTheater(): TheaterState {
  return { events: [], files: {}, lastUrl: null, running: true, exitCode: null };
}

/** Cap kept deliberately small — a run can produce thousands of deltas. */
export const MAX_THEATER_EVENTS = 800;

type FileNode = {
  name: string;
  children: Map<string, FileNode>;
  badge: "add" | "change" | "unlink" | null;
};

function buildTree(files: TheaterFiles): FileNode {
  const root: FileNode = { name: "", children: new Map(), badge: null };
  const entries = Object.entries(files);
  // Cap the render: pathological runs must not take the panel down.
  for (const [filePath, change] of entries.slice(0, 400)) {
    const parts = filePath.split("/").filter(Boolean);
    let node = root;
    for (let i = 0; i < parts.length; i += 1) {
      const name = parts[i];
      let child = node.children.get(name);
      if (!child) {
        child = { name, children: new Map(), badge: null };
        node.children.set(name, child);
      }
      if (i === parts.length - 1) child.badge = change;
      node = child;
    }
  }
  return root;
}

function FileTree({ files }: { files: TheaterFiles }) {
  const root = useMemo(() => buildTree(files), [files]);
  const isEmpty = root.children.size === 0;
  return (
    <div className="theater-files">
      <p className="theater-section-title">Workspace files</p>
      {isEmpty ? (
        <p className="theater-empty">No file changes yet.</p>
      ) : (
        <ul className="theater-tree">
          {[...root.children.values()].map((child) => (
            <FileNodeRow key={child.name} node={child} depth={0} />
          ))}
        </ul>
      )}
    </div>
  );
}

const BADGE_LABEL: Record<"add" | "change" | "unlink", string> = {
  add: "+",
  change: "~",
  unlink: "−",
};

function FileNodeRow({ node, depth }: { node: FileNode; depth: number }) {
  const [open, setOpen] = useState(true);
  const isDir = node.children.size > 0;
  return (
    <li>
      <div className={`theater-file${node.badge ? ` theater-file-${node.badge}` : ""}`} style={{ paddingLeft: depth * 12 + 4 }}>
        <button
          type="button"
          className="theater-file-name"
          onClick={isDir ? () => setOpen((value) => !value) : undefined}
          disabled={!isDir}
        >
          <span className="theater-file-caret">{isDir ? (open ? "▾" : "▸") : ""}</span>
          {node.name}
        </button>
        {node.badge && (
          <span className={`theater-file-badge theater-file-badge-${node.badge}`} aria-label={node.badge}>
            {BADGE_LABEL[node.badge]}
          </span>
        )}
      </div>
      {isDir && open && (
        <ul className="theater-tree">
          {[...node.children.values()].map((child) => (
            <FileNodeRow key={child.name} node={child} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}

function EventRow({ event }: { event: TheaterEvent }) {
  switch (event.kind) {
    case "status":
      return (
        <p className={`theater-line theater-status-${event.level}`}>
          <span className="theater-line-kind">●</span> {event.message}
        </p>
      );
    case "thinking":
      return (
        <p className="theater-line theater-thinking">
          <span className="theater-line-kind">…</span> {event.text}
        </p>
      );
    case "text":
      return (
        <p className="theater-line theater-text">
          <span className="theater-line-kind">‣</span> {event.text}
        </p>
      );
    case "tool":
      return (
        <p className={`theater-line theater-tool${event.state === "running" ? " theater-tool-running" : ""}`}>
          <span className="theater-line-kind" aria-hidden="true">
            {event.state === "running" ? <span className="live-spinner theater-spin" /> : "✓"}
          </span>{" "}
          {event.name} — {event.summary}
        </p>
      );
    case "file":
      return (
        <p className="theater-line theater-fileline">
          <span className="theater-line-kind">🗎</span> [{event.change}] {event.path}
        </p>
      );
    case "url":
      return (
        <p className="theater-line theater-url">
          <span className="theater-line-kind">⌘</span> {event.url}
        </p>
      );
  }
}

export function Theater({
  state,
  workspacePath,
  desktopAvailable,
  onStop,
  onOpenPreview,
  onOpenFolder,
}: {
  state: TheaterState;
  workspacePath: string | null;
  desktopAvailable: boolean;
  onStop: () => void;
  onOpenPreview: (url: string) => void;
  onOpenFolder: () => void;
}) {
  const streamRef = useRef<HTMLDivElement>(null);
  const lastEvent = state.events[state.events.length - 1];
  const lastKey = `${state.events.length}|${lastEvent?.kind ?? ""}`;

  useEffect(() => {
    const el = streamRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastKey]);

  return (
    <aside className="theater-col" aria-label="Agent run theater">
      <div className="theater-head">
        <span className={`pill ${state.running ? "sidebar-status-busy" : "sidebar-status-ok"}`}>
          {state.running ? "⟳ Running" : state.exitCode === 0 ? "Finished" : "Ended"}
        </span>
        <div className="theater-head-actions">
          {workspacePath && (
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              title={`Open workspace folder: ${workspacePath}`}
              aria-label="Open workspace folder"
              disabled={!desktopAvailable}
              onClick={onOpenFolder}
            >
              <FolderIcon />
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            title={state.lastUrl ? `Open preview: ${state.lastUrl}` : "No localhost URL detected yet"}
            aria-label="Open preview"
            disabled={!desktopAvailable || !state.lastUrl}
            onClick={() => state.lastUrl && onOpenPreview(state.lastUrl)}
          >
            <ExternalIcon />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            title={state.running ? "Stop the agent run (kills the process tree)" : "Run already ended"}
            aria-label="Stop the agent run"
            disabled={!state.running}
            onClick={onStop}
          >
            {state.running ? <StopIcon /> : <CloseIcon />}
          </button>
        </div>
      </div>

      <div className="theater-stream" ref={streamRef}>
        {state.events.length === 0 && <p className="theater-empty">Waiting for the first event…</p>}
        {state.events.map((event, index) => (
          <EventRow key={`${event.ts}-${index}-${event.kind}`} event={event} />
        ))}
      </div>

      <FileTree files={state.files} />
    </aside>
  );
}
