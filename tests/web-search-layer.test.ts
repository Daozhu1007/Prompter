import { describe, expect, it } from "vitest";
import { extractJsonRpcEnvelope, McpCallError } from "@/lib/search/mcp";
import { parseExaText, parseParallelText } from "@/lib/search/providers";
import { MAX_EVIDENCE_ITEMS, MAX_SEARCH_QUERIES, runWebSearch, selectAutoProviders } from "@/lib/search";
import type { SearchFetch, SearchProviderId } from "@/lib/search/types";

/**
 * v0.8 Prompter Search Layer (spec §12 F/G/H + §2/§3): deterministic mocked
 * fetch — CI never touches the live Exa/Parallel endpoints. Covers both
 * verified wire shapes (Exa always answers in SSE framing, Parallel in plain
 * JSON), provider fallback (exactly one), pinned providers (no fallback),
 * complete failure, and the tolerant MCP parsing rules.
 */

const EXA_ENDPOINT = "https://mcp.exa.ai/mcp";
const PARALLEL_ENDPOINT = "https://search.parallel.ai/mcp";

// The Exa response shape captured live from the anonymous endpoint.
const EXA_TEXT = [
  "Title: OpenAI Launches GPT-6 Astra With Added Guardrails — Bloomberg",
  "URL: https://www.bloomberg.com/news/articles/gpt6-astra",
  "Published: 2026-09-03T18:00:24.000Z",
  "Author: Rachel Metz",
  "Highlights:",
  "OpenAI rolled out GPT-6 Astra to business users in its Daybreak program.",
  "...",
  "Both versions have safeguards against its most cutting-edge cyber capabilities.",
  "",
  "---",
  "",
  "Title: GPT-6 Astra: A new generation of intelligence | OpenAI",
  "URL: https://openai.com/index/gpt-6-astra/",
  "Published: 2026-09-04",
  "Author: N/A",
  "Highlights:",
  "GPT-6 Astra is our most capable model, built for the hardest end-to-end work.",
].join("\n");

// The Parallel response shape captured live from the anonymous endpoint.
const PARALLEL_TEXT = JSON.stringify({
  search_id: "search_test",
  results: [
    {
      url: "https://openai.com/index/gpt-6-astra/",
      title: "GPT-6 Astra: A new generation of intelligence | OpenAI",
      publish_date: "2026-09-04",
      excerpts: [
        "GPT-6 Astra is our most capable model, built for the hardest end-to-end work.",
        "Reasoning effort supports low, medium, high, xhigh, and max.",
      ],
    },
    {
      url: "not-a-valid-url",
      title: "Skipped — unparsable URL",
      excerpts: ["should never appear"],
    },
  ],
});

function jsonRpcToolResult(text: string): unknown {
  return {
    jsonrpc: "2.0",
    id: 1,
    result: { content: [{ type: "text", text }], _meta: {} },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function sseResponse(events: unknown[], status = 200): Response {
  const body = events
    .map((event) => `event: message\ndata: ${JSON.stringify(event)}\n\n`)
    .join("");
  return new Response(body, {
    status,
    headers: { "content-type": "text/event-stream" },
  });
}

interface RecordedCall {
  url: string;
  init?: RequestInit;
}

function mockFetch(
  handler: (url: string, init: RequestInit | undefined) => Response | Promise<Response>,
): { fetch: SearchFetch; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({ url, init });
    return handler(url, init);
  }) as SearchFetch;
  return { fetch: fetchImpl, calls };
}

/** A fetch that never responds but honors abort/timeout signals (like real fetch). */
function hangingFetch(): SearchFetch {
  return ((_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () =>
        reject(new DOMException("The operation was aborted.", "TimeoutError")),
      );
    })) as SearchFetch;
}

/** A wire-shaped response the given provider's parser maps to real evidence —
 *  Exa block text is only usable by the Exa parser, Parallel JSON only by Parallel's. */
function usableResponse(id: SearchProviderId): Response {
  return id === "exa"
    ? sseResponse([jsonRpcToolResult(EXA_TEXT)])
    : jsonResponse(jsonRpcToolResult(PARALLEL_TEXT));
}

const QUERIES = ["GPT-6 Astra capabilities benchmarks", "GPT-6 Astra release date availability"];

describe("tolerant MCP envelope extraction (§2)", () => {
  it("parses a plain JSON response", () => {
    const envelope = extractJsonRpcEnvelope(JSON.stringify(jsonRpcToolResult(EXA_TEXT)));
    expect(envelope?.result).toBeDefined();
  });

  it("parses SSE data: payloads", () => {
    const envelope = extractJsonRpcEnvelope(
      `event: message\ndata: ${JSON.stringify(jsonRpcToolResult(EXA_TEXT))}\n\n`,
    );
    expect(envelope?.result).toBeDefined();
  });

  it("skips malformed SSE payloads and finds the well-formed one", () => {
    const good = JSON.stringify(jsonRpcToolResult(EXA_TEXT));
    const envelope = extractJsonRpcEnvelope(`data: {broken json\n\ndata: ${good}\n\n`);
    expect(envelope?.result).toBeDefined();
  });

  it("returns null when no JSON-RPC envelope exists", () => {
    expect(extractJsonRpcEnvelope("hello world, not json at all")).toBeNull();
  });
});

