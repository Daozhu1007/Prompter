import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from "vitest";
import { NoObjectGeneratedError } from "ai";
import { isTimeoutAbort } from "@/lib/llm/abort";
import { createDeepSeekBodyFetch } from "@/lib/llm/provider";
import { collectStreamedReasoning, runLlmOperationStream } from "@/lib/llm/streaming";
import type { LlmConfig } from "@/lib/schemas";

/*
 * The streaming engine (v0.3 Transparent Thinking, v0.7.1 transparent recovery):
 * - the mock provider streams a scripted reasoning trace before its result;
 * - openai-compatible providers stream reasoning deltas (reasoning_content)
 *   while the JSON payload is buffered server-side and validated against the
 *   wire schema — structured-output failures enter the three-attempt ladder
 *   (normal generation → targeted repair with the condensed actual failure →
 *   clean regeneration), each attempt with its own timeout slice;
 * - openai/anthropic stay on the proven generateObject path.
 */

const IDEA = "Build a tool that helps students manage study materials.";

const VALID_JSON =
  '{"intent":{"goal":"a study tool"},"understanding":{"workingTheory":"A student wants one place to manage study materials.","decisionFrontier":[{"id":"d1","decision":"Which management failure comes first?","whyItMatters":"It changes what the tool optimizes for.","competingDirections":["Organize materials","Plan study time"]}]},"gaps":{"sufficientlyClear":true}}';

const VALID_FENCED_JSON = `Here you go:\n\`\`\`json\n${VALID_JSON}\n\`\`\``;

/** Valid JSON that violates the wire schema: intent.goal is a number, not a string. */
const SCHEMA_INVALID_JSON =
  '{"intent":{"goal":123},"understanding":{"workingTheory":"A student wants one place to manage study materials.","decisionFrontier":[]},"gaps":{"sufficientlyClear":true}}';

describe("mock provider streams reasoning then the envelope", () => {
  it("emits reasoning deltas before resolving with the normalized result", async () => {
    const deltas: string[] = [];
    const result = await runLlmOperationStream(
      "analyzeIdea",
      { idea: IDEA },
      { provider: "mock", model: "mock", apiKey: "" },
      undefined,
      { onReasoning: (delta) => deltas.push(delta), mockReasoningDelayMs: 0 },
    );

    expect(deltas.length).toBeGreaterThanOrEqual(2);
    expect(deltas.every((d) => d.trim().length > 0)).toBe(true);
    const envelope = result as { intent: { goal: string | null } };
    expect(envelope.intent.goal).toContain("students");
  });

  it("collectStreamedReasoning returns the reasoning text and result together", async () => {
    const { reasoning, result } = await collectStreamedReasoning(
      "testConnection",
      {},
      { provider: "mock", model: "mock", apiKey: "" },
      undefined,
    );
    expect(typeof reasoning).toBe("string");
    expect((result as { message: string }).message).toContain("Mock");
  });
});

describe("createDeepSeekBodyFetch — extra_body injection", () => {
  type CapturedBody = Record<string, unknown>;

  function stubFetch(captured: unknown[]): typeof fetch {
    const original = globalThis.fetch;
    globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
      captured.push(init?.body);
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    return original;
  }

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  let originalFetch: typeof fetch;
  let captured: unknown[];

  beforeEach(() => {
    captured = [];
    originalFetch = stubFetch(captured);
  });

  it("injects thinking.enabled and reasoning_effort when configured", async () => {
    const wrapped = createDeepSeekBodyFetch("on", "max");
    await wrapped("https://api.deepseek.com/v1/chat/completions", {
      method: "POST",
      body: JSON.stringify({ model: "deepseek-v4", messages: [] }),
    });
    expect(JSON.parse(String(captured[0]))).toMatchObject({
      model: "deepseek-v4",
      thinking: { type: "enabled" },
      reasoning_effort: "max",
    });
  });

  it("injects thinking.disabled for mode off", async () => {
    const wrapped = createDeepSeekBodyFetch("off", null);
    await wrapped("https://api.deepseek.com/v1/chat/completions", {
      method: "POST",
      body: JSON.stringify({ model: "m", messages: [] }),
    });
    const body = JSON.parse(String(captured[0]));
    expect(body.thinking).toEqual({ type: "disabled" });
    expect(body.reasoning_effort).toBeUndefined();
  });

  it("passes the original fetch through when nothing is configured", () => {
    expect(createDeepSeekBodyFetch(null, null)).toBe(fetch);
  });

  it("does not mangle non-JSON bodies", async () => {
    const wrapped = createDeepSeekBodyFetch("on", "low");
    const originalBody = "raw text body";
    await wrapped("https://api.deepseek.com/v1/chat/completions", {
      method: "POST",
      body: originalBody,
    });
    expect(captured[0]).toBe(originalBody);
  });
});

