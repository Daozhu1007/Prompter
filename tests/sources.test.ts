import { describe, expect, it } from "vitest";
import { fetchSource, htmlToText, resolveAnalyzeSources } from "@/lib/sources/fetcher";
import { extractUrls, isHttpUrl } from "@/lib/sources/urls";
import {
  buildSourceRefs,
  initialSourceRefs,
  selectAnalyzeImageIds,
  sourceNotesForCompile,
  type AnalyzeSourceRef,
} from "@/lib/sources/refs";
import { buildMessagesWithImages } from "@/lib/llm/operations";
import { resolveVisionCapability } from "@/lib/config";
import { runLlmOperationStream } from "@/lib/llm/streaming";
import type { SourceRef } from "@/lib/schemas";

/*
 * v0.5 rich input — sources layer:
 * - URL auto-detection and the server-side fetcher (fake upstream; never a
 *   real network call), including the GitHub→README mapping;
 * - SourceRef assembly with the never-invent rule for failed sources (F3/F5);
 * - vision gating (F4) and the image-parts message layout (F2);
 * - the mock provider's scripted fetch + scripted vision notes end-to-end.
 */

// ---------------------------------------------------------------------------
// URL detection
// ---------------------------------------------------------------------------

describe("extractUrls", () => {
  it("finds http/https URLs in idea text", () => {
    expect(extractUrls("See https://github.com/a/b and http://example.com/docs")).toEqual([
      "https://github.com/a/b",
      "http://example.com/docs",
    ]);
  });

  it("strips trailing sentence punctuation and dedupes", () => {
    expect(extractUrls("Read https://x.io/repo. Also https://x.io/repo,")).toEqual([
      "https://x.io/repo",
    ]);
  });

  it("ignores non-http schemes and plain text", () => {
    expect(extractUrls("ftp://files.example.com and javascript:alert(1) — nothing here")).toEqual(
      [],
    );
    expect(extractUrls("no links at all")).toEqual([]);
  });
});

describe("isHttpUrl", () => {
  it("accepts absolute http/https only", () => {
    expect(isHttpUrl("https://ok.example.com")).toBe(true);
    expect(isHttpUrl("http://ok.example.com/a?b=c")).toBe(true);
    expect(isHttpUrl("ftp://bad")).toBe(false);
    expect(isHttpUrl("example.com/no-scheme")).toBe(false);
    expect(isHttpUrl("not a url")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Server-side fetcher against a fake upstream (no network)
// ---------------------------------------------------------------------------

interface Route {
  match: (url: string) => boolean;
  respond: (url: string) => Response | Promise<Response>;
}

function fakeFetch(routes: Route[]): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    const route = routes.find((r) => r.match(url));
    if (!route) return new Response("no route", { status: 404 });
    return route.respond(url);
  }) as typeof fetch;
}

const html = (body: string) =>
  new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });

const defaults = { timeoutMs: 1_000, maxBytes: 500_000, maxChars: 6_000 };

