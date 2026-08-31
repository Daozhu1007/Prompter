import { describe, expect, it } from "vitest";
import { runLlmOperation } from "@/lib/llm/operations";
import { ConfigError, resolveModel } from "@/lib/llm/provider";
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
