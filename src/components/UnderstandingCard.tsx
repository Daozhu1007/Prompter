"use client";

import { useState } from "react";
import type { UnderstandingState } from "@/lib/schemas";
import { ChevronIcon } from "./icons";

/**
 * v0.9 Understanding card: Prompter's working theory, always visible in one
 * or two lines; expands to the decision frontier (competing directions) and
 * hands off to the full inspector via `onOpenDetails`. Provisional by
 * definition — the card says so.
 */
export function UnderstandingCard({
  understanding,
  onOpenDetails,
}: {
  understanding: UnderstandingState;
  onOpenDetails: () => void;
}) {
  const [frontierOpen, setFrontierOpen] = useState(false);
  const openDecisions = understanding.decisionFrontier.length;

  return (
    <div className="understanding-card">
      <button
        type="button"
        className="understanding-card-main"
        aria-expanded={frontierOpen}
        onClick={() => setFrontierOpen((open) => !open)}
        title={frontierOpen ? "Hide the decision frontier" : "Show the decision frontier"}
      >
        <span className="wb-entry-icon accent" aria-hidden="true">
          <ChevronIcon />
        </span>
        <span className="understanding-card-copy">
          <span className="kicker">
            Understanding
            <span className="wb-entry-meta"> · provisional — updates as you answer</span>
          </span>
          <span className="understanding-theory">{understanding.workingTheory}</span>
        </span>
      </button>

      {frontierOpen && openDecisions > 0 && (
        <div className="understanding-frontier">
          {understanding.decisionFrontier.map((candidate) => (
            <div className="understanding-frontier-item" key={candidate.id}>
              <span className="understanding-frontier-decision">{candidate.decision}</span>
              <span className="understanding-frontier-why">{candidate.whyItMatters}</span>
            </div>
          ))}
        </div>
      )}

      <div className="understanding-card-foot">
        <span className="understanding-frontier-chip">
          {openDecisions === 0
            ? "No decision open right now"
            : `${openDecisions} decision${openDecisions === 1 ? "" : "s"} in play`}
        </span>
        <button type="button" className="btn btn-ghost" onClick={onOpenDetails}>
          View details
        </button>
      </div>
    </div>
  );
}
