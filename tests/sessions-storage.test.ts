import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadConfig, saveConfig } from "@/lib/config";
import {
  isMeaningfulSession,
  loadSessionsStore,
  newSessionId,
  removeSession,
  saveSessionsStore,
  upsertSession,
} from "@/lib/persistence/storage";
import { emptyIntent, emptySessionsStore } from "@/lib/schemas";
import { emptySession } from "@/lib/types";
import type { SessionState, SessionsStore } from "@/lib/schemas";

/*
 * v0.3 Intent Workbench storage. The single v0.2.x slot
 * (`intent-compiler.session.v1`) migrates into the sessions.v1 array store on
 * first load; transient phases now persist on purpose so a restored session
 * can self-heal (re-trigger the interrupted LLM call).
 */

const STORE_KEY = "intent-compiler.sessions.v1";
const LEGACY_KEY = "intent-compiler.session.v1";
const CONFIG_KEY = "intent-compiler.config.v1";

class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  has(key: string): boolean {
    return this.store.has(key);
  }
}

const waitingState: SessionState = {
  ...emptySession(),
  phase: "waitingForUser",
  attempt: 3,
  originalIdea: "Build a study planner",
  intent: { ...emptyIntent(), goal: "A study planner" },
  gapAssessment: { sufficientlyClear: false, remainingGaps: ["Platform?"] },
  currentQuestion: {
    id: "q1",
    question: "Where should it live?",
    options: [
      { id: "a", label: "Web app", description: "Browser based." },
      { id: "b", label: "CLI", description: "Terminal based." },
    ],
    recommendedOptionId: "a",
  },
};

const analyzingState: SessionState = {
  ...emptySession(),
  phase: "analyzing",
  attempt: 2,
  originalIdea: "Build a study planner",
};

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  (globalThis as { window?: unknown }).window = { localStorage: storage };
});

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

function writeLegacy(state: unknown): void {
  storage.setItem(LEGACY_KEY, JSON.stringify(state));
}

describe("legacy migration (session.v1 → sessions.v1)", () => {
  it("wraps a meaningful legacy session into the array store as active", () => {
    writeLegacy(waitingState);

    const { store, migrated } = loadSessionsStore();

    expect(migrated).toBe(true);
    expect(store.sessions).toHaveLength(1);
    expect(store.sessions[0].state).toEqual(waitingState);
    expect(store.sessions[0].id).toBeTruthy();
    expect(store.activeSessionId).toBe(store.sessions[0].id);
    // The conversion is written through and the legacy slot is retired.
    expect(storage.has(STORE_KEY)).toBe(true);
    expect(storage.has(LEGACY_KEY)).toBe(false);
  });

  it("an idle legacy session migrates to an empty store (never becomes junk history)", () => {
    writeLegacy(emptySession());

    const { store, migrated } = loadSessionsStore();

    expect(migrated).toBe(false);
    expect(store.sessions).toHaveLength(0);
    expect(store.activeSessionId).toBeNull();
    expect(storage.has(LEGACY_KEY)).toBe(false);
  });

  it("a legacy transient phase is recovered to a stable phase before migrating", () => {
    // v0.2.x never persisted transient phases; treat an anomalous entry as
    // interrupted and land it on the retryable error state, as before.
    writeLegacy({ ...analyzingState });

    const { store } = loadSessionsStore();

    expect(store.sessions[0].state.phase).toBe("error");
    expect(store.sessions[0].state.error?.retryable).toBe(true);
  });

  it("corrupt legacy data is dropped without throwing", () => {
    storage.setItem(LEGACY_KEY, "{not json");

    const { store, migrated } = loadSessionsStore();

    expect(migrated).toBe(false);
    expect(store.sessions).toHaveLength(0);
    expect(storage.has(LEGACY_KEY)).toBe(false);
  });

  it("migration runs exactly once — the second load reads the new key", () => {
    writeLegacy(waitingState);
    const first = loadSessionsStore();
    expect(first.migrated).toBe(true);

    // Simulate work continuing: bump the migrated entry's state.
    const second = loadSessionsStore();
    expect(second.migrated).toBe(false);
    expect(second.store.sessions).toHaveLength(1);
    expect(second.store.sessions[0].id).toBe(first.store.sessions[0].id);
  });
});

