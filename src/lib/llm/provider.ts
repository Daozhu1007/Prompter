import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { resolveReasoningEffort, resolveThinkingMode } from "../config";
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
const ANTHROPIC_BASE_URL = "https://api.anthropic.com/v1";

/**
 * The @ai-sdk/anthropic request URL is `${baseURL}/messages`, so the base must
 * already carry the `/v1` path segment of the Anthropic Messages API contract
 * (`/v1/messages`). Any Anthropic-compatible endpoint a user configures is
 * normalized to the same convention: a value already ending in `/v1` (modulo
 * trailing slashes) is kept verbatim — never doubled — and any other value
 * gets `/v1` appended exactly once. OpenAI-shaped providers are untouched:
 * their adapters join paths differently and their base URLs pass through as
 * configured.
 */
export function resolveAnthropicBaseURL(raw?: string): string {
  const trimmed = (raw ?? "").trim().replace(/\/+$/, "");
  const base = trimmed.length > 0 ? trimmed : ANTHROPIC_BASE_URL;
  return base.endsWith("/v1") ? base : `${base}/v1`;
}

/**
 * DeepSeek V4 reasoning controls travel as extra-body fields
 * (`thinking: {"type": "enabled"|"disabled"}` and `reasoning_effort`), which
 * the openai-compatible adapter's providerOptions schema strips. A fetch
 * wrapper injects them into the serialized JSON body right before the request
 * leaves — one injection point that covers streaming and non-streaming calls
 * alike. Values only enter the request when the user set them explicitly, so
 * other OpenAI-compatible servers never receive unknown fields.
 */
export function createDeepSeekBodyFetch(
  thinkingMode: "on" | "off" | null,
  reasoningEffort: "low" | "high" | "max" | null,
): typeof fetch {
  if (!thinkingMode && !reasoningEffort) return fetch;
  return async (input, init) => {
    if (init?.body && typeof init.body === "string" && init.body.startsWith("{")) {
      try {
        const body = JSON.parse(init.body) as Record<string, unknown>;
        if (thinkingMode) body.thinking = { type: thinkingMode === "on" ? "enabled" : "disabled" };
        if (reasoningEffort) body.reasoning_effort = reasoningEffort;
        init = { ...init, body: JSON.stringify(body) };
      } catch {
        // Unparseable body — pass it through untouched and let the API respond.
      }
    }
    return fetch(input, init);
  };
}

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
        baseURL: resolveAnthropicBaseURL(config.baseURL),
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
        fetch: createDeepSeekBodyFetch(
          resolveThinkingMode(config),
          resolveReasoningEffort(config),
        ),
      });
      return compatible(config.model);
    }
    case "mock":
      throw new ConfigError("The mock provider is handled at the operation level.");
  }
}