describe("fetchSource — HTML → text", () => {
  it("strips script/style/tags/comments and decodes entities", async () => {
    const doFetch = fakeFetch([
      {
        match: () => true,
        respond: () =>
          html(
            `<html><head><style>.x{color:red}</style></head><body><!-- nav -->` +
              `<h1>Study&nbsp;Tool</h1><script>alert("no")</script>` +
              `<p>Organizes &amp; tracks files &lt;fast&gt;</p></body></html>`,
          ),
      },
    ]);
    const result = await fetchSource("https://example.com/page", { ...defaults, fetchImpl: doFetch });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.text).toContain("Study Tool");
      expect(result.text).toContain("Organizes & tracks files <fast>");
      expect(result.text).not.toContain("alert");
      expect(result.text).not.toContain("color:red");
      expect(result.text).not.toContain("nav");
      expect(result.finalUrl).toBe("https://example.com/page");
    }
  });

  it("rejects non-http(s) schemes and invalid URLs", async () => {
    const ftp = await fetchSource("ftp://example.com/file", { ...defaults, fetchImpl: fakeFetch([]) });
    expect(ftp).toMatchObject({ ok: false });
    const junk = await fetchSource("not-a-url", { ...defaults, fetchImpl: fakeFetch([]) });
    expect(junk).toMatchObject({ ok: false });
  });

  it("reports HTTP failures as a readable reason", async () => {
    const doFetch = fakeFetch([
      { match: () => true, respond: () => new Response("gone", { status: 404 }) },
    ]);
    const result = await fetchSource("https://example.com/gone", { ...defaults, fetchImpl: doFetch });
    expect(result).toMatchObject({ ok: false, reason: "The link returned HTTP 404." });
  });

  it("rejects bodies beyond the byte cap without buffering them whole", async () => {
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("x".repeat(2_000)));
      },
      cancel() {
        cancelled = true;
      },
    });
    const doFetch = fakeFetch([
      {
        match: () => true,
        respond: () => new Response(stream, { headers: { "content-type": "text/plain" } }),
      },
    ]);
    const result = await fetchSource("https://example.com/big", {
      timeoutMs: 1_000,
      maxBytes: 1_000,
      maxChars: 6_000,
      fetchImpl: doFetch,
    });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.reason).toContain("1 KB");
    expect(cancelled).toBe(true);
  });

  it("maps a timed-out upstream to a readable reason", async () => {
    const doFetch = ((_input: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "TimeoutError";
          reject(error);
        });
      })) as typeof fetch;
    const result = await fetchSource("https://slow.example.com", {
      timeoutMs: 30,
      maxBytes: 500_000,
      maxChars: 6_000,
      fetchImpl: doFetch,
    });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.reason).toContain("too long");
  });

  it("rejects unsupported content types", async () => {
    const doFetch = fakeFetch([
      {
        match: () => true,
        respond: () => new Response("PNG", { headers: { "content-type": "image/png" } }),
      },
    ]);
    const result = await fetchSource("https://example.com/img.png", { ...defaults, fetchImpl: doFetch });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.reason).toContain("Unsupported content type");
  });

  it("truncates long text to the char budget with a marker", async () => {
    const doFetch = fakeFetch([
      {
        match: () => true,
        respond: () => new Response("a".repeat(9_000), { headers: { "content-type": "text/plain" } }),
      },
    ]);
    const result = await fetchSource("https://example.com/long", {
      timeoutMs: 1_000,
      maxBytes: 500_000,
      maxChars: 6_000,
      fetchImpl: doFetch,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.text.startsWith("a".repeat(6_000))).toBe(true);
      expect(result.text.endsWith("…[truncated]")).toBe(true);
    }
  });
});

describe("fetchSource — GitHub repo URL → README", () => {
  it("falls back HEAD → API default branch and records the raw README URL", async () => {
    const requested: string[] = [];
    const doFetch = fakeFetch([
      {
        match: (url) => url.startsWith("https://api.github.com/repos/owner/repo"),
        respond: () => new Response(JSON.stringify({ default_branch: "develop" })),
      },
      {
        match: (url) => url.includes("raw.githubusercontent.com"),
        respond: (url) => {
          requested.push(url);
          if (url.endsWith("/HEAD/README.md")) return new Response("nope", { status: 404 });
          return new Response("# Repo README\nReal content here.", {
            headers: { "content-type": "text/plain" },
          });
        },
      },
    ]);
    const result = await fetchSource("https://github.com/owner/repo", { ...defaults, fetchImpl: doFetch });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.text).toContain("Real content here.");
      expect(result.finalUrl).toBe("https://raw.githubusercontent.com/owner/repo/develop/README.md");
    }
    expect(requested[0]).toBe("https://raw.githubusercontent.com/owner/repo/HEAD/README.md");
  });

  it("uses HEAD first when it works", async () => {
    const doFetch = fakeFetch([
      {
        match: (url) => url.includes("raw.githubusercontent.com"),
        respond: (url) =>
          url.endsWith("/HEAD/README.md")
            ? new Response("# Via HEAD", { headers: { "content-type": "text/plain" } })
            : new Response("wrong", { status: 500 }),
      },
    ]);
    const result = await fetchSource("https://github.com/owner/repo", { ...defaults, fetchImpl: doFetch });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.text).toContain("# Via HEAD");
  });

  it("fails with a readable reason when no README can be located", async () => {
    const doFetch = fakeFetch([
      {
        match: (url) => url.startsWith("https://api.github.com/"),
        respond: () => new Response("nope", { status: 500 }),
      },
      {
        match: (url) => url.includes("raw.githubusercontent.com"),
        respond: () => new Response("nope", { status: 404 }),
      },
    ]);
    const result = await fetchSource("https://github.com/owner/repo", { ...defaults, fetchImpl: doFetch });
    expect(result).toMatchObject({ ok: false });
  });
});

