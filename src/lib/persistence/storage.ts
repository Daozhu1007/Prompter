import { emptySessionsStore, sessionSchema, sessionsStoreSchema } from "../schemas";
import type {
  Phase,
  SessionRun,
  SessionState,
  SessionsStore,
  StoredSession,
} from "../schemas";

const STORE_KEY = "intent-compiler.sessions.v1";
const LEGACY_KEY = "intent-compiler.session.v1";

/**
 * Legacy single-slot storage (v0.2.x) only ever persisted stable phases, so a
 * legacy read can never be stuck mid-LLM — this is a safety net for corrupt or
 * very old entries, kept verbatim from the pre-workbench behavior.
 */
const STABLE_PHASES: ReadonlySet<Phase> = new Set(["idle", "waitingForUser", "done", "error"]);

/**
 * A stored session is meaningful (sidebar-worthy) once it holds a real idea.
 * The empty idle session produced by "New Idea"/reset never becomes history.
 */
export function isMeaningfulSession(state: SessionState): boolean {
  return Boolean(state.originalIdea && state.originalIdea.trim().length > 0);
}

export function newSessionId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {
    // Fall through to the manual id below.
  }
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Pure: insert or refresh one session entry (new entries get createdAt). */
export function upsertSession(
  store: SessionsStore,
  id: string,
  state: SessionState,
  now: string = new Date().toISOString(),
): SessionsStore {
  const existing = store.sessions.find((entry) => entry.id === id);
  const sessions = existing
    ? store.sessions.map((entry) =>
        entry.id === id ? { ...entry, updatedAt: now, state } : entry,
      )
    : [
        ...store.sessions,
        { id, createdAt: now, updatedAt: now, state } satisfies StoredSession,
      ];
  return { ...store, sessions };
}

/** Pure: remove one entry; clearing it as active keeps the UI honest. */
export function removeSession(store: SessionsStore, id: string): SessionsStore {
  return {
    ...store,
    activeSessionId: store.activeSessionId === id ? null : store.activeSessionId,
    sessions: store.sessions.filter((entry) => entry.id !== id),
  };
}

/**
 * v0.6 (S2/S6): attach workspace anchor / run bookkeeping to one entry
 * without touching its state machine. Pure.
 */
export function patchSessionMeta(
  store: SessionsStore,
  id: string,
  patch: { workspacePath?: string; run?: SessionRun },
): SessionsStore {
  return {
    ...store,
    sessions: store.sessions.map((entry) =>
      entry.id === id ? { ...entry, ...patch } : entry,
    ),
  };
}

/**
 * v0.6 (S6): record a run's natural exit. An explicit "stopped" (user Stop)
 * is kept as-is — the exit event for the killed process must not overwrite
 * the user's verdict. Pure.
 */
export function endSessionRun(store: SessionsStore, id: string, endedAt: string): SessionsStore {
  return {
    ...store,
    sessions: store.sessions.map((entry) =>
      entry.id === id && entry.run
        ? {
            ...entry,
            run:
              entry.run.status === "stopped"
                ? entry.run
                : { ...entry.run, status: "exit", endedAt },
          }
        : entry,
    ),
  };
}

/**
 * v0.6 (S6): after an app restart nothing is live — flip a persisted
 * "running" to "interrupted" so the session shows the explicit [Re-ignite]
 * (never an auto-spawn). Other statuses are untouched. Pure.
 */
export function interruptSessionRun(store: SessionsStore, id: string): SessionsStore {
  return {
    ...store,
    sessions: store.sessions.map((entry) =>
      entry.id === id && entry.run?.status === "running"
        ? { ...entry, run: { ...entry.run, status: "interrupted" } }
        : entry,
    ),
  };
}

/**
 * Load the sessions.v1 workbench store, migrating a legacy v0.2.x
 * single-session slot (`intent-compiler.session.v1`) into the array form on
 * first load. The legacy key is removed after a successful migration so the
 * conversion runs exactly once. `migrated` is reported for tests and telemetry.
 */
export function loadSessionsStore(): { store: SessionsStore; migrated: boolean } {
  if (typeof window === "undefined") return { store: emptySessionsStore(), migrated: false };
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = sessionsStoreSchema.safeParse(JSON.parse(raw));
      if (parsed.success) return { store: parsed.data, migrated: false };
      // Corrupt workbench store — start clean rather than resurrect junk.
      window.localStorage.removeItem(STORE_KEY);
    }
  } catch {
    // Storage blocked (private mode) — behave as empty.
  }

  const migrated = migrateLegacySession();
  return { store: migrated.store, migrated: migrated.migrated };
}

function migrateLegacySession(): { store: SessionsStore; migrated: boolean } {
  let legacy: SessionState | null = null;
  try {
    const raw = window?.localStorage.getItem(LEGACY_KEY) ?? null;
    if (raw) {
      const parsed = sessionSchema.safeParse(JSON.parse(raw));
      if (parsed.success) legacy = recoverTransientPhase(parsed.data);
    }
  } catch {
    legacy = null;
  }

  const store = emptySessionsStore();
  if (legacy && isMeaningfulSession(legacy)) {
    const id = newSessionId();
    const now = new Date().toISOString();
    store.sessions = [{ id, createdAt: now, updatedAt: now, state: legacy }];
    store.activeSessionId = id;
  }

  try {
    window?.localStorage.setItem(STORE_KEY, JSON.stringify(store));
    window?.localStorage.removeItem(LEGACY_KEY);
  } catch {
    // Best-effort persistence — the in-memory store is still valid.
  }
  return { store, migrated: store.sessions.length > 0 };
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

export function saveSessionsStore(store: SessionsStore): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    // Storage full/blocked — persistence is best-effort in the Alpha.
  }
}
