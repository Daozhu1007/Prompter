import {
  SOURCE_FETCH_MAX_BYTES,
  SOURCE_FETCH_TIMEOUT_MS,
  SOURCE_TEXT_MAX_CHARS,
} from "../constants";

/**
 * Server-side source fetcher (v0.5, F1/F5): reads USER-SUPPLIED http/https
 * links only — no search APIs, no tool loops, and a fetch failure never
 * blocks the loop (the caller turns a failure into a "failed" SourceRef).
 *
 * GitHub repo URLs are mapped to their README via raw.githubusercontent.com
 * (HEAD ref first, then the repository's default branch). HTML is reduced to
 * text with a minimal hand-rolled stripper (F: no new dependencies). Output
 * text is truncated to SOURCE_TEXT_MAX_CHARS.
 */

export interface FetchSourceOk {
  ok: true;
  text: string;
  finalUrl: string;
}

export interface FetchSourceFail {
  ok: false;
  reason: string;
}

export type FetchSourceResult = FetchSourceOk | FetchSourceFail;

export interface FetchSourceOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxChars?: number;
  fetchImpl?: typeof fetch;
}

export type SourceFetcher = (url: string) => Promise<FetchSourceResult>;

export function fetchSource(
  url: string,
  options: FetchSourceOptions = {},
): Promise<FetchSourceResult> {
  const doFetch = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? SOURCE_FETCH_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? SOURCE_FETCH_MAX_BYTES;
  const maxChars = options.maxChars ?? SOURCE_TEXT_MAX_CHARS;

  return fetchAndExtract(url, { doFetch, timeoutMs, maxBytes, maxChars });
}

/**
 * Fills the analyze payload's url sources with fetched text or a failure
 * reason (server-side step; the client sends refs only). Idempotent: sources
 * that already carry text/failure are left untouched, so a streaming path
 * that delegates to the non-streaming operation never fetches twice.
 */
export async function resolveAnalyzeSources<
  P extends {
    sources?: Array<{ id: string; kind: string; label: string; text?: string | null; failure?: string | null }> | null | undefined;
  },
>(payload: P, fetcher: SourceFetcher): Promise<P> {
  if (!payload.sources || payload.sources.length === 0) return payload;
  const sources = await Promise.all(
    payload.sources.map(async (source) => {
      if (source.kind !== "url" || source.text || source.failure) return source;
      const result = await fetcher(source.label);
      return result.ok
        ? { ...source, text: result.text }
        : { ...source, failure: result.reason };
    }),
  );
  return { ...payload, sources };
}

async function fetchAndExtract(
  url: string,
  ctx: { doFetch: typeof fetch; timeoutMs: number; maxBytes: number; maxChars: number },
): Promise<FetchSourceResult> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, reason: "The link is not a valid URL." };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, reason: "Only http(s) links can be read." };
  }

  if (isGitHubRepoUrl(parsed)) {
    return fetchGitHubReadme(parsed, ctx);
  }
  return fetchAndExtractDirect(url, ctx);
}

function isGitHubRepoUrl(url: URL): boolean {
  if (url.hostname !== "github.com" && url.hostname !== "www.github.com") return false;
  const segments = url.pathname.split("/").filter(Boolean);
  return segments.length >= 2 && segments.length <= 3 && segments[0] !== "orgs";
}

/**
 * Maps github.com/{owner}/{repo} (optionally /tree/…) to the repository
 * README: raw.githubusercontent.com/{owner}/{repo}/HEAD/README.md first, then
 * the API-reported default branch, then the common literals "main"/"master".
 */
