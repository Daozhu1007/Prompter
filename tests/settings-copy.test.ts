import { afterEach, describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SettingsDialog } from "@/components/SettingsDialog";
import { llmConfigSchema } from "@/lib/schemas";
import type { LlmConfig } from "@/lib/types";

/*
 * v0.7.4 settings regression:
 * - The "Max clarification questions" hint describes Decision-Frontier
 *   termination (the loop stops when no decision worth asking remains) with
 *   the cap as a safety net only — not the old "completeness-driven
 *   termination" phrasing — while Unlimited keeps its stall-breaker note.
 * - The OpenAI-compatible-only controls (thinking mode / reasoning effort /
 *   "Model supports images") stay exclusive to that provider.
 *
 * Static markup via react-dom/server: no effects run, so no LLM client calls.
 */

function renderDialog(config: LlmConfig | null): string {
  return renderToStaticMarkup(
    createElement(SettingsDialog, {
      config,
      onSave: () => {},
      onClose: () => {},
    }),
  );
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe("max-questions hint (decision-frontier termination)", () => {
  it("describes the cap as a safety net, not the termination rule", () => {
    const html = renderDialog(null);
    expect(html).toContain("Safety cap only");
    expect(html).toContain("no decision worth asking remains");
    // The stale phrasing is gone outright.
    expect(html).not.toContain("completeness-driven termination still applies");
  });

  it("keeps the stall-breaker explanation for Unlimited mode", () => {
    const html = renderDialog(null);
    expect(html).toContain("Unlimited removes the cap but keeps the stall breaker");
  });
});

describe("OpenAI-compatible-only controls stay intact", () => {
  it("hides thinking mode, reasoning effort, and the vision toggle for openai", () => {
    const html = renderDialog(null); // provider defaults to openai
    expect(html).not.toContain("Thinking mode");
    expect(html).not.toContain("Reasoning effort");
    expect(html).not.toContain("Model supports images");
  });

  it("shows all three for openai-compatible providers", () => {
    const config = llmConfigSchema.parse({
      provider: "openai-compatible",
      model: "deepseek-chat",
      apiKey: "sk-test",
      baseURL: "https://api.deepseek.com/v1",
      maxQuestions: 12,
      supportsImages: true,
    }) as LlmConfig;
    const html = renderDialog(config);
    expect(html).toContain("Thinking mode");
    expect(html).toContain("Reasoning effort");
    expect(html).toContain("Model supports images");
    // The vision toggle resolves from the persisted config (checked here).
    expect(html).toContain('type="checkbox"');
  });
});
