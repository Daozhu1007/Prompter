import type { Phase } from "@/lib/schemas";
import { ThinkingPanel } from "./ThinkingPanel";

const LABELS: Partial<Record<Phase, { title: string; sub: string }>> = {
  analyzing: {
    title: "Analyzing your idea",
    sub: "Identifying what you want and what is still unclear.",
  },
  researching: {
    title: "Checking current web sources",
    sub: "Prompter runs a couple of focused searches to sharpen the working understanding before asking anything.",
  },
  questionGenerating: {
    title: "Deciding what to ask",
    sub: "Looking for the highest-value uncertainty.",
  },
  updatingIntent: {
    title: "Updating your intent",
    sub: "Folding your answer into the structured intent.",
  },
  compiling: {
    title: "Compiling the artifact",
    sub: "Turning your intent into an Agent-ready task.",
  },
};

/**
 * v0.9 live phase row: one spinner row stating WHAT is happening and WHY —
 * the benchmarked calm-progress grammar. The reasoning disclosure lives
 * inside the row (collapsed by default; the raw stream stays one click away),
 * and a live research pass shows its actual queries.
 */
export function ProgressCard({
  phase,
  reshuffling,
  thinking,
  researchQueries,
  onStartOver,
}: {
  phase: Phase;
  reshuffling?: boolean;
  thinking: string;
  /** The persisted queries of the in-flight research pass (real state only). */
  researchQueries?: string[];
  onStartOver: () => void;
}) {
  const labels = LABELS[phase];
  const title =
    phase === "questionGenerating" && reshuffling ? "Generating alternative options" : labels?.title;
  const sub =
    phase === "questionGenerating" && reshuffling
      ? "Proposing a different set of choices for the same intent."
      : labels?.sub;

  return (
    <div className="live-row">
      <span className="live-row-icon" aria-hidden="true">
        <span className="live-spinner" />
      </span>
      <div className="live-row-body">
        <h2>{title}</h2>
        {sub && <p>{sub}</p>}
        {phase === "researching" && researchQueries && researchQueries.length > 0 && (
          <div className="research-queries">
            {researchQueries.map((query) => (
              <p className="research-query" key={query}>
                {query}
              </p>
            ))}
          </div>
        )}
        <ThinkingPanel thinking={thinking} />
        <div className="progress-footer">
          <button type="button" className="btn btn-ghost" onClick={onStartOver}>
            Start over
          </button>
        </div>
      </div>
    </div>
  );
}