describe("htmlToText", () => {
  it("collapses block tags to newlines and whitespace runs", () => {
    const text = htmlToText("<p>One</p>\n<p>Two</p><div>Three</div>");
    // Paragraph breaks survive; tags do not.
    const lines = text.split("\n").filter(Boolean);
    expect(lines).toEqual(["One", "Two", "Three"]);
    expect(text).not.toContain("<");
  });
});

// ---------------------------------------------------------------------------
// resolveAnalyzeSources — idempotent server-side fill
// ---------------------------------------------------------------------------

describe("resolveAnalyzeSources", () => {
  it("fills text for ok fetches and failure reasons for dead ones", async () => {
    const payload = {
      idea: "Build it",
      sources: [
        { id: "u1", kind: "url", label: "https://good.example.com" },
        { id: "u2", kind: "url", label: "https://dead.example.com" },
        { id: "i1", kind: "image", label: "shot.png" },
      ] as AnalyzeSourceRef[],
    };
    const resolved = await resolveAnalyzeSources(payload, async (url) =>
      url.includes("dead")
        ? { ok: false as const, reason: "Mock fetch: the scripted upstream is unreachable." }
        : { ok: true as const, text: "good text", finalUrl: url },
    );
    expect(resolved.sources?.[0]).toMatchObject({ id: "u1", text: "good text" });
    expect(resolved.sources?.[1]).toMatchObject({ id: "u2", failure: "Mock fetch: the scripted upstream is unreachable." });
    expect(resolved.sources?.[2]).not.toHaveProperty("text");
  });

  it("is idempotent — already-filled sources are not fetched again", async () => {
    let calls = 0;
    const payload = {
      idea: "Build it",
      sources: [{ id: "u1", kind: "url", label: "https://x.example.com", text: "already here" }],
    };
    const resolved = await resolveAnalyzeSources(payload, async () => {
      calls += 1;
      return { ok: true as const, text: "again", finalUrl: "x" };
    });
    expect(calls).toBe(0);
    expect(resolved.sources?.[0]?.text).toBe("already here");
  });
});

// ---------------------------------------------------------------------------
// SourceRef assembly (F3/F5) — failed notes are never invented
// ---------------------------------------------------------------------------

const urlSource: AnalyzeSourceRef = { id: "u1", kind: "url", label: "https://x.example.com" };
const imageSource: AnalyzeSourceRef = { id: "i1", kind: "image", label: "shot.png" };

function sourceById(refs: SourceRef[], id: string): SourceRef {
  const ref = refs.find((r) => r.id === id);
  if (!ref) throw new Error(`missing ref ${id}`);
  return ref;
}