// ---------------------------------------------------------------------------
// Integration: the openai-compatible streaming path against a fake DeepSeek
// endpoint that replies with SSE chat.completion chunks, including
// reasoning_content deltas and the JSON payload split across content deltas.
// Responses are scripted PER REQUEST so the recovery ladder can be driven
// deterministically (attempt 1 = normal, 2 = repair, 3 = clean regeneration).
// ---------------------------------------------------------------------------

interface RecordedRequest {
  stream?: boolean;
  thinking?: unknown;
  reasoning_effort?: unknown;
  messages: Array<{ role: string; content: unknown }>;
}

let server: http.Server;
let baseUrl = "";
let requests: RecordedRequest[] = [];
/** Scripted content per request; the last entry repeats for extra requests. */
let scriptedResponses: string[] = [];
/** Request indices answered with a non-retryable 401 (transport error). */
let transportFailAt = new Set<number>();
/** When true, the server accepts the connection but never responds (stalled). */
let hangUpstream = false;

const REASONING_CHUNKS = ["Weighing the stated goal…\n", "Checking the gap dimensions…"];

// Test isolation: every test starts from a well-behaved fake upstream.
beforeEach(() => {
  transportFailAt = new Set();
  hangUpstream = false;
});

function sseResponse(res: http.ServerResponse, chunks: object[]): void {
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const chunk_ of chunks) res.write(`data: ${JSON.stringify(chunk_)}\n\n`);
  res.write("data: [DONE]\n\n");
  res.end();
}

function chunk(delta: object, finish = false): object {
  return {
    id: "chatcmpl-test",
    model: "test-model",
    choices: [{ index: 0, delta, finish_reason: finish ? "stop" : null }],
  };
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const parsed = JSON.parse(body || "{}") as RecordedRequest;
      requests.push(parsed);
      // The OpenAI provider talks the Responses API (POST /responses). The
      // dispatch test only asserts that this non-streaming path was taken —
      // a synthetic error response is enough.
      if ((req.url ?? "").endsWith("/responses")) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: "synthetic responses-api failure" } }));
        return;
      }
      if (hangUpstream) return; // stalled gateway: headers never arrive
      const index = requests.length - 1;
      if (transportFailAt.has(index)) {
        res.writeHead(401, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: "invalid api key" } }));
        return;
      }
      const response = scriptedResponses[Math.min(index, scriptedResponses.length - 1)];
      sseResponse(res, [
        chunk({ role: "assistant", reasoning_content: REASONING_CHUNKS[0] }),
        chunk({ reasoning_content: REASONING_CHUNKS[1] }),
        chunk({ content: response }),
        chunk({}, true),
      ]);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function fakeConfig(extra: Partial<LlmConfig> = {}): LlmConfig {
  return { provider: "openai-compatible", model: "test-model", apiKey: "k", baseURL: baseUrl, ...extra };
}

function userPrompt(request: RecordedRequest): string {
  return String(request.messages.find((m) => m.role === "user")?.content);
}

