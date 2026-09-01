import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadConfig, saveConfig } from "@/lib/config";
import { clearSession, loadSession, saveSession } from "@/lib/persistence/storage";
import { emptyIntent } from "@/lib/schemas";
import { emptySession } from "@/lib/types";
import type { SessionState } from "@/lib/schemas";

/*
 * "Start over" has no dedicated persistence call: the hook's save effect
 * simply runs again with the reset (idle) session and overwrites the stored
 * slot. These tests pin that contract — a refresh after Start over must land
 * on the home screen, and the BYOK provider config must survive untouched.
 */

const SESSION_KEY = "intent-compiler.session.v1";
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

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  (globalThis as { window?: unknown }).window = { localStorage: storage };
});

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe("start over clears the persisted session", () => {
  it("overwrites a persisted waitingForUser session so a refresh lands on home", () => {
    saveSession(waitingState);
    expect(loadSession()?.phase).toBe("waitingForUser");

    // What the save effect does after the reducer's `reset` dispatch.
    saveSession(emptySession());

    const restored = loadSession();
    expect(restored).not.toBeNull();
    expect(restored?.phase).toBe("idle");
    expect(restored?.currentQuestion).toBeNull();
    expect(restored?.originalIdea).toBeNull();
    expect(restored?.history).toHaveLength(0);
  });

  it("a persisted idle (empty) session round-trips through the session schema", () => {
    saveSession(waitingState);
    saveSession(emptySession());
    // A corrupt stored session would be dropped by loadSession — also fine —
    // but the reset write must parse cleanly so the restore is deterministic.
    expect(JSON.parse(storage.getItem(SESSION_KEY)!)).toMatchObject({ phase: "idle" });
    expect(loadSession()?.phase).toBe("idle");
  });

  it("clearSession also empties the slot (belt and braces)", () => {
    saveSession(waitingState);
    clearSession();
    expect(loadSession()).toBeNull();
  });
});

describe("start over leaves provider config untouched", () => {
  it("the config key survives a session reset + reload cycle", () => {
    saveConfig({ provider: "mock", model: "mock-1", apiKey: "" });
    saveSession(waitingState);

    saveSession(emptySession());
    expect(loadSession()?.phase).toBe("idle");

    expect(storage.has(CONFIG_KEY)).toBe(true);
    expect(loadConfig()).toEqual({ provider: "mock", model: "mock-1", apiKey: "" });
  });
});