describe("provider output normalization (§12 F/G)", () => {
  it("normalizes the Exa Title/URL/Highlights block format (F)", () => {
    const evidence = parseExaText(EXA_TEXT, QUERIES[0]!);
    expect(evidence).toHaveLength(2);
    expect(evidence[0]).toMatchObject({
      title: "OpenAI Launches GPT-6 Astra With Added Guardrails — Bloomberg",
      url: "https://www.bloomberg.com/news/articles/gpt6-astra",
      provider: "exa",
      query: QUERIES[0],
    });
    expect(evidence[0]!.snippet).toContain("Daybreak program");
    expect(evidence[0]!.snippet).not.toContain("...");
    expect(evidence[1]!.url).toBe("https://openai.com/index/gpt-6-astra/");
  });

  it("normalizes the Parallel JSON results format (F)", () => {
    const evidence = parseParallelText(PARALLEL_TEXT, QUERIES[0]!);
    expect(evidence).toHaveLength(1); // the invalid-URL result is dropped
    expect(evidence[0]).toMatchObject({
      title: "GPT-6 Astra: A new generation of intelligence | OpenAI",
      url: "https://openai.com/index/gpt-6-astra/",
      provider: "parallel",
    });
    expect(evidence[0]!.snippet).toContain("most capable model");
  });

  it("caps snippet length so the augmented prompt stays small", () => {
    const long = parseExaText(
      `Title: t\nURL: https://example.com/a\nHighlights:\n${"word ".repeat(500)}`,
      "q",
    );
    expect(long[0]!.snippet.length).toBeLessThanOrEqual(801);
  });

  it("never invents evidence from unparsable text (F)", () => {
    expect(parseExaText("total garbage, no blocks", "q")).toHaveLength(0);
    expect(parseParallelText("total garbage, no json", "q")).toHaveLength(0);
  });
});

describe("provider selection (§3)", () => {
  it("auto selection is deterministic per session and distributes across providers", () => {
    const first = selectAutoProviders("session-alpha");
    expect(first).toEqual(selectAutoProviders("session-alpha"));
    expect(first[0]).not.toEqual(first[1]);
    const primaries = new Set(
      ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"].map((id) => selectAutoProviders(id)[0]),
    );
    expect(primaries.size).toBe(2); // traffic actually distributes
  });
});

