import type { Phase } from "@/lib/schemas";

const LABELS: Record<Phase, string> = {
  idle: "Ready",
  analyzing: "Analyzing…",
  researching: "Searching…",
  questionGenerating: "Thinking…",
  waitingForUser: "Your move",
  updatingIntent: "Updating intent…",
  compiling: "Compiling…",
  done: "Done",
  error: "Error",
};

export function StatusPill({ phase }: { phase: Phase }) {
  if (phase === "idle") return null;
  const variant =
    phase === "error" ? " pill-error" : phase === "done" ? " pill-accent" : "";
  return <span className={`pill${variant}`}>{LABELS[phase]}</span>;
}
