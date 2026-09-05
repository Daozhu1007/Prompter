import type { SearchFetch } from "./types";

/**
 * Tolerant stateless MCP transport (v0.8, §2).
 *
 * Direct client → hosted anonymous MCP endpoint, following the proven
 * OpenCode-style single-shot pattern instead of a full MCP client: one
 * JSON-RPC `tools/call` per request, no initialize/session handshake (the
 * stateless call is verified to keep working on both alpha endpoints).
 *
 * Responses may be normal JSON or SSE-style `data:` payloads (Exa always
 * answers in SSE framing even for plain JSON requests), so parsing tolerates
 * both. No forbidden browser headers (e.g. User-Agent) are ever set —
 * only `content-type` and the dual `accept` the spec requires.
 */

export class McpCallError extends Error {
  /** "http": non-2xx; "protocol": JSON-RPC error / unusable body; "tool": isError result. */
  kind: "http" | "protocol" | "tool";
  status?: number;

  constructor(message: string, kind: "http" | "protocol" | "tool", status?: number) {
    super(message);
    this.name = "McpCallError";
    this.kind = kind;
    this.status = status;
  }
}

export interface McpToolOutput {
  /** Concatenated text of every text content block in the tool result. */
  text: string;
}

interface JsonRpcEnvelope {
  id?: unknown;
  result?: { isError?: unknown; content?: unknown };
  error?: { message?: unknown; code?: unknown };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Extract JSON-RPC response candidates from a body that may be plain JSON, a
 * JSON array, or SSE framing (`data:` lines). Malformed candidates are skipped
 * — the first envelope with a result or error wins.
 */
export function extractJsonRpcEnvelope(text: string): JsonRpcEnvelope | null {
  const candidates: unknown[] = [];
  const trimmed = text.trim();
  if (trimmed.length > 0) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) candidates.push(...parsed);
      else candidates.push(parsed);
    } catch {
      // Not plain JSON — the SSE scan below still applies.
    }
  }
  for (const line of text.split("\n")) {
    const stripped = line.trim();
    if (!stripped.startsWith("data:")) continue;
    const payload = stripped.slice("data:".length).trim();
    if (!payload || payload === "[DONE]") continue;
    try {
      candidates.push(JSON.parse(payload));
    } catch {
      // Skip malformed SSE payloads.
    }
  }
  for (const candidate of candidates) {
    if (!isRecord(candidate)) continue;
    if ("result" in candidate || "error" in candidate) {
      return candidate as JsonRpcEnvelope;
    }
  }
  return null;
}

/**
 * One stateless `tools/call` against a hosted MCP endpoint. Throws
 * McpCallError on transport, protocol, or tool-level failure — callers treat
 * every kind the same (a failed provider attempt).
 */
export async function mcpToolsCall(options: {
  endpoint: string;
  tool: string;
  args: Record<string, unknown>;
  timeoutMs: number;
  signal?: AbortSignal;
  fetchImpl?: SearchFetch;
}): Promise<McpToolOutput> {
  const timeoutSignal = AbortSignal.timeout(options.timeoutMs);
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeoutSignal])
    : timeoutSignal;

  const fetchImpl = options.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(options.endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: options.tool, arguments: options.args },
      }),
      signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    if (error instanceof Error && error.name === "TimeoutError") throw error;
    throw new McpCallError(
      error instanceof Error ? error.message : "The search endpoint could not be reached.",
      "http",
    );
  }

  if (!response.ok) {
    throw new McpCallError(`The search endpoint returned HTTP ${response.status}.`, "http", response.status);
  }

  let body: string;
  try {
    body = await response.text();
  } catch {
    throw new McpCallError("The search endpoint response could not be read.", "protocol");
  }
  const envelope = extractJsonRpcEnvelope(body);
  if (!envelope) {
    throw new McpCallError("The search endpoint returned an unusable response.", "protocol");
  }
  if (envelope.error) {
    const message = typeof envelope.error.message === "string" ? envelope.error.message : "The search request was rejected.";
    throw new McpCallError(message, "protocol");
  }
  const content = isRecord(envelope.result) && Array.isArray(envelope.result.content)
    ? envelope.result.content
    : [];
  const isError = isRecord(envelope.result) && envelope.result.isError === true;
  const text = content
    .map((block) => (isRecord(block) && block.type === "text" && typeof block.text === "string" ? block.text : ""))
    .filter((text) => text.length > 0)
    .join("\n");
  if (isError) {
    throw new McpCallError(
      truncate(text || "The search tool reported an error."),
      "tool",
    );
  }
  if (text.length === 0) {
    // A structurally valid result with no text content carries no evidence —
    // treat it as an unusable response rather than silent success.
    throw new McpCallError("The search endpoint returned no usable content.", "protocol");
  }
  return { text };
}

function truncate(text: string, max = 200): string {
  return text.length <= max ? text : `${text.slice(0, max).trimEnd()}…`;
}
