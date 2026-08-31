import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import type { LlmConfig } from "../schemas";

/**
 * Thin provider registry on top of the Vercel AI SDK. Application code never
 * touches provider SDKs directly — it resolves a LanguageModel from a BYOK
 * LlmConfig and uses it through the AI SDK's generateObject/generateText.
 */
export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const OPENAI_BASE_URL = "https://api.openai.com/v1";
const ANTHROPIC_BASE_URL = "https://api.anthropic.com";

export function resolveModel(config: LlmConfig): LanguageModel {
  switch (config.provider) {
    case "openai": {
      const openai = createOpenAI({
        apiKey: config.apiKey,
        baseURL: config.baseURL ?? OPENAI_BASE_URL,
      });
      return openai(config.model);
    }
    case "anthropic": {
      const anthropic = createAnthropic({
        apiKey: config.apiKey,
        baseURL: config.baseURL ?? ANTHROPIC_BASE_URL,
      });
      return anthropic(config.model);
    }
    case "openai-compatible": {
      if (!config.baseURL) {
        throw new ConfigError(
          "A base URL is required for OpenAI-compatible providers (e.g. https://api.deepseek.com/v1).",
        );
      }
      const compatible = createOpenAICompatible({
        name: "custom-provider",
        apiKey: config.apiKey,
        baseURL: config.baseURL,
      });
      return compatible(config.model);
    }
    case "mock":
      throw new ConfigError("The mock provider is handled at the operation level.");
  }
}
