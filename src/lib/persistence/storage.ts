import { sessionSchema } from "../schemas";
import type { Phase, SessionState } from "../types";

const KEY = "intent-compiler.session.v1";

/**
 * Only stable phases are persisted; in-flight phases exist purely in memory,
 * so a refresh always restores a state the user can act on — never a stuck
 * loading screen (§31/§33).
 */
const STABLE_PHASES: ReadonlySet<Phase> = new Set(["idle", "waitingForUser", "done", "error"]);

export function saveSession(state: SessionState): void {
  if (typeof window === "undefined") return;
  if (!STABLE_PHASES.has(state.phase)) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage full/blocked — persistence is best-effort in the Alpha.
  }
}

export function loadSession(): SessionState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = sessionSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      window.localStorage.removeItem(KEY);
      return null;
    }
    return recoverTransientPhase(parsed.data);
  } catch {
    return null;
  }
}

function recoverTransientPhase(state: SessionState): SessionState {
  if (STABLE_PHASES.has(state.phase)) return state;
  if (state.currentQuestion) {
    return { ...state, phase: "waitingForUser", pendingAnswer: null, error: null };
  }
  if (state.artifact) return { ...state, phase: "done", error: null };
  if (state.originalIdea) {
    return {
      ...state,
      phase: "error",
      pendingAnswer: null,
      error: {
        operation: state.intent ? "generateQuestion" : "analyzeIdea",
        phaseToRetry: state.intent ? "questionGenerating" : "analyzing",
        code: "interrupted",
        message: "The session was interrupted mid-operation. Retry to continue where you left off.",
        retryable: true,
      },
    };
  }
  return { ...state, phase: "idle", error: null };
}

export function clearSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Ignore.
  }
}