describe("buildSourceRefs", () => {
  it("returns [] for absent sources (envelope shape unchanged for old callers)", () => {
    expect(buildSourceRefs(undefined, undefined, undefined)).toEqual([]);
  });

  it("uses the model note for fetched sources, falling back to an honest excerpt", () => {
    const refs = buildSourceRefs(
      [{ ...urlSource, text: "fetched text" }],
      undefined,
      [{ id: "u1", note: "The model summary." }],
    );
    expect(sourceById(refs, "u1")).toMatchObject({ status: "ok", note: "The model summary." });

    const fallback = buildSourceRefs(
      [{ ...urlSource, text: "x".repeat(200) }],
      undefined,
      [{ id: "u1", note: "   " }],
    );
    expect(sourceById(fallback, "u1").note).toBe(`${"x".repeat(160)}…`);
  });

  it("NEVER invents content for failed sources — the model note is ignored", () => {
    const refs = buildSourceRefs(
      [{ ...urlSource, failure: "The link returned HTTP 404." }],
      undefined,
      [{ id: "u1", note: "I definitely read this source, here is its content…" }],
    );
    const ref = sourceById(refs, "u1");
    expect(ref.status).toBe("failed");
    expect(ref.note).toBeUndefined();
    expect(ref.reason).toBe("The link returned HTTP 404.");
  });

  it("marks image sources failed when no image data accompanied the request", () => {
    const refs = buildSourceRefs([imageSource, { ...urlSource, text: "t" }], undefined, [
      { id: "u1", note: "n" },
    ]);
    const ref = sourceById(refs, "i1");
    expect(ref.status).toBe("failed");
    expect(ref.reason).toContain("No image data");
  });

  it("marks image sources ok with the model note when bytes were present", () => {
    const refs = buildSourceRefs([imageSource], ["data:image/jpeg;base64,AAA"], [
      { id: "i1", note: "Mock observed 1 image(s)." },
    ]);
    expect(sourceById(refs, "i1")).toMatchObject({
      status: "ok",
      note: "Mock observed 1 image(s).",
    });
  });
});

// ---------------------------------------------------------------------------
// Vision gating (F4) + image-parts message layout (F2)
// ---------------------------------------------------------------------------

describe("resolveVisionCapability", () => {
  it("openai/anthropic/mock are capable by default; openai-compatible defaults OFF", () => {
    expect(resolveVisionCapability({ provider: "openai", model: "m", apiKey: "k" })).toBe(true);
    expect(resolveVisionCapability({ provider: "anthropic", model: "m", apiKey: "k" })).toBe(true);
    expect(resolveVisionCapability({ provider: "mock", model: "mock", apiKey: "" })).toBe(true);
    expect(
      resolveVisionCapability({ provider: "openai-compatible", model: "m", apiKey: "k", baseURL: "https://x/v1" }),
    ).toBe(false);
    expect(
      resolveVisionCapability({
        provider: "openai-compatible",
        model: "m",
        apiKey: "k",
        baseURL: "https://x/v1",
        supportsImages: true,
      }),
    ).toBe(true);
    expect(resolveVisionCapability(null)).toBe(false);
  });
});

describe("selectAnalyzeImageIds + initialSourceRefs", () => {
  const refs: SourceRef[] = [
    { id: "i1", kind: "image", label: "a.png", status: "ok" },
    { id: "i2", kind: "image", label: "b.png", status: "failed", reason: "x" },
    { id: "u1", kind: "url", label: "https://x", status: "ok" },
  ];

  it("selects only ok image ids when vision-capable", () => {
    expect(selectAnalyzeImageIds(refs, true)).toEqual(["i1"]);
  });

  it("selects NOTHING when the provider is not vision-capable (text-only)", () => {
    expect(selectAnalyzeImageIds(refs, false)).toEqual([]);
    expect(selectAnalyzeImageIds(undefined, true)).toEqual([]);
  });

  it("starts image attachments as failed refs on vision-incapable providers", () => {
    const attachments = [
      { id: "i1", kind: "image" as const, label: "a.png" },
      { id: "u1", kind: "url" as const, label: "https://x" },
    ];
    const capable = initialSourceRefs(attachments, true);
    expect(capable[0]).toMatchObject({ status: "ok" });
    const incapable = initialSourceRefs(attachments, false);
    expect(incapable[0]).toMatchObject({ status: "failed", reason: "The configured model does not support images." });
    expect(incapable[1]).toMatchObject({ status: "ok" });
  });
});

