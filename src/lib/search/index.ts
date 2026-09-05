import { SEARCH_PROVIDERS } from "./providers";
import type {
  NormalizedSearchEvidence,
  SearchFetch,
  SearchOutcome,
  SearchProviderId,
  SearchProviderSetting,
} from "./types";

export { SEARCH_PROVIDER_IDS } from "./types";
export type {
  NormalizedSearchEvidence,
  SearchOutcome,
  SearchProviderId,
  SearchProviderSetting,
  SearchFetch,
} from "./types";

/**
 * Prompter-owned search orchestration (v0.8, §3): deterministic provider
 * selection, one fallback attempt at most, and a hard non-fatal contract —
 * `runWebSearch` never throws; every failure is a `failed` outcome.
 *
 * Auto mode picks the primary provider deterministically from the Prompter
 * session id, so the same session stays stable while traffic distributes
 * across Exa/Parallel. A failing primary (timeout / 4xx / 5xx / unusable
 * response, including a structurally valid reply that normalizes to zero
 * usable evidence) gets exactly ONE fallback attempt with the other provider
 * in auto mode; a user-pinned provider is honored as-is. Search timeouts are
 * fully separate from the LLM progress-aware timeout/recovery system.
 */

/** Recommended initial per-provider-call budget (spec §3). */
export const SEARCH_TIMEOUT_MS = 25_000;
/** Alpha cap: at most TWO focused queries per research cycle (spec §4). */
export const MAX_SEARCH_QUERIES = 2;
/** Keep the augmented prompt small: dedupe by URL, cap the merged items. */
export const MAX_EVIDENCE_ITEMS = 6;

const AUTO_ORDER: readonly SearchProviderId[] = ["exa", "parallel"];

/** Deterministic per-session provider pick (stable within a session). */
export function selectAutoProviders(sessionId: string): [SearchProviderId, SearchProviderId] {
  let hash = 0x811c9dc5;
  for (let index = 0; index < sessionId.length; index += 1) {
    hash ^= sessionId.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  const primary = AUTO_ORDER[hash % AUTO_ORDER.length]!;
  const fallback = AUTO_ORDER.find((id) => id !== primary)!;
  return [primary, fallback];
}

function normalizeEvidence(
  raw: readonly NormalizedSearchEvidence[],
): NormalizedSearchEvidence[] {
  const seenUrls = new Set<string>();
  const evidence: NormalizedSearchEvidence[] = [];
  for (const item of raw) {
    const url = item.url.trim();
    const snippet = item.snippet.trim();
    if (!url || !snippet || seenUrls.has(url)) continue;
    seenUrls.add(url);
    evidence.push({ ...item, url, snippet });
    if (evidence.length >= MAX_EVIDENCE_ITEMS) break;
  }
  return evidence;
}

export async function runWebSearch(options: {
  queries: readonly string[];
  provider: SearchProviderSetting;
  sessionId: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  fetchImpl?: SearchFetch;
}): Promise<SearchOutcome> {
  const queries = options.queries
    .map((query) => query.trim())
    .filter((query) => query.length > 0)
    .slice(0, MAX_SEARCH_QUERIES);
  if (queries.length === 0) {
    return { status: "failed", reason: "No usable search queries were provided." };
  }

  const timeoutMs = options.timeoutMs ?? SEARCH_TIMEOUT_MS;
  const [primary, fallback] =
    options.provider === "auto"
      ? selectAutoProviders(options.sessionId)
      : [options.provider, null];
  const attempts: SearchProviderId[] = fallback ? [primary, fallback] : [primary];

  const failures: string[] = [];
  for (const id of attempts) {
    if (options.signal?.aborted) {
      return { status: "failed", reason: "The search was cancelled." };
    }
    try {
      const evidence = normalizeEvidence(
        await SEARCH_PROVIDERS[id].search(queries, {
          timeoutMs,
          signal: options.signal,
          fetchImpl: options.fetchImpl,
          sessionId: options.sessionId,
        }),
      );
      // A structurally valid MCP reply can still map to zero usable items
      // (format drift, invalid URLs, empty highlights). That attempt is
      // unusable — success requires at least one evidence item, so the
      // auto fallback (if any) still applies.
      if (evidence.length === 0) {
        failures.push(`${id}: no usable evidence`);
        continue;
      }
      return { status: "ok", provider: id, evidence };
    } catch (error) {
      if (options.signal?.aborted) {
        return { status: "failed", reason: "The search was cancelled." };
      }
      failures.push(`${id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { status: "failed", reason: failures.join("; ") };
}
