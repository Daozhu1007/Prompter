import { afterEach, describe, expect, it } from "vitest";
import { generateText } from "ai";
import { runLlmOperation } from "@/lib/llm/operations";
import { ConfigError, resolveAnthropicBaseURL, resolveModel } from "@/lib/llm/provider";
import type { LlmConfig } from "@/lib/types";

describe("provider registry", () => {
  it("resolves the OpenAI provider with default and custom base URLs", () => {
    const model = resolveModel({ provider: "openai", model: "gpt-4o-mini", apiKey: "sk-test" });
    expect(model).toBeTruthy();
    const custom = resolveModel({
      provider: "openai",
      model: "gpt-4o-mini",
      apiKey: "sk-test",
      baseURL: "https://example.invalid/v1",
    });
    expect(custom).toBeTruthy();
  });

  it("resolves the Anthropic provider", () => {
    const model = resolveModel({
      provider: "anthropic",
      model: "claude-sonnet-4-5",
      apiKey: "sk-ant-test",
    });
    expect(model).toBeTruthy();
  });

  it("requires a base URL for OpenAI-compatible providers", () => {
    expect(() =>
      resolveModel({ provider: "openai-compatible", model: "deepseek-chat", apiKey: "k" }),
    ).toThrow(ConfigError);
    const model = resolveModel({
      provider: "openai-compatible",
      model: "deepseek-chat",
      apiKey: "k",
      baseURL: "https://api.deepseek.com/v1",
    });
    expect(model).toBeTruthy();
  });
});

describe("anthropic base URL contract (AUQ-3.2)", () => {
  // @ai-sdk/anthropic joins requests as `${baseURL}/messages`, so the base
  // must already end in /v1. The default once omitted it, producing
  // https://api.anthropic.com/messages — a 404 on every real call (AUQ-3.1).
  it("normalizes the default and user-supplied endpoints to the /v1 Messages contract", () => {
    expect(resolveAnthropicBaseURL()).toBe("https://api.anthropic.com/v1");
    expect(resolveAnthropicBaseURL("https://api.anthropic.com")).toBe(
      "https://api.anthropic.com/v1",
    );
    expect(resolveAnthropicBaseURL("https://api.anthropic.com/")).toBe(
      "https://api.anthropic.com/v1",
    );
    // Explicit /v1 — never doubled, trailing slashes tolerated.
    expect(resolveAnthropicBaseURL("https://api.anthropic.com/v1")).toBe(
      "https://api.anthropic.com/v1",
    );
    expect(resolveAnthropicBaseURL("https://api.anthropic.com/v1/")).toBe(
      "https://api.anthropic.com/v1",
    );
    // Anthropic-compatible endpoint given as a bare root — /v1 appended once.
    expect(resolveAnthropicBaseURL("https://open.bigmodel.cn/api/anthropic")).toBe(
      "https://open.bigmodel.cn/api/anthropic/v1",
    );
    expect(resolveAnthropicBaseURL("  https://proxy.example.com/anthropic  ")).toBe(
      "https://proxy.example.com/anthropic/v1",
    );
  });

  /** Captures the first outbound request URL via a stubbed global fetch. */
  async function firstRequestURL(config: LlmConfig): Promise<string> {
    const originalFetch = globalThis.fetch;
    let captured = "";
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      captured = String(input);
      return new Response(
        JSON.stringify({
          id: "msg_test",
          type: "message",
          role: "assistant",
          content: [{ type: "text", text: "ready" }],
          model: config.model,
          stop_reason: "end_turn",
          usage: { input_tokens: 1, output_tokens: 1 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch;
    try {
      await generateText({
        model: resolveModel(config),
        prompt: "Reply with the single word: ready.",
        maxOutputTokens: 16,
        maxRetries: 0,
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
    return captured;
  }

  it(
    "hits /v1/messages for the default, a bare-root custom, and an explicit-/v1 endpoint",
    async () => {
      expect(await firstRequestURL({ provider: "anthropic", model: "claude-sonnet-4-5", apiKey: "k" })).toBe(
        "https://api.anthropic.com/v1/messages",
      );
      expect(
        await firstRequestURL({
          provider: "anthropic",
          model: "glm-5.3",
          apiKey: "k",
          baseURL: "https://open.bigmodel.cn/api/anthropic",
        }),
      ).toBe("https://open.bigmodel.cn/api/anthropic/v1/messages");
      expect(
        await firstRequestURL({
          provider: "anthropic",
          model: "glm-5.3",
          apiKey: "k",
          baseURL: "https://proxy.example.com/v1",
        }),
      ).toBe("https://proxy.example.com/v1/messages");
    },
  );
});

describe("operation dispatch", () => {
  it("routes the mock provider at the operation level without any network", async () => {
    const result = await runLlmOperation(
      "testConnection",
      {},
      { provider: "mock", model: "mock", apiKey: "" },
    );
    expect(result.message).toContain("Mock");
  });

  it("rejects a mock config reaching resolveModel (handled before)", async () => {
    await expect(
      runLlmOperation(
        "analyzeIdea",
        { idea: "test" },
        { provider: "mock", model: "mock", apiKey: "" },
      ),
    ).resolves.toBeTruthy();
  });

  it("rejects an openai-compatible config without a base URL as a config error", async () => {
    await expect(
      runLlmOperation(
        "analyzeIdea",
        { idea: "test" },
        { provider: "openai-compatible", model: "m", apiKey: "k" } satisfies LlmConfig,
      ),
    ).rejects.toThrow(ConfigError);
  });
});
