import fs from "node:fs/promises";
import path from "node:path";
import { llmConfigSchema, type LlmConfig } from "../lib/schemas";
import type { ProviderSettings, ProviderState } from "./types";

export type ResolvedIntelligence =
  | { status: "ready"; config: LlmConfig; source: "user" | "env" | "dev-file" }
  | { status: "none" };

export type ResolveOptions = {
  root?: string;
  env?: Record<string, string | undefined>;
};

const DEV_FILE = ".live-config.tmp.json";

function normalize(
  value: unknown,
): LlmConfig | null {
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
 * Default intelligence for Prompter Next: the product must work without the
 * user ever configuring a model. Resolution order:
 *
 *   1. explicit user connection from the in-app settings dialog (a developer
 *      / fallback override — the only place credentials are user-entered);
 *   2. PROMPTER_NEXT_LLM_CONFIG env var pointing at a JSON file with the same
 *      shape (documented development environment configuration);
 *   3. the repository's existing `.live-config.tmp.json` live-eval config,
 *      already gitignored — reusing an existing Prompter-owned configuration;
 *   4. nothing: the caller renders the development bootstrap state.
 *
 * PROMPTER_NEXT_DISABLE_DEFAULT_LLM=1 suppresses 2 and 3 (used by tests to
 * exercise the no-provider state) but never overrides an explicit user
 * connection. Values are never logged; only the source name leaves this
 * module besides the config itself, which stays inside the main process.
 */
export async function resolveDefaultIntelligence(
  explicit: ProviderSettings | null | undefined,
  options: ResolveOptions = {},
): Promise<ResolvedIntelligence> {
  const env = options.env ?? process.env;
  if (explicit?.enabled) {
    const config = normalize({
      ...explicit,
      baseURL: explicit.baseURL?.trim() || undefined,
    });
    if (config) return { status: "ready", config, source: "user" };
  }
  if (env.PROMPTER_NEXT_DISABLE_DEFAULT_LLM === "1")
    return { status: "none" };
  const candidates: { source: "env" | "dev-file"; file?: string }[] = [];
  const fromEnv = env.PROMPTER_NEXT_LLM_CONFIG?.trim();
  if (fromEnv) candidates.push({ source: "env", file: path.resolve(fromEnv) });
  if (options.root)
    candidates.push({
      source: "dev-file",
      file: path.join(path.resolve(options.root), DEV_FILE),
    });
  for (const candidate of candidates) {
    if (!candidate.file) continue;
    try {
      const raw = await fs.readFile(candidate.file, "utf8");
      const config = normalize(JSON.parse(raw));
      if (config) return { status: "ready", config, source: candidate.source };
    } catch {
      // Missing or malformed candidate files are skipped, never fatal.
    }
  }
  return { status: "none" };
}

export async function providerState(
  explicit: ProviderSettings | null | undefined,
  options: ResolveOptions = {},
): Promise<ProviderState> {
  const resolved = await resolveDefaultIntelligence(explicit, options);
  return resolved.status === "ready"
    ? { status: "ready", source: resolved.source }
    : { status: "none" };
}