describe("sessions.v1 store round trip", () => {
  it("persists and reloads entries, including transient phases (self-healing contract)", () => {
    const store: SessionsStore = {
      schemaVersion: "1",
      activeSessionId: "abc",
      sessions: [{ id: "abc", createdAt: "t0", updatedAt: "t1", state: analyzingState }],
    };
    saveSessionsStore(store);

    const { store: loaded } = loadSessionsStore();

    expect(loaded).toEqual(store);
    // The whole point: an interrupted analyzing phase survives the refresh.
    expect(loaded.sessions[0].state.phase).toBe("analyzing");
  });

  it("upsertSession creates with createdAt, then updates preserving it", () => {
    let store = emptySessionsStore();
    store = upsertSession(store, "s1", analyzingState, "t0");
    expect(store.sessions).toHaveLength(1);
    expect(store.sessions[0].createdAt).toBe("t0");
    expect(store.sessions[0].updatedAt).toBe("t0");

    const advanced: SessionState = { ...analyzingState, attempt: 3 };
    store = upsertSession(store, "s1", advanced, "t1");
    expect(store.sessions).toHaveLength(1);
    expect(store.sessions[0].createdAt).toBe("t0");
    expect(store.sessions[0].updatedAt).toBe("t1");
    expect(store.sessions[0].state.attempt).toBe(3);
  });

  it("removeSession drops the entry and clears it as active", () => {
    let store: SessionsStore = {
      schemaVersion: "1",
      activeSessionId: "s1",
      sessions: [
        { id: "s1", createdAt: "t0", updatedAt: "t0", state: waitingState },
        { id: "s2", createdAt: "t0", updatedAt: "t0", state: analyzingState },
      ],
    };

    store = removeSession(store, "s2");
    expect(store.activeSessionId).toBe("s1");
    expect(store.sessions.map((s) => s.id)).toEqual(["s1"]);

    store = removeSession(store, "s1");
    expect(store.activeSessionId).toBeNull();
    expect(store.sessions).toHaveLength(0);
  });

  it("a corrupt store file starts clean instead of throwing", () => {
    storage.setItem(STORE_KEY, "][ not json");

    const { store } = loadSessionsStore();

    expect(store.sessions).toHaveLength(0);
    expect(store.activeSessionId).toBeNull();
  });

  it("isMeaningfulSession keeps empty/reset states out of the history", () => {
    expect(isMeaningfulSession(emptySession())).toBe(false);
    expect(isMeaningfulSession(analyzingState)).toBe(true);
    expect(isMeaningfulSession({ ...emptySession(), originalIdea: "   " })).toBe(false);
  });

  it("goHome semantics: clearing activeSessionId keeps the session entry in history", () => {
    let store: SessionsStore = {
      schemaVersion: "1",
      activeSessionId: "s1",
      sessions: [{ id: "s1", createdAt: "t0", updatedAt: "t0", state: waitingState }],
    };

    // What goHome persists: active pointer cleared, entry kept.
    store = { ...store, activeSessionId: null };
    saveSessionsStore(store);

    const { store: loaded } = loadSessionsStore();
    expect(loaded.activeSessionId).toBeNull();
    expect(loaded.sessions).toHaveLength(1);
  });
});

describe("session ids and provider config", () => {
  it("newSessionId produces unique ids", () => {
    const ids = new Set(Array.from({ length: 50 }, () => newSessionId()));
    expect(ids.size).toBe(50);
  });

  it("the config key survives migration and store writes untouched", () => {
    saveConfig({ provider: "mock", model: "mock-1", apiKey: "" });
    writeLegacy(waitingState);

    loadSessionsStore();
    const { store } = loadSessionsStore();
    saveSessionsStore(upsertSession(store, "s9", analyzingState));

    expect(storage.has(CONFIG_KEY)).toBe(true);
    expect(loadConfig()).toEqual({ provider: "mock", model: "mock-1", apiKey: "" });
  });
});
