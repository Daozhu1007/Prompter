/**
 * v0.8 Prompter Search Layer — provider-neutral contracts.
 *
 * Web Search is a Prompter capability, not a model capability: the selected
 * LLM provider must not determine whether Prompter can search. Every adapter
 * normalizes its hosted-MCP output into NormalizedSearchEvidence — Exa and
 * Parallel specific shapes never leak past this module. The contract is
 * deliberately additive and small so BYOK/OAuth/provider-native search can be
 * added later without touching Intent Core.
 */

export const SEARCH_PROVIDER_IDS = ["exa", "parallel"] as const;

export type SearchProviderId = (typeof SEARCH_PROVIDER_IDS)[number];

/** Setting-level choice: a pinned provider or the deterministic auto pick. */
export type SearchProviderSetting = SearchProviderId | "auto";

/**
 * One normalized web result. `provider`/`query` carry provenance so the
 * evidence can always be traced back to what was asked where — and so it can
 * never masquerade as user-supplied material (provenance origin: web-search).
 */
export interface NormalizedSearchEvidence {
  title: string | null;
  url: string;
  snippet: string;
  provider: SearchProviderId;
  query: string;
}

/** Web Search settings (v0.8, §8). Default is conservative: disabled. */
export interface WebSearchSettings {
  enabled: boolean;
  provider: SearchProviderSetting;
}

/** Injectable transport for deterministic tests (no live endpoints in CI). */
export type SearchFetch = typeof fetch;

/**
 * Terminal outcome of one research augmentation pass. The layer NEVER throws:
 * every provider/transport failure resolves to a `failed` outcome so search
 * can stay non-fatal for the clarification loop.
 */
export type SearchOutcome =
  | { status: "ok"; provider: SearchProviderId; evidence: NormalizedSearchEvidence[] }
  | { status: "failed"; reason: string };