describe("runWebSearch outcomes", () => {
  const SESSION = "session-alpha";
  const [PRIMARY, SECONDARY] = selectAutoProviders(SESSION);
  const PRIMARY_ENDPOINT = PRIMARY === "exa" ? EXA_ENDPOINT : PARALLEL_ENDPOINT;
  const SECONDARY_ENDPOINT = SECONDARY === "exa" ? EXA_ENDPOINT : PARALLEL_ENDPOINT;

  it("returns normalized evidence from the Exa SSE wire shape (F/G)", async () => {
    const { fetch, calls } = mockFetch(() => sseResponse([jsonRpcToolResult(EXA_TEXT)]));
    const outcome = await runWebSearch({
      queries: [QUERIES[0]!],
      provider: "auto",
      sessionId: SESSION,
      fetchImpl: fetch,
    });
    expect(outcome.status).toBe("ok");
    if (outcome.status !== "ok") return;
    expect(outcome.evidence[0]!.provider).toBe("exa");
    expect(calls).toHaveLength(1);
    // §2: the request is a stateless JSON-RPC tools/call with the dual Accept.
    const init = calls[0]!.init!;
    expect(JSON.parse(String(init.body))).toMatchObject({
      jsonrpc: "2.0",
      method: "tools/call",
      params: { name: "web_search_exa", arguments: { query: QUERIES[0], numResults: 4 } },
    });
    expect(init.headers).toMatchObject({
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
    });
  });

  it("returns normalized evidence from the Parallel JSON wire shape in one call for both queries", async () => {
    const { fetch, calls } = mockFetch(() => jsonResponse(jsonRpcToolResult(PARALLEL_TEXT)));
    const outcome = await runWebSearch({
      queries: QUERIES,
      provider: "parallel",
      sessionId: "session-beta",
      fetchImpl: fetch,
    });
    expect(outcome.status).toBe("ok");
    if (outcome.status !== "ok") return;
    expect(outcome.provider).toBe("parallel");
    expect(outcome.evidence[0]!.provider).toBe("parallel");
    expect(calls).toHaveLength(1);
    const body = JSON.parse(String(calls[0]!.init!.body));
    expect(body.params.arguments).toMatchObject({
      search_queries: QUERIES,
      session_id: "session-beta",
    });
  });

  it("runs at most one MCP call per query on Exa and caps the query count (§4)", async () => {
    const { fetch, calls } = mockFetch(() => sseResponse([jsonRpcToolResult(EXA_TEXT)]));
    await runWebSearch({
      queries: [...QUERIES, "third query that must be dropped"],
      provider: "exa",
      sessionId: "s",
      fetchImpl: fetch,
    });
    expect(calls).toHaveLength(MAX_SEARCH_QUERIES);
  });

  it("falls back exactly once when the primary fails, then succeeds (§12 H)", async () => {
    const { fetch, calls } = mockFetch((url) =>
      url === PRIMARY_ENDPOINT ? jsonResponse({ error: "rate limited" }, 429) : usableResponse(SECONDARY),
    );
    const outcome = await runWebSearch({
      queries: [QUERIES[0]!],
      provider: "auto",
      sessionId: SESSION, // deterministic primary per the selection above
      fetchImpl: fetch,
    });
    expect(outcome.status).toBe("ok");
    if (outcome.status !== "ok") return;
    expect(outcome.provider).toBe(SECONDARY);
    expect(calls).toHaveLength(2); // primary + ONE fallback, never more
  });

  it("falls back on 5xx and on unusable bodies — at most once each (§12 H)", async () => {
    for (const primaryFailure of [
      () => jsonResponse({}, 500),
      () => new Response("<<html>not json</html>", { status: 200 }),
    ]) {
      const { fetch, calls } = mockFetch((url) =>
        url === PRIMARY_ENDPOINT ? primaryFailure() : usableResponse(SECONDARY),
      );
      const outcome = await runWebSearch({
        queries: [QUERIES[0]!],
        provider: "auto",
        sessionId: SESSION,
        timeoutMs: 60,
        fetchImpl: fetch,
      });
      expect(outcome.status).toBe("ok");
      if (outcome.status !== "ok") return;
      expect(outcome.provider).toBe(SECONDARY);
      expect(calls).toHaveLength(2);
    }
  });

  it("does not fall back for a pinned provider (§3 — explicit choice)", async () => {
    const { fetch, calls } = mockFetch(() => jsonResponse({}, 429));
    const outcome = await runWebSearch({
      queries: [QUERIES[0]!],
      provider: "exa",
      sessionId: SESSION,
      fetchImpl: fetch,
    });
    expect(outcome.status).toBe("failed");
    expect(calls).toHaveLength(1);
  });

  it("reports a complete failure non-fatally (§12 I prep)", async () => {
    const { fetch, calls } = mockFetch(() => jsonResponse({}, 500));
    const outcome = await runWebSearch({
      queries: [QUERIES[0]!],
      provider: "auto",
      sessionId: SESSION,
      fetchImpl: fetch,
    });
    expect(outcome.status).toBe("failed");
    if (outcome.status !== "failed") return;
    expect(outcome.reason).toContain("exa");
    expect(outcome.reason).toContain("parallel");
    expect(calls).toHaveLength(2);
  });

  it("treats a JSON-RPC error envelope and an isError tool result as failures", async () => {
    const rpcError = mockFetch(() =>
      jsonResponse({ jsonrpc: "2.0", id: 1, error: { code: -32000, message: "denied" } }),
    );
    const rpcOutcome = await runWebSearch({
      queries: ["q"],
      provider: "exa",
      sessionId: "s",
      fetchImpl: rpcError.fetch,
    });
    expect(rpcOutcome.status).toBe("failed");

    const toolError = mockFetch(() =>
      jsonResponse({
        jsonrpc: "2.0",
        id: 1,
        result: { isError: true, content: [{ type: "text", text: "rate limited, slow down" }] },
      }),
    );
    const toolOutcome = await runWebSearch({
      queries: ["q"],
      provider: "exa",
      sessionId: "s",
      fetchImpl: toolError.fetch,
    });
    expect(toolOutcome.status).toBe("failed");
    if (toolOutcome.status !== "failed") return;
    expect(toolOutcome.reason).toContain("rate limited");
  });

  it("aborts a hanging primary endpoint via the per-call timeout and falls back (§3)", async () => {
    const calls: string[] = [];
    const fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof _input === "string" ? _input : String(_input);
      calls.push(url);
      if (url === PRIMARY_ENDPOINT) return hangingFetch()(url, init);
      return Promise.resolve(usableResponse(SECONDARY));
    }) as SearchFetch;
    const outcome = await runWebSearch({
      queries: ["q"],
      provider: "auto",
      sessionId: SESSION,
      timeoutMs: 40,
      fetchImpl: fetch,
    });
    expect(outcome.status).toBe("ok");
    if (outcome.status !== "ok") return;
    expect(outcome.provider).toBe(SECONDARY);
    expect(calls).toEqual([PRIMARY_ENDPOINT, SECONDARY_ENDPOINT]);
  });

  it("caps merged evidence after dedupe", async () => {
    const text = Array.from({ length: 10 }, (_, index) =>
      `Title: t${index}\nURL: https://example.com/${index}\nHighlights:\ncontent ${index}`,
    ).join("\n\n---\n\n");
    const { fetch } = mockFetch(() => sseResponse([jsonRpcToolResult(text)]));
    const outcome = await runWebSearch({
      queries: [QUERIES[0]!],
      provider: "exa",
      sessionId: "s",
      fetchImpl: fetch,
    });
    expect(outcome.status).toBe("ok");
    if (outcome.status !== "ok") return;
    expect(outcome.evidence).toHaveLength(MAX_EVIDENCE_ITEMS);
  });

  it("fails without any request when no usable queries remain", async () => {
    const { fetch, calls } = mockFetch(() => jsonResponse(jsonRpcToolResult(EXA_TEXT)));
    const outcome = await runWebSearch({
      queries: ["   ", ""],
      provider: "auto",
      sessionId: "s",
      fetchImpl: fetch,
    });
    expect(outcome.status).toBe("failed");
    expect(calls).toHaveLength(0);
  });
});

