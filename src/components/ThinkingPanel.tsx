"use client";

import { useEffect, useRef } from "react";

/**
 * Transparent thinking: streams the provider's reasoning tokens (DeepSeek V4
 * `reasoning_content` deltas, surfaced by the AI SDK as reasoning-delta parts)
 * while a transient phase is waiting on the model. Rendered only when the
 * provider actually streamed something — OpenAI/Anthropic structured calls
 * keep the generateObject path and show no panel.
 */
export function ThinkingPanel({ thinking }: { thinking: string }) {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [thinking]);

  if (!thinking.trim()) return null;

  return (
    <section className="panel thinking-panel" aria-label="Thinking process" aria-live="polite">
      <h2 className="thinking-title">Thinking process</h2>
      <div className="thinking-text" ref={boxRef}>
        {thinking}
      </div>
    </section>
  );
}
