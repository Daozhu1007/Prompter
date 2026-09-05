import type { Phase } from "@/lib/schemas";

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
 * The "assistant is working" thread entry: dots + phase copy + Start over.
 * The original idea is not quoted here — it is the thread's first message.
 */
export function ProgressCard({
  phase,
  reshuffling,
  onStartOver,
}: {
  phase: Phase;
  reshuffling?: boolean;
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
    <section className="progress-panel" aria-busy="true">
      <div className="dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <h2>{title}</h2>
      {sub && <p>{sub}</p>}
      <div className="progress-footer">
        <button type="button" className="btn btn-ghost" onClick={onStartOver}>
          Start over
        </button>
      </div>
    </section>
  );
}