describe("zero-evidence attempts count as unusable (v0.8.1)", () => {
  const SESSION = "session-alpha";
  const [PRIMARY, SECONDARY] = selectAutoProviders(SESSION);
  const PRIMARY_ENDPOINT = PRIMARY === "exa" ? EXA_ENDPOINT : PARALLEL_ENDPOINT;
  // A structurally valid MCP tool result whose text no parser can map —
  // the transport succeeds, but normalization yields zero usable evidence.
  const UNUSABLE_TEXT = "total garbage, no blocks";

  it("falls back when the primary returns a valid response with zero usable evidence (A)", async () => {
    const { fetch, calls } = mockFetch((url) =>
      url === PRIMARY_ENDPOINT
        ? jsonResponse(jsonRpcToolResult(UNUSABLE_TEXT))
        : usableResponse(SECONDARY),
    );
    const outcome = await runWebSearch({
      queries: [QUERIES[0]!],
      provider: "auto",
      sessionId: SESSION,
      fetchImpl: fetch,
    });
    expect(outcome.status).toBe("ok");
    if (outcome.status !== "ok") return;
    expect(outcome.provider).toBe(SECONDARY);
    expect(outcome.evidence.length).toBeGreaterThan(0);
    expect(calls).toHaveLength(2); // primary + exactly one fallback
  });

  it("fails non-fatally when both providers return zero usable evidence (B)", async () => {
    const { fetch, calls } = mockFetch(() => jsonResponse(jsonRpcToolResult(UNUSABLE_TEXT)));
    const outcome = await runWebSearch({
      queries: [QUERIES[0]!],
      provider: "auto",
      sessionId: SESSION,
      fetchImpl: fetch,
    });
    expect(outcome.status).toBe("failed");
    if (outcome.status !== "failed") return;
    expect(outcome.reason).toContain("no usable evidence");
    expect(calls).toHaveLength(2); // both tried, no third attempt
  });

  it("does not fall back when a pinned provider returns zero usable evidence (C)", async () => {
    const { fetch, calls } = mockFetch(() =>
      sseResponse([jsonRpcToolResult(UNUSABLE_TEXT)]),
    );
    const outcome = await runWebSearch({
      queries: [QUERIES[0]!],
      provider: "exa",
      sessionId: SESSION,
      fetchImpl: fetch,
    });
    expect(outcome.status).toBe("failed");
    if (outcome.status !== "failed") return;
    expect(outcome.reason).toContain("no usable evidence");
    expect(calls).toHaveLength(1); // explicit choice honored as-is
  });

  it("returns the primary without fallback when it yields usable evidence (D)", async () => {
    const { fetch, calls } = mockFetch((url) =>
      url === PRIMARY_ENDPOINT ? usableResponse(PRIMARY) : usableResponse(SECONDARY),
    );
    const outcome = await runWebSearch({
      queries: [QUERIES[0]!],
      provider: "auto",
      sessionId: SESSION,
      fetchImpl: fetch,
    });
    expect(outcome.status).toBe("ok");
    if (outcome.status !== "ok") return;
    expect(outcome.provider).toBe(PRIMARY);
    expect(calls).toHaveLength(1); // no unnecessary fallback
  });
});

describe("McpCallError shape", () => {
  it("carries the failure kind for the report", () => {
    const error = new McpCallError("HTTP 429.", "http", 429);
    expect(error.kind).toBe("http");
    expect(error.status).toBe(429);
  });
});