describe("streaming over a DeepSeek-style upstream (openai-compatible)", () => {
  it("streams reasoning deltas and validates the buffered JSON against the wire schema", async () => {
    requests = [];
    scriptedResponses = [VALID_FENCED_JSON];
    const deltas: string[] = [];

    const result = await runLlmOperationStream(
      "analyzeIdea",
      { idea: IDEA },
      fakeConfig(),
      undefined,
      { onReasoning: (delta) => deltas.push(delta) },
    );

    expect(deltas).toEqual(REASONING_CHUNKS);
    expect((result as { intent: { goal: string } }).intent.goal).toBe("a study tool");
    expect(requests).toHaveLength(1);
    expect(requests[0].stream).toBe(true);
    expect(userPrompt(requests[0])).toContain("required JSON schema");
  });

  it("injects DeepSeek thinking/reasoning_effort into the request body when configured", async () => {
    requests = [];
    scriptedResponses = [VALID_FENCED_JSON];

    await runLlmOperationStream(
      "analyzeIdea",
      { idea: IDEA },
      fakeConfig({ thinkingMode: "on", reasoningEffort: "high" }),
    );

    expect(requests[0].thinking).toEqual({ type: "enabled" });
    expect(requests[0].reasoning_effort).toBe("high");
  });

  it("repairs malformed JSON with a targeted prompt carrying the actual failure", async () => {
    requests = [];
    scriptedResponses = ["Sorry, I cannot help with that.", VALID_FENCED_JSON];
    const statuses: string[] = [];
    const deltas: string[] = [];

    const result = await runLlmOperationStream("analyzeIdea", { idea: IDEA }, fakeConfig(), undefined, {
      onReasoning: (delta) => deltas.push(delta),
      onStatus: (message) => statuses.push(message),
    });

    expect(requests).toHaveLength(2);
    const repairPrompt = userPrompt(requests[1]);
    expect(repairPrompt).toContain("did not match the required JSON structure");
    expect(repairPrompt).toContain("Validation failure: no complete JSON object was found");
    expect(repairPrompt).toContain("Previous response (truncated): Sorry, I cannot help with that.");
    expect(repairPrompt).toContain("required JSON schema");
    // The repair response is the valid fenced JSON → parsed and normalized.
    expect((result as { intent: { goal: string } }).intent.goal).toBe("a study tool");
    // Both attempts stream their reasoning; one plain-language status went out.
    expect(deltas.length).toBeGreaterThanOrEqual(3);
    expect(statuses).toEqual(["Response structure incomplete — repairing automatically…"]);
    // The user-facing status stream never leaks raw failure/debug details.
    expect(statuses.every((m) => !m.includes("Validation failure") && !m.includes("schema"))).toBe(true);
  });

  it("repairs schema-invalid JSON with the condensed Zod issues", async () => {
    requests = [];
    scriptedResponses = [SCHEMA_INVALID_JSON, VALID_FENCED_JSON];
    const statuses: string[] = [];

    const result = await runLlmOperationStream("analyzeIdea", { idea: IDEA }, fakeConfig(), undefined, {
      onStatus: (message) => statuses.push(message),
    });

    expect(requests).toHaveLength(2);
    const repairPrompt = userPrompt(requests[1]);
    expect(repairPrompt).toContain("Validation failure:");
    // The condensed Zod issue names the exact offending field and expectation.
    expect(repairPrompt).toContain("intent.goal");
    expect(repairPrompt).not.toContain("Previous response (truncated): [object Object]");
    expect((result as { intent: { goal: string } }).intent.goal).toBe("a study tool");
    expect(statuses).toEqual(["Response structure incomplete — repairing automatically…"]);
  });

  it("falls back to a clean regeneration from the original prompt after a failed repair", async () => {
    requests = [];
    scriptedResponses = ["no JSON at all", "still no JSON here {", VALID_FENCED_JSON];
    const statuses: string[] = [];

    const result = await runLlmOperationStream("analyzeIdea", { idea: IDEA }, fakeConfig(), undefined, {
      onStatus: (message) => statuses.push(message),
    });

    expect(requests).toHaveLength(3);
    expect(userPrompt(requests[1])).toContain("Validation failure");
    // The third attempt is a clean regeneration: byte-identical to the
    // original prompt, with no bad-output baggage attached.
    expect(userPrompt(requests[2])).toBe(userPrompt(requests[0]));
    expect((result as { intent: { goal: string } }).intent.goal).toBe("a study tool");
    expect(statuses).toEqual([
      "Response structure incomplete — repairing automatically…",
      "Still incomplete — regenerating the response automatically…",
    ]);
  });

  it("surfaces NoObjectGeneratedError (invalid_output) only after all three attempts fail", async () => {
    requests = [];
    scriptedResponses = ["nope 1", "nope 2", "nope 3"];

    await expect(
      runLlmOperationStream("analyzeIdea", { idea: IDEA }, fakeConfig()),
    ).rejects.toThrow(NoObjectGeneratedError);
    expect(requests).toHaveLength(3);
  });

  it("surfaces transport errors immediately without repair attempts", async () => {
    requests = [];
    scriptedResponses = [VALID_FENCED_JSON];
    transportFailAt = new Set([0]);

    const outcome = await runLlmOperationStream("analyzeIdea", { idea: IDEA }, fakeConfig()).then(
      () => null,
      (error) => error,
    );

    expect(outcome).toBeInstanceOf(Error);
    // A 401 is a provider/config problem, not a structured-output failure —
    // it must not enter the recovery ladder.
    expect(NoObjectGeneratedError.isInstance(outcome)).toBe(false);
    expect(requests).toHaveLength(1);
  });

  it("gives each recovery attempt its own budget slice instead of one shared depleted timer", async () => {
    requests = [];
    scriptedResponses = [VALID_FENCED_JSON];
    hangUpstream = true;
    const startedAt = Date.now();
    try {
      const outcome = await runLlmOperationStream("analyzeIdea", { idea: IDEA }, fakeConfig(), undefined, {
        upstreamTimeoutMs: 3000,
      }).then(() => null, (error) => error);

      const elapsed = Date.now() - startedAt;
      expect(outcome).toBeInstanceOf(Error);
      // The stalled provider surfaces as a timeout, not as invalid_output.
      expect(isTimeoutAbort(outcome)).toBe(true);
      // Three attempts, each aborted by its own ~1s slice (total/3) — with a
      // shared timer the repairs would have inherited a spent budget.
      expect(requests).toHaveLength(3);
      expect(elapsed).toBeLessThan(10_000);
    } finally {
      hangUpstream = false;
      server.closeAllConnections();
    }
  });

  it("keeps openai on the non-streaming generateObject path (Responses API, no SSE)", async () => {
    requests = [];
    const openaiConfig: LlmConfig = {
      provider: "openai",
      model: "test-model",
      apiKey: "k",
      baseURL: baseUrl,
    };
    // The fake server rejects the Responses API call; the assertion is about
    // the dispatch: a plain (non-stream) request that never touches the SSE
    // chat/completions branch, and no reasoning deltas involved.
    await expect(
      runLlmOperationStream("analyzeIdea", { idea: IDEA }, openaiConfig),
    ).rejects.toThrow();
    expect(requests.length).toBeGreaterThanOrEqual(1);
    expect(requests.every((r) => r.stream !== true)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// v0.5 — image parts over the wire (F2/F4): analyze payloads with images ride
// as user-message parts; text-only payloads stay plain string prompts. The
// reasoning stream keeps flowing with image parts present.
// ---------------------------------------------------------------------------

describe("analyze payload with image parts (v0.5)", () => {
  it("sends image parts after the text prompt and keeps streaming reasoning", async () => {
    requests = [];
    scriptedResponses = [VALID_FENCED_JSON];
    const deltas: string[] = [];

    await runLlmOperationStream(
      "analyzeIdea",
      {
        idea: IDEA,
        images: ["data:image/jpeg;base64,AAA", "data:image/jpeg;base64,BBB"],
        sources: [
          { id: "i1", kind: "image", label: "shot-1.png" },
          { id: "i2", kind: "image", label: "shot-2.png" },
        ],
      },
      fakeConfig(),
      undefined,
      { onReasoning: (delta) => deltas.push(delta) },
    );

    expect(requests).toHaveLength(1);
    const userMessage = requests[0].messages.find((m) => m.role === "user");
    const content = userMessage?.content;
    expect(Array.isArray(content)).toBe(true);
    const parts = content as Array<{ type?: string; text?: string; image_url?: { url?: string } }>;
    expect(parts[0].type).toBe("text");
    expect(String(parts[0].text)).toContain("required JSON schema");
    // The openai-compatible adapter serializes SDK image parts into the
    // OpenAI wire format ({ type: "image_url", image_url: { url } }).
    const imageParts = parts.filter(
      (p) =>
        p.type === "image" ||
        (p.type === "image_url" && typeof p.image_url?.url === "string"),
    );
    expect(imageParts).toHaveLength(2);
    expect(JSON.stringify(imageParts)).toContain("data:image/jpeg;base64,AAA");
    // The reasoning stream still renders while image parts are present.
    expect(deltas.length).toBeGreaterThanOrEqual(2);
  });

  it("keeps a text-only payload as a plain string prompt (no image parts)", async () => {
    requests = [];
    scriptedResponses = [VALID_FENCED_JSON];

    await runLlmOperationStream(
      "analyzeIdea",
      { idea: IDEA }, // no images — vision off / no attachments
      fakeConfig(),
    );

    expect(requests).toHaveLength(1);
    const userMessage = requests[0].messages.find((m) => m.role === "user");
    expect(typeof userMessage?.content).toBe("string");
    expect(JSON.stringify(requests[0])).not.toContain("image_url");
  });
});
