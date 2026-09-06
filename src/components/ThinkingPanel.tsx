"use client";

import { useEffect, useRef } from "react";

/**
 * v0.9 transparent thinking: the provider's reasoning stream lives in a
 * quiet disclosure, collapsed by default — the calm default explains WHAT is
 * happening; the raw stream stays one click away for power users and
 * debugging. Renders only when the provider actually streamed something.
 */
export function ThinkingPanel({ thinking }: { thinking: string }) {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [thinking]);

  if (!thinking.trim()) return null;

  return (
    <details className="thinking-disclosure" aria-label="Thinking process">
      <summary>Show reasoning</summary>
      <div className="thinking-text" ref={boxRef} aria-live="polite">
        {thinking}
      </div>
    </details>
  );
}
