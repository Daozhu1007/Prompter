"use client";

import { useState } from "react";

const EXAMPLES = [
  "I want to build a tool that helps students manage their study materials.",
  "I want to add dark mode to my website.",
  "I want to automate downloading my class files.",
  "I want to build an AI assistant for my project.",
];

export function IdeaInput({
  onStart,
  disabled,
}: {
  onStart: (idea: string) => void;
  disabled?: boolean;
}) {
  const [idea, setIdea] = useState("");
  const canStart = idea.trim().length > 0 && !disabled;

  return (
    <section className="panel start-panel">
      <h1 className="start-title">What are you trying to accomplish?</h1>
      <p className="start-sub">
        Describe it in a sentence or two — rough is fine. A few sharp questions will turn it into
        something an AI agent can execute.
      </p>
      <textarea
        className="idea-input"
        value={idea}
        onChange={(event) => setIdea(event.target.value)}
        placeholder="I want to…"
        rows={5}
        aria-label="Your idea"
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && canStart) {
            onStart(idea.trim());
          }
        }}
      />
      <div className="start-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!canStart}
          onClick={() => onStart(idea.trim())}
        >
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