describe("buildMessagesWithImages", () => {
  it("returns undefined for text-only runs (plain string prompt path)", () => {
    expect(buildMessagesWithImages("prompt", undefined)).toBeUndefined();
    expect(buildMessagesWithImages("prompt", [])).toBeUndefined();
    expect(buildMessagesWithImages("prompt", null)).toBeUndefined();
  });

  it("appends image parts after the full text prompt", () => {
    const messages = buildMessagesWithImages("full prompt text", [
      "data:image/jpeg;base64,AAA",
      "data:image/jpeg;base64,BBB",
    ]);
    expect(messages).toHaveLength(1);
    const content = messages?.[0].content ?? [];
    expect(content[0]).toEqual({ type: "text", text: "full prompt text" });
    expect(content[1]).toEqual({ type: "image", image: "data:image/jpeg;base64,AAA" });
    expect(content[2]).toEqual({ type: "image", image: "data:image/jpeg;base64,BBB" });
  });
});

// ---------------------------------------------------------------------------
// Mock provider end-to-end: scripted fetcher + scripted vision notes
// ---------------------------------------------------------------------------

const MOCK_CONFIG = { provider: "mock" as const, model: "mock", apiKey: "" };

describe("mock provider with sources (v0.5)", () => {
  it("resolves url sources via the scripted fetcher and emits source notes", async () => {
    const result = (await runLlmOperationStream(
      "analyzeIdea",
      {
        idea: "Build a study tool",
        sources: [
          { id: "u1", kind: "url", label: "https://github.com/owner/repo" },
          { id: "u2", kind: "url", label: "https://dead.example.com/link" },
        ],
      },
      MOCK_CONFIG,
    )) as { sources?: SourceRef[] };

    expect(result.sources).toHaveLength(2);
    const okRef = result.sources?.find((s) => s.id === "u1");
    const deadRef = result.sources?.find((s) => s.id === "u2");
    expect(okRef).toMatchObject({ status: "ok", kind: "url" });
    expect(okRef?.note).toContain("Mock");
    expect(deadRef).toMatchObject({
      status: "failed",
      reason: "Mock fetch: the scripted upstream is unreachable.",
    });
    // Never-invent: the failed source carries the failure reason, no note.
    expect(deadRef?.note).toBeUndefined();
  });

  it("produces the scripted vision note for attached images", async () => {
    const result = (await runLlmOperationStream(
      "analyzeIdea",
      {
        idea: "Build a study tool",
        images: ["data:image/jpeg;base64,AAA", "data:image/jpeg;base64,BBB"],
        sources: [
          { id: "i1", kind: "image", label: "shot-1.png" },
          { id: "i2", kind: "image", label: "shot-2.png" },
        ],
      },
      MOCK_CONFIG,
    )) as { sources?: SourceRef[] };

    const refs = result.sources ?? [];
    expect(refs.filter((s) => s.kind === "image")).toHaveLength(2);
    expect(refs.every((s) => s.status === "ok")).toBe(true);
    expect(refs.map((s) => s.note).join(" ")).toContain("Mock observed 2 image(s)");
  });
});

describe("sourceNotesForCompile", () => {
  it("projects notes only and skips failed refs without notes", () => {
    const refs: SourceRef[] = [
      { id: "u1", kind: "url", label: "https://x", status: "ok", note: "summary" },
      { id: "i1", kind: "image", label: "a.png", status: "ok" },
      { id: "u2", kind: "url", label: "https://dead", status: "failed", reason: "404" },
    ];
    expect(sourceNotesForCompile(refs)).toEqual([
      { id: "u1", label: "https://x", note: "summary" },
    ]);
  });
});
