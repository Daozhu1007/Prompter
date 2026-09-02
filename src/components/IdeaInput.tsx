"use client";

import { useEffect, useRef, useState } from "react";

const EXAMPLES = [
  "I want to build a tool that helps students manage their study materials.",
  "I want to add dark mode to my website.",
  "I want to automate downloading my class files.",
  "I want to build an AI assistant for my project.",
];

/**
 * Home view (V4): centered heading, a slim single-row input bar with the send
 * action inline, and horizontal example pills. The bar auto-grows with the
 * text; Ctrl/Cmd+Enter starts, exactly as before.
 */
export function IdeaInput({
  onStart,
  disabled,
}: {
  onStart: (idea: string) => void;
  disabled?: boolean;
}) {
  const [idea, setIdea] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const canStart = idea.trim().length > 0 && !disabled;

  // Auto-grow the single-row input with its content (presentation only).
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [idea]);

  const start = () => {
    if (canStart) onStart(idea.trim());
  };

  return (
    <section className="hero">
      <h1 className="start-title">What are you trying to accomplish?</h1>
      <p className="start-sub">
        Describe it in a sentence or two — rough is fine. A few sharp questions will turn it into
        something an AI agent can execute.
      </p>
      <div className="input-bar">
        <textarea
          ref={inputRef}
          className="idea-input"
          value={idea}
          onChange={(event) => setIdea(event.target.value)}
          placeholder="I want to…"
          rows={1}
          aria-label="Your idea"
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
              start();
            }
          }}
        />
        <button type="button" className="btn btn-primary" disabled={!canStart} onClick={start}>
          Start clarifying
        </button>
      </div>
      {disabled && <p className="start-hint">Configure a model provider first (gear icon, top right).</p>}
      <div className="examples">
        <span className="examples-label">Try:</span>
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            className="example-chip"
            onClick={() => setIdea(example)}
          >
            {example}
          </button>
        ))}
      </div>
    </section>
  );
}
