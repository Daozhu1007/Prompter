import { describe, expect, it } from "vitest";
import { loadConfig, resolveQuestionCap, saveConfig } from "@/lib/config";
import { DEFAULT_QUESTION_CAP, QUESTION_CAP_PRESETS } from "@/lib/constants";
import {
  llmConfigSchema,
  sessionSchema,
  emptyIntent,
} from "@/lib/schemas";
import { emptySession } from "@/lib/types";
import type { LlmConfig } from "@/lib/schemas";

/*
 * C1: "Max clarification questions" is a user setting stored next to the BYOK
 * config. The stored value is interpreted leniently: missing or unknown values
 * resolve to the default (12) — and can never invalidate the rest of the
 * config (BYOK fields must survive a corrupt cap value).
 */

function configWith(maxQuestions: unknown): LlmConfig {
  return llmConfigSchema.parse({
    provider: "mock",
    model: "mock",
    apiKey: "",
    maxQuestions,
  }) as LlmConfig;
}

describe("resolveQuestionCap (C1)", () => {
  it("defaults to 12 for a null config or a missing field", () => {
    expect(resolveQuestionCap(null)).toBe(12);
    expect(
      resolveQuestionCap(llmConfigSchema.parse({ provider: "mock", model: "mock", apiKey: "" })),
    ).toBe(12);
    expect(resolveQuestionCap(configWith(undefined))).toBe(DEFAULT_QUESTION_CAP);
    expect(resolveQuestionCap(configWith(null))).toBe(DEFAULT_QUESTION_CAP);
  });

  it("resolves every preset", () => {
    for (const preset of QUESTION_CAP_PRESETS) {
      expect(resolveQuestionCap(configWith(preset))).toBe(preset);
    }
  });

  it("resolves 'unlimited'", () => {
    expect(resolveQuestionCap(configWith("unlimited"))).toBe("unlimited");
  });

  it("maps unknown values to the default without rejecting the config", () => {
    // 7 is not a preset; neither is a string number, garbage, or objects.
    expect(resolveQuestionCap(configWith(7))).toBe(DEFAULT_QUESTION_CAP);
    expect(resolveQuestionCap(configWith("8"))).toBe(DEFAULT_QUESTION_CAP);
    expect(resolveQuestionCap(configWith(true))).toBe(DEFAULT_QUESTION_CAP);
    expect(resolveQuestionCap(configWith({ cap: 5 }))).toBe(DEFAULT_QUESTION_CAP);
  });
});

describe("config persistence keeps the cap next to BYOK fields", () => {
  class MemoryStorage {
    private store = new Map<string, string>();
    getItem(key: string): string | null {
      return this.store.get(key) ?? null;
    }
    setItem(key: string, value: string): void {
      this.store.set(key, value);
    }
  }

  it("round-trips a config with a preset cap", () => {
    const storage = new MemoryStorage();
    (globalThis as { window?: unknown }).window = { localStorage: storage };
    try {
      saveConfig({ provider: "openai", model: "gpt-4o-mini", apiKey: "sk-test", maxQuestions: 5 });
      const loaded = loadConfig();
      expect(loaded?.apiKey).toBe("sk-test"); // BYOK untouched
      expect(resolveQuestionCap(loaded)).toBe(5);
    } finally {
      delete (globalThis as { window?: unknown }).window;
    }
  });

  it("round-trips Unlimited and survives an unknown stored value", () => {
    const storage = new MemoryStorage();
    (globalThis as { window?: unknown }).window = { localStorage: storage };
    try {
      saveConfig({ provider: "mock", model: "mock", apiKey: "", maxQuestions: "unlimited" });
      expect(resolveQuestionCap(loadConfig())).toBe("unlimited");

      storage.setItem(
        "intent-compiler.config.v1",
        JSON.stringify({ provider: "mock", model: "mock", apiKey: "", maxQuestions: 99 }),
      );
      const corrupted = loadConfig();
      expect(corrupted?.model).toBe("mock"); // the config itself still loads
      expect(resolveQuestionCap(corrupted)).toBe(DEFAULT_QUESTION_CAP);
    } finally {
      delete (globalThis as { window?: unknown }).window;
    }
  });
});

describe("session schema migration safety (stall breaker fields)", () => {
  it("fills noDeltaStreak/notice with defaults for sessions persisted before v0.2.5", () => {
    const legacy = {
      phase: "waitingForUser",
      attempt: 3,
      originalIdea: "An idea",
      intent: emptyIntent(),
      currentQuestion: null,
      pendingAnswer: null,
      history: [],
      gapAssessment: { sufficientlyClear: false, remainingGaps: ["Platform?"] },
      artifact: null,
      artifactMarkdown: null,
      reshuffleCount: 0,
      error: null,
      // no noDeltaStreak / notice — old shape
    };
    const parsed = sessionSchema.parse(legacy);
    expect(parsed.noDeltaStreak).toBe(0);
    expect(parsed.notice).toBeNull();
  });

  it("round-trips the new fields", () => {
    const session = {
      ...emptySession(),
      phase: "done" as const,
      noDeltaStreak: 2,
      notice: "Stopped asking — answers were no longer changing the understood intent.",
    };
    expect(sessionSchema.parse(session).notice).toContain("Stopped asking");
  });
});