async function fetchGitHubReadme(
  url: URL,
  ctx: { doFetch: typeof fetch; timeoutMs: number; maxBytes: number; maxChars: number },
): Promise<FetchSourceResult> {
  const [owner, repo] = url.pathname.split("/").filter(Boolean);
  const branchCandidates: string[] = ["HEAD"];

  const apiResult = await fetchText(
    `https://api.github.com/repos/${owner}/${repo}`,
    { ...ctx, maxBytes: 64_000 },
  );
  if (apiResult.ok) {
    try {
      const defaultBranch = (JSON.parse(apiResult.text) as { default_branch?: unknown })
        .default_branch;
      if (typeof defaultBranch === "string" && defaultBranch) branchCandidates.push(defaultBranch);
    } catch {
      // API returned something unexpected — the literal fallbacks still apply.
    }
  }
  branchCandidates.push("main", "master");

  let lastReason = "The repository README could not be read.";
  for (const branch of [...new Set(branchCandidates)]) {
    const readmeUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/README.md`;
    const result = await fetchText(readmeUrl, ctx);
    if (result.ok) {
      return {
        ok: true,
        text: truncate(result.text, ctx.maxChars),
        finalUrl: readmeUrl,
      };
    }
    // The API/reportable failure is the interesting one; plain 404s while
    // probing branches are expected and only recorded as the last resort.
    if (!result.notFound) lastReason = result.reason;
  }
  return { ok: false, reason: lastReason };
}

async function fetchAndExtractDirect(
  url: string,
  ctx: { doFetch: typeof fetch; timeoutMs: number; maxBytes: number; maxChars: number },
): Promise<FetchSourceResult> {
  let response: Response;
  try {
    response = await ctx.doFetch(url, { redirect: "follow", signal: AbortSignal.timeout(ctx.timeoutMs) });
  } catch (error) {
    return { ok: false, reason: fetchFailureReason(error) };
  }
  if (!response.ok) {
    return { ok: false, reason: `The link returned HTTP ${response.status}.` };
  }

  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  if (contentType && !contentType.startsWith("text/") && !contentType.includes("json")) {
    return { ok: false, reason: `Unsupported content type (${contentType.split(";")[0]}).` };
  }

  const read = await readWithCap(response, ctx.maxBytes);
  if (!read.ok) return read;
  if (contentType.includes("html")) {
    return {
      ok: true,
      text: truncate(htmlToText(read.text), ctx.maxChars),
      finalUrl: response.url || url,
    };
  }
  return { ok: true, text: truncate(read.text, ctx.maxChars), finalUrl: response.url || url };
}

interface FetchTextOk {
  ok: true;
  text: string;
}
interface FetchTextFail {
  ok: false;
  reason: string;
  notFound: boolean;
}

async function fetchText(
  url: string,
  ctx: { doFetch: typeof fetch; timeoutMs: number; maxBytes: number },
): Promise<FetchTextOk | FetchTextFail> {
  let response: Response;
  try {
    response = await ctx.doFetch(url, { redirect: "follow", signal: AbortSignal.timeout(ctx.timeoutMs) });
  } catch (error) {
    return { ok: false, reason: fetchFailureReason(error), notFound: false };
  }
  if (!response.ok) {
    return {
      ok: false,
      reason: `The link returned HTTP ${response.status}.`,
      notFound: response.status === 404,
    };
  }
  const read = await readWithCap(response, ctx.maxBytes);
  return read.ok ? { ok: true, text: read.text } : { ok: false, reason: read.reason, notFound: false };
}

/**
 * Streams the body with a hard byte cap so an oversized link is rejected
 * instead of buffered whole (500KB budget, F2 spec).
 */
async function readWithCap(
  response: Response,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; reason: string; notFound: boolean }> {
  try {
    if (!response.body) return { ok: true, text: await response.text() };
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return {
          ok: false,
          reason: `The linked page exceeds the ${Math.round(maxBytes / 1000)} KB reading budget.`,
          notFound: false,
        };
      }
      chunks.push(value);
    }
    const parts = chunks.map((chunk) => Buffer.from(chunk));
    return { ok: true, text: Buffer.concat(parts).toString("utf-8") };
  } catch (error) {
    return { ok: false, reason: fetchFailureReason(error), notFound: false };
  }
}

function fetchFailureReason(error: unknown): string {
  if (error instanceof Error && error.name === "TimeoutError") {
    return "The link took too long to respond (10s limit).";
  }
  return `The link could not be fetched (${error instanceof Error ? error.message : "unknown error"}).`;
}

function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}…[truncated]`;
}

/**
 * Minimal HTML → text: drop script/style/comment blocks, turn block closing
 * tags into newlines, strip remaining tags, decode the common entities,
 * collapse whitespace. Deliberately lossy — the model only needs gist-level
 * fidelity, and correctness of provenance comes from the recorded finalUrl.
 */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<script\b[\s\S]*?<\/script\s*>/gi, " ")
      .replace(/<style\b[\s\S]*?<\/style\s*>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<\/(p|div|li|tr|h[1-6]|section|article|blockquote|pre|table|ul|ol|br)\s*>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^[ \t]+|[ \t]+$/gm, "")
    .trim();
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, " ");
}
