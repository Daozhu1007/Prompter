"use client";

import { useEffect, useRef } from "react";

/**
 * Transparent thinking (V3): streams the provider's reasoning tokens (DeepSeek
 * V4 `reasoning_content` deltas, surfaced by the AI SDK as reasoning-delta
 * parts) while a transient phase is waiting on the model. Rendered as an
 * inline collapsible "Thinking" disclosure inside the working assistant entry
 * — only when the provider actually streamed something — OpenAI/Anthropic
 * structured calls keep the generateObject path and show no disclosure.
 */
export function ThinkingPanel({ thinking }: { thinking: string }) {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [thinking]);

  if (!thinking.trim()) return null;

  return (
    <details className="thinking-disclosure" open aria-label="Thinking process">
      <summary>Thinking</summary>
      <div className="thinking-text" ref={boxRef} aria-live="polite">
        {thinking}
      </div>
    </details>
  );
}
