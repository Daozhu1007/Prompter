import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadConfig, resolveWebSearch, saveConfig } from "@/lib/config";
import { SettingsDialog } from "@/components/SettingsDialog";
import { buildIntentAnalysisPrompt, INTENT_ANALYSIS_SYSTEM } from "@/lib/llm/prompts/intent-analysis";
import { llmConfigSchema, normalizeAnalysisResult, normalizeResearchNeed, wireResearchNeedSchema, sessionSchema } from "@/lib/schemas";
import type { LlmConfig } from "@/lib/types";

/**
 * v0.8 Web Search settings + prompt contract (spec §8, §4, §7):
 * - The persisted-config default is CONSERVATIVE (search disabled) — an
 *   existing config must never gain a third-party data flow it did not opt
 *   into, and lenient resolution must never invalidate the rest of the config.
 * - The Settings dialog carries the consent disclosure and the provider
 *   choice, without API-key fields.
 * - The Intent Analysis system prompt carries the semantic research-decision
 *   contract (no keyword heuristics, ≤2 queries, understand-not-complete), and
 *   the second-pass prompt carries the evidence + never-promote language.
 */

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
}

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  (globalThis as { window?: unknown }).window = { localStorage: storage };
});

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

function renderDialog(config: LlmConfig | null): string {
  return renderToStaticMarkup(
    createElement(SettingsDialog, { config, onSave: () => {}, onClose: () => {} }),
  );
}

describe("resolveWebSearch — conservative migration default (§8)", () => {
  it("defaults to disabled/auto for null, missing, and garbage stored values", () => {
    expect(resolveWebSearch(null)).toEqual({ enabled: false, provider: "auto" });
    const legacy = llmConfigSchema.parse({ provider: "openai", model: "gpt-5.5", apiKey: "k" }) as LlmConfig;
    expect(resolveWebSearch(legacy)).toEqual({ enabled: false, provider: "auto" });
    const garbage = llmConfigSchema.parse({
      provider: "openai",
      model: "gpt-5.5",
      apiKey: "k",
      webSearch: "yes please",
    }) as LlmConfig;
    expect(resolveWebSearch(garbage)).toEqual({ enabled: false, provider: "auto" });
  });

  it("parses explicit settings and normalizes an unknown provider to auto", () => {
    const pinned = llmConfigSchema.parse({
      provider: "openai",
      model: "gpt-5.5",
      apiKey: "k",
      webSearch: { enabled: true, provider: "parallel" },
    }) as LlmConfig;
    expect(resolveWebSearch(pinned)).toEqual({ enabled: true, provider: "parallel" });
    const weird = llmConfigSchema.parse({
      provider: "openai",
      model: "gpt-5.5",
      apiKey: "k",
      webSearch: { enabled: true, provider: "brave" },
    }) as LlmConfig;
    expect(resolveWebSearch(weird)).toEqual({ enabled: true, provider: "auto" });
  });

  it("round-trips through saveConfig/loadConfig and preserves unrelated keys", () => {
    storage.setItem(
      CONFIG_KEY,
      JSON.stringify({ provider: "openai", model: "gpt-5.5", apiKey: "k", ui: { theme: "dark" } }),
    );
    const base = loadConfig()!;
    saveConfig({ ...base, webSearch: { enabled: true, provider: "exa" } });
    const reloaded = loadConfig()!;
    expect(resolveWebSearch(reloaded)).toEqual({ enabled: true, provider: "exa" });
    expect(JSON.parse(storage.getItem(CONFIG_KEY)!).ui).toEqual({ theme: "dark" });
  });
});

describe("Settings dialog — Web Search section (§8)", () => {
  it("shows the third-party disclosure and provider choice, with no API-key fields", () => {
    const html = renderDialog(null);
    expect(html).toContain("Web Search");
    expect(html).toContain(
      "sent directly from your device to third-party search providers such as Exa or Parallel",
    );
    expect(html).toContain("Auto — deterministic per session");
    expect(html).toContain("Exa");
    expect(html).toContain("Parallel");
    expect(html).toContain("Web results inform Prompter");
    // No BYOK for search in v0.8.
    expect(html).not.toContain("Search API key");
  });

  it("renders the toggle unchecked for an existing config that never opted in", () => {
    const legacy = llmConfigSchema.parse({ provider: "openai", model: "gpt-5.5", apiKey: "k" }) as LlmConfig;
    const html = renderDialog(legacy);
    expect(html).toContain('type="checkbox"');
    expect(html).not.toContain('checked="" type="checkbox"');
  });
});

