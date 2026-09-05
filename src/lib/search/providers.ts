import { mcpToolsCall } from "./mcp";
import type {
  NormalizedSearchEvidence,
  SearchFetch,
  SearchProviderId,
} from "./types";

/**
 * Hosted anonymous MCP search adapters (v0.8). Tool names, endpoints, and
 * argument/parse shapes were verified live against both endpoints (stateless
 * tools/call, no handshake):
 *
 * - Exa `web_search_exa({ query, numResults })` — one query per call; the
 *   result text is blocks of `Title:/URL:/Published:/Author:/Highlights:`
 *   separated by `---` lines.
 * - Parallel `web_search({ objective, search_queries, session_id })` — all
 *   queries in one call; the result text is a JSON document with a
 *   `results[]` of `{ url, title, publish_date, excerpts[] }`.
 *
 * Parsing is tolerant: anything that cannot be mapped to a URL-bearing
 * evidence item is skipped, never invented.
 */

export const SNIPPET_MAX_CHARS = 800;
export const EXA_RESULTS_PER_QUERY = 4;

export interface ProviderSearchDeps {
  timeoutMs: number;
  signal?: AbortSignal;
  fetchImpl?: SearchFetch;
  /** Stable Prompter session id, passed through to Parallel's session_id. */
  sessionId?: string;
}

export interface SearchProvider {
  id: SearchProviderId;
  endpoint: string;
  /** Run the queries; throws on total failure, may return a partial merge. */
  search(queries: readonly string[], deps: ProviderSearchDeps): Promise<NormalizedSearchEvidence[]>;
}

function safeUrl(value: string): string | null {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function snippet(text: string): string {
  const collapsed = text
    // "..." separator lines inside Exa highlight runs are not content.
    .replace(/^\s*\.{2,}\s*$/gm, " ")
    .replace(/\s+/g, " ")
    .trim();
  return collapsed.length <= SNIPPET_MAX_CHARS
    ? collapsed
    : `${collapsed.slice(0, SNIPPET_MAX_CHARS).trimEnd()}…`;
}

/** Parse Exa's "Title:/URL:/…/Highlights:" blocks into evidence items. */
export function parseExaText(text: string, query: string): NormalizedSearchEvidence[] {
  const evidence: NormalizedSearchEvidence[] = [];
  for (const block of text.split(/\n\s*-{3,}\s*\n/)) {
    const urlMatch = block.match(/^URL:\s*(\S+)/m);
    if (!urlMatch) continue;
    const url = safeUrl(urlMatch[1]);
    if (!url) continue;
    const title = block.match(/^Title:\s*(.+)$/m)?.[1]?.trim() ?? null;
    const highlights = block.split(/^Highlights:\s*$/m)[1] ?? "";
    const item: NormalizedSearchEvidence = {
      title: title && title.length > 0 ? title : null,
      url,
      snippet: snippet(highlights),
      provider: "exa",
      query,
    };
    if (item.snippet.length > 0) evidence.push(item);
  }
  return evidence;
}

/** Parse Parallel's JSON result document into evidence items. */
export function parseParallelText(text: string, query: string): NormalizedSearchEvidence[] {
  const evidence: NormalizedSearchEvidence[] = [];
  for (const part of text.split(/\n\s*-{3,}\s*\n/)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(part.trim());
    } catch {
      continue;
    }
    const results = typeof parsed === "object" && parsed !== null && Array.isArray((parsed as { results?: unknown }).results)
      ? (parsed as { results: unknown[] }).results
      : [];
    for (const entry of results) {
      if (typeof entry !== "object" || entry === null) continue;
      const record = entry as { url?: unknown; title?: unknown; excerpts?: unknown };
      if (typeof record.url !== "string") continue;
      const url = safeUrl(record.url);
      if (!url) continue;
      const excerpts = Array.isArray(record.excerpts)
        ? record.excerpts.filter((excerpt): excerpt is string => typeof excerpt === "string")
        : [];
      const title = typeof record.title === "string" && record.title.trim().length > 0 ? record.title.trim() : null;
      const item: NormalizedSearchEvidence = {
        title,
        url,
        snippet: snippet(excerpts.join(" ")),
        provider: "parallel",
        query,
      };
      if (item.snippet.length > 0) evidence.push(item);
    }
  }
  return evidence;
}

const exaProvider: SearchProvider = {
  id: "exa",
  endpoint: "https://mcp.exa.ai/mcp",
  async search(queries, deps) {
    const collected: NormalizedSearchEvidence[] = [];
    let lastError: unknown;
    let failures = 0;
    for (const query of queries) {
      try {
        const output = await mcpToolsCall({
          endpoint: this.endpoint,
          tool: "web_search_exa",
          args: { query, numResults: EXA_RESULTS_PER_QUERY },
          timeoutMs: deps.timeoutMs,
          signal: deps.signal,
          fetchImpl: deps.fetchImpl,
        });
        collected.push(...parseExaText(output.text, query));
      } catch (error) {
        failures += 1;
        lastError = error;
      }
    }
    // A provider failed only when EVERY call failed; partial merges survive.
    if (failures > 0 && collected.length === 0) throw lastError;
    return collected;
  },
};

const parallelProvider: SearchProvider = {
  id: "parallel",
  endpoint: "https://search.parallel.ai/mcp",
  async search(queries, deps) {
    const output = await mcpToolsCall({
      endpoint: this.endpoint,
      tool: "web_search",
      args: {
        objective: queries.join("; "),
        search_queries: [...queries],
        ...(deps.sessionId ? { session_id: deps.sessionId } : {}),
      },
      timeoutMs: deps.timeoutMs,
      signal: deps.signal,
      fetchImpl: deps.fetchImpl,
    });
    return parseParallelText(output.text, queries.join("; "));
  },
};

export const SEARCH_PROVIDERS: Record<SearchProviderId, SearchProvider> = {
  exa: exaProvider,
  parallel: parallelProvider,
};
