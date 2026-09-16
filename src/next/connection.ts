import { llmConfigSchema, type LlmConfig } from "../lib/schemas";
import type { ProviderSettings, ProviderState } from "./types";

export type ResolvedConnection =
  | { status: "ready"; config: LlmConfig; source: "user" }
  | { status: "none" };

function normalize(value: unknown): LlmConfig | null {
  const parsed = llmConfigSchema.safeParse(value);
  if (!parsed.success) return null;
  const config = parsed.data;
  // A usable connection needs somewhere to go; empty credentials can never
  // work and would only surface later as a confusing model error.
  if (!config.model.trim() || !config.apiKey.trim()) return null;
  if (config.provider === "openai-compatible" && !config.baseURL?.trim())
    return null;
  return config;
}

/**
 * P0.6.1 owner decision: the ONLY model configuration source in the product
 * runtime is the explicit in-app Connection Settings. There is no default
 * intelligence and there are no fallbacks — the product never reads
 * `.live-config.tmp.json`, never reads `PROMPTER_NEXT_LLM_CONFIG`, never
 * touches the filesystem or the environment to find a model. A user who did
 * not connect a service inside Prompter gets `{ status: "none" }`, and no
 * paid call can happen. Live-eval and test harnesses load their own config
 * explicitly and pass it through this same explicit channel (or mock the
 * model boundary); they never rely on hidden discovery.
 *
 * This module performs no I/O: nothing here can silently consume a
 * configuration the user did not enter.
 */
export function resolveConnection(
  explicit: ProviderSettings | null | undefined,
): ResolvedConnection {
  if (!explicit?.enabled) return { status: "none" };
  const config = normalize({
    ...explicit,
    baseURL: explicit.baseURL?.trim() || undefined,
  });
  if (!config) return { status: "none" };
  return { status: "ready", config, source: "user" };
}

export function providerState(
  explicit: ProviderSettings | null | undefined,
): ProviderState {
  const resolved = resolveConnection(explicit);
  return resolved.status === "ready"
    ? { status: "ready", source: resolved.source }
    : { status: "none" };
}