describe("Intent Analysis research contract (§4/§5/§7)", () => {
  it("the system prompt carries the semantic research-decision contract", () => {
    expect(INTENT_ANALYSIS_SYSTEM).toContain("Research need (researchNeed)");
    expect(INTENT_ANALYSIS_SYSTEM).toContain("Never decide by keyword matching");
    expect(INTENT_ANALYSIS_SYSTEM).toContain("at most TWO focused, self-contained search queries");
    expect(INTENT_ANALYSIS_SYSTEM).toContain("Search exists to understand the user's intent");
  });

  it("the second-pass prompt renders evidence with the never-promote provenance rule", () => {
    const prompt = buildIntentAnalysisPrompt({
      idea: "Rank current AI models for me.",
      webEvidence: [
        {
          title: "GPT-6 Astra announcement",
          url: "https://example.com/gpt6",
          snippet: "GPT-6 Astra launched with documented capability tiers.",
          provider: "exa",
          query: "GPT-6 Astra capabilities",
        },
      ],
    });
    expect(prompt).toContain("[E1] GPT-6 Astra announcement — https://example.com/gpt6");
    expect(prompt).toContain("found via search query: GPT-6 Astra capabilities");
    expect(prompt).toContain("SECOND, authoritative analysis");
    expect(prompt).toContain("refine, revise, contradict, or overturn");
    expect(prompt).toContain("never user-established intent");
    expect(prompt).toContain("do not request further research");
  });

  it("no evidence section is rendered when the payload carries none", () => {
    const prompt = buildIntentAnalysisPrompt({ idea: "Rewrite my paragraph." });
    expect(prompt).not.toContain("Web research evidence");
    expect(prompt).not.toContain("authoritative analysis");
  });
});

describe("researchNeed normalization", () => {
  it("clamps queries to two, drops empties, and never turns absence into consent", () => {
    const normalized = normalizeResearchNeed(
      wireResearchNeedSchema.parse({
        needed: true,
        reason: "  current models  ",
        queries: [" q1 ", "", "q2", "q3"],
        freshness: "current",
      }),
    );
    expect(normalized).toEqual({
      needed: true,
      reason: "current models",
      queries: ["q1", "q2"],
      freshness: "current",
    });
    expect(
      normalizeResearchNeed(wireResearchNeedSchema.parse({ needed: false })),
    ).toEqual({ needed: false, reason: null, queries: [], freshness: null });
  });

  it("flows through normalizeAnalysisResult and the persisted session schema", () => {
    const result = normalizeAnalysisResult({
      intent: { schemaVersion: "1", goal: "g" },
      understanding: { workingTheory: "t", decisionFrontier: [] },
      gaps: { sufficientlyClear: true, remainingGaps: [] },
      researchNeed: { needed: true, reason: "r", queries: ["q"], freshness: "recent" },
    });
    expect(result.researchNeed).toEqual({
      needed: true,
      reason: "r",
      queries: ["q"],
      freshness: "recent",
    });
    const without = normalizeAnalysisResult({
      intent: { schemaVersion: "1", goal: "g" },
      understanding: { workingTheory: "t", decisionFrontier: [] },
      gaps: { sufficientlyClear: true, remainingGaps: [] },
    });
    expect(without.researchNeed).toBeNull();
    // And the session schema persists it additively.
    const parsed = sessionSchema.parse({
      phase: "idle",
      attempt: 0,
      originalIdea: null,
      intent: null,
      understanding: null,
      currentQuestion: null,
      pendingAnswer: null,
      history: [],
      gapAssessment: null,
      artifact: null,
      artifactMarkdown: null,
      reshuffleCount: 0,
      error: null,
      researchNeed: result.researchNeed,
      researchEvidence: [
        { title: null, url: "https://example.com", snippet: "s", provider: "parallel", query: "q" },
      ],
    });
    expect(parsed.researchStatus).toBe("none");
    expect(parsed.researchEvidence).toHaveLength(1);
  });
});
