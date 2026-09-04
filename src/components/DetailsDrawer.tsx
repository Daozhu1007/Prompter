"use client";

import { useEffect } from "react";
import type { IntentState, UnderstandingState } from "@/lib/schemas";
import { IntentInspector } from "./IntentInspector";
import { CloseIcon } from "./icons";

/**
 * Details drawer (V7): the IntentInspector as a right slide-over, toggled by
 * the header info icon. Esc and overlay click close it.
 */
export function DetailsDrawer({
  intent,
  understanding,
  onClose,
}: {
  intent: IntentState | null;
  understanding?: UnderstandingState | null;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <>
      <div className="drawer-overlay" onClick={onClose} aria-hidden="true" />
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="session-details-title">
        <div className="drawer-head">
          <h2 id="session-details-title">Details</h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close details"
          >
            <CloseIcon />
          </button>
        </div>
        <div className="drawer-body">
          <IntentInspector intent={intent} understanding={understanding} />
        </div>
      </aside>
    </>
  );
}
