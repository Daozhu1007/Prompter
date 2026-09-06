"use client";

import { useEffect, useState } from "react";
import type { AgentReadyArtifact } from "@/lib/schemas";
import { Markdown } from "./Markdown";
import { CheckIcon, CopyIcon, PencilIcon, RefreshIcon } from "./icons";

type Props = {
  artifact: AgentReadyArtifact;
  markdown: string;
  onEdit: (markdown: string) => void;
  onRecompile: () => void;
  onNewSession: () => void;
};

/**
 * The compiled artifact as the final assistant message (V6): objective, the
 * markdown body, an action row (Copy / Edit — Edit opens the existing inline
 * editor; Recompile re-runs the compiler on the unchanged intent, §22), and
 * Start a new session. The intent state lives in the Details drawer (V7).
 */
export function ArtifactView({ artifact, markdown, onEdit, onRecompile, onNewSession }: Props) {
  const [mode, setMode] = useState<"preview" | "edit">("preview");
  const [draft, setDraft] = useState(markdown);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setDraft(markdown);
  }, [markdown]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(mode === "edit" ? draft : markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable (permissions) — user can still select the text.
    }
  };

  return (
    <section className="artifact-card" aria-label="Agent-ready artifact">
      <div className="artifact-header">
        <div>
          <span className="pill pill-accent">Agent-ready artifact</span>
          <h2 className="artifact-objective">{artifact.objective}</h2>
        </div>
        <div className="artifact-actions">
          <button type="button" className="btn btn-secondary" onClick={copy}>
            {copied ? <CheckIcon /> : <CopyIcon />}
            {copied ? "Copied" : "Copy"}
          </button>
          {mode === "preview" ? (
            <>
              <button type="button" className="btn btn-secondary" onClick={onRecompile}>
                <RefreshIcon /> Recompile
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setMode("edit")}>
                <PencilIcon /> Edit
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  onEdit(draft);
                  setMode("preview");
                }}
              >
                Apply
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setDraft(markdown);
                  setMode("preview");
                }}
              >
                Cancel
              </button>
            </>
          )}
        </div>
      </div>

      {mode === "preview" ? (
        <Markdown source={markdown} />
      ) : (
        <div className="artifact-editor">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={22}
            aria-label="Edit artifact markdown"
            spellCheck={false}
          />
          <p className="editor-note">
            Edits apply to the artifact only — the underlying intent state is unchanged.
          </p>
        </div>
      )}

      <div className="artifact-footer">
        <span className="unspecified">
          Hand this to Claude Code, Codex, Gemini CLI or any other agent.
        </span>
        <button type="button" className="btn btn-secondary" onClick={onNewSession}>
          Start a new session
        </button>
      </div>
    </section>
  );
}
