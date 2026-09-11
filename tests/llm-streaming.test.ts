import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from "vitest";
import { NoObjectGeneratedError } from "ai";
import { isTimeoutAbort } from "@/lib/llm/abort";
import { createDeepSeekBodyFetch } from "@/lib/llm/provider";
import { collectStreamedReasoning, runLlmOperationStream } from "@/lib/llm/streaming";
import type { LlmConfig } from "@/lib/schemas";

/*
 * The streaming engine (v0.3 Transparent Thinking, v0.7.2 progress-aware
 * recovery):
 * - the mock provider streams a scripted reasoning trace before its result;
 * - openai-compatible providers stream reasoning deltas (reasoning_content)
 *   while the JSON payload is buffered server-side and validated against the
 *   wire schema — structured-output failures enter the three-attempt ladder
 *   (normal generation → targeted repair with the condensed actual failure →
 *   clean regeneration). Timeouts are progress-aware: an attempt is aborted
 *   only by the idle watchdog (no output at all) or the absolute operation
 *   ceiling, and a genuine stall is retried at most once, cleanly;
 * - openai/anthropic stay on the proven generateObject path.
 */

const IDEA = "Build a tool that helps students manage study materials.";

const VALID_JSON =
  '{"intent":{"goal":"a study tool"},"understanding":{"workingTheory":"A student wants one place to manage study materials.","decisionFrontier":[{"id":"d1","decision":"Which management failure comes first?","whyItMatters":"It changes what the tool optimizes for.","competingDirections":["Organize materials","Plan study time"]}]},"gaps":{"sufficientlyClear":true},"forkAssessment":[{"fork":"which management failure comes first","route":"candidate","decisionId":"d1","because":"User-owned fork."}]}';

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
// Timed timelines script chunk PACING so the idle-watchdog and operation-
// ceiling semantics can be tested deterministically.
// ---------------------------------------------------------------------------

interface RecordedRequest {
  stream?: boolean;
  thinking?: unknown;
  reasoning_effort?: unknown;
  messages: Array<{ role: string; content: unknown }>;
}

/** One scripted SSE chunk, delivered `delayMs` after the request arrives. */
interface TimedChunk {
  delayMs: number;
  delta: object;
  /** When true the chunk carries finish_reason "stop" and the response completes. */
  finish?: boolean;
}

let server: http.Server;
let baseUrl = "";
let requests: RecordedRequest[] = [];
/** Scripted content per request; the last entry repeats for extra requests. */
let scriptedResponses: string[] = [];
/** Timed chunk timelines per request index (pacing-sensitive watchdog tests). */
let scriptedTimelines: TimedChunk[][] = [];
/** Request indices answered with a non-retryable 401 (transport error). */
let transportFailAt = new Set<number>();
/** Request indices where the server accepts the connection but never responds. */
let hangAt = new Set<number>();

const REASONING_CHUNKS = ["Weighing the stated goal…\n", "Checking the gap dimensions…"];

// Test isolation: every test starts from a well-behaved fake upstream.
beforeEach(() => {
  transportFailAt = new Set();
  hangAt = new Set();
  scriptedTimelines = [];
});

function sseResponse(res: http.ServerResponse, chunks: object[]): void {
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const chunk_ of chunks) res.write(`data: ${JSON.stringify(chunk_)}\n\n`);
  res.write("data: [DONE]\n\n");
  res.end();
}

/**
 * Streams a scripted timeline of paced SSE chunks. Without a finishing entry
 * the response is deliberately left open (pathological endless stream); all
 * timers are dropped once the socket closes (client abort / ceiling kill).
 */
function writeTimedSse(res: http.ServerResponse, timeline: TimedChunk[]): void {
  res.writeHead(200, { "content-type": "text/event-stream" });
  res.on("error", () => {});
  const timers: NodeJS.Timeout[] = [];
  res.on("close", () => timers.forEach((t) => clearTimeout(t)));
  const send = (entry: TimedChunk) => {
    if (res.destroyed) return;
    res.write(`data: ${JSON.stringify(chunk(entry.delta, entry.finish))}\n\n`);
  };
  for (const entry of timeline) {
    timers.push(setTimeout(() => send(entry), entry.delayMs));
  }
  const last = timeline[timeline.length - 1];
  if (last?.finish) {
    timers.push(
      setTimeout(() => {
        if (res.destroyed) return;
        res.write("data: [DONE]\n\n");
        res.end();
      }, last.delayMs + 25),
    );
  }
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
      if (hangAt.has(requests.length - 1)) return; // stalled gateway: headers never arrive
      const index = requests.length - 1;
      if (transportFailAt.has(index)) {
        res.writeHead(401, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: "invalid api key" } }));
        return;
      }
      const timeline = scriptedTimelines[index];
      if (timeline) {
        writeTimedSse(res, timeline);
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

  // -----------------------------------------------------------------------
  // v0.7.2 progress-aware timeout semantics. The v0.7.1 model aborted each
  // attempt after an equal slice of the total budget (total/3 ≈ 50s in
  // production), killing reasoning models that were actively producing
  // output. These tests prove the replacement: idle watchdog + absolute
  // ceiling, with timed scripted timelines standing in for wall-clock time.
  // -----------------------------------------------------------------------

  it("keeps a stream alive past the old per-attempt slice while reasoning chunks keep arriving", async () => {
    requests = [];
    // Reasoning deltas every 300ms for ~2.7s — longer than the old total/3
    // slice of a 6s budget (2s) — then the valid JSON payload. The old model
    // would have aborted attempt 1 at 2s and started a regeneration.
    scriptedTimelines = [
      [
        { delayMs: 0, delta: { role: "assistant", reasoning_content: "Reading the idea…\n" } },
        ...Array.from({ length: 9 }, (_, i) => ({
          delayMs: (i + 1) * 300,
          delta: { reasoning_content: `Weighing direction ${i}…\n` },
        })),
        { delayMs: 3_000, delta: { content: VALID_FENCED_JSON }, finish: true },
      ],
    ];
    const deltas: string[] = [];

    const result = await runLlmOperationStream(
      "analyzeIdea",
      { idea: IDEA },
      fakeConfig(),
      undefined,
      { upstreamTimeoutMs: 6_000, idleTimeoutMs: 900, onReasoning: (delta) => deltas.push(delta) },
    );

    // One attempt only: the actively-progressing stream was never aborted.
    expect(requests).toHaveLength(1);
    expect(deltas).toHaveLength(10);
    expect((result as { intent: { goal: string } }).intent.goal).toBe("a study tool");
  }, 15_000);

  it("succeeds without regeneration when reasoning runs long before the valid JSON", async () => {
    requests = [];
    scriptedTimelines = [
      [
        { delayMs: 0, delta: { role: "assistant", reasoning_content: "Reading…\n" } },
        { delayMs: 300, delta: { reasoning_content: "Weighing…\n" } },
        { delayMs: 600, delta: { reasoning_content: "Checking…\n" } },
        { delayMs: 900, delta: { reasoning_content: "Drafting…\n" } },
        { delayMs: 1_200, delta: { content: VALID_FENCED_JSON }, finish: true },
      ],
    ];
    const statuses: string[] = [];

    const result = await runLlmOperationStream(
      "analyzeIdea",
      { idea: IDEA },
      fakeConfig(),
      undefined,
      { upstreamTimeoutMs: 6_000, idleTimeoutMs: 900, onStatus: (m) => statuses.push(m) },
    );

    // No repair, no regeneration, no retry — the completed response was used.
    expect(requests).toHaveLength(1);
    expect(statuses).toEqual([]);
    expect((result as { intent: { goal: string } }).intent.goal).toBe("a study tool");
  }, 15_000);

  it("resets the idle watchdog on both reasoning and text deltas", async () => {
    requests = [];
    // idle = 2000ms. Reasoning at 0/400ms, a text delta at 1400ms, then the
    // JSON payload at 2800ms. Without the text-delta reset the watchdog (last
    // armed by the 400ms reasoning chunk) would fire at 2400ms and kill the
    // attempt before the payload arrives; with no resets at all it would fire
    // at ~2000ms. Success with exactly one request proves both reset points.
    scriptedTimelines = [
      [
        { delayMs: 0, delta: { role: "assistant", reasoning_content: "Reading the idea…\n" } },
        { delayMs: 400, delta: { reasoning_content: "Still weighing the gaps…\n" } },
        { delayMs: 1_400, delta: { content: "partial " } },
        { delayMs: 2_800, delta: { content: VALID_FENCED_JSON }, finish: true },
      ],
    ];

    const result = await runLlmOperationStream(
      "analyzeIdea",
      { idea: IDEA },
      fakeConfig(),
      undefined,
      { upstreamTimeoutMs: 15_000, idleTimeoutMs: 2_000 },
    );

    expect(requests).toHaveLength(1);
    expect((result as { intent: { goal: string } }).intent.goal).toBe("a study tool");
  }, 20_000);

  it("aborts an idle provider (no output at all) via the watchdog with at most one clean retry", async () => {
    requests = [];
    scriptedResponses = [VALID_FENCED_JSON];
    hangAt = new Set([0, 1, 2, 3]);
    const startedAt = Date.now();
    try {
      const outcome = await runLlmOperationStream(
        "analyzeIdea",
        { idea: IDEA },
        fakeConfig(),
        undefined,
        { upstreamTimeoutMs: 10_000, idleTimeoutMs: 400 },
      ).then(() => null, (error) => error);

      const elapsed = Date.now() - startedAt;
      expect(outcome).toBeInstanceOf(Error);
      // A stalled provider surfaces as a retryable timeout — never as
      // invalid_output, and never re-entered through the JSON-repair path.
      expect(isTimeoutAbort(outcome)).toBe(true);
      expect(NoObjectGeneratedError.isInstance(outcome)).toBe(false);
      // Exactly one justified clean retry: two attempts, byte-identical
      // prompts, no repair baggage on either.
      expect(requests).toHaveLength(2);
      expect(userPrompt(requests[1])).toBe(userPrompt(requests[0]));
      expect(userPrompt(requests[1])).not.toContain("Validation failure");
      expect(elapsed).toBeLessThan(9_000);
    } finally {
      hangAt = new Set();
      server.closeAllConnections();
    }
  }, 15_000);

  it("terminates a pathological endlessly-progressing stream at the absolute ceiling", async () => {
    requests = [];
    // A reasoning chunk every 200ms forever (no finish) — the watchdog never
    // fires (200ms << idle), so only the absolute ceiling can stop it.
    scriptedTimelines = [
      Array.from({ length: 40 }, (_, i) => ({
        delayMs: i * 200,
        delta:
          i === 0
            ? { role: "assistant", reasoning_content: "Endless reasoning…\n" }
            : { reasoning_content: `Endless reasoning ${i}…\n` },
      })),
    ];
    const startedAt = Date.now();
    try {
      const outcome = await runLlmOperationStream(
        "analyzeIdea",
        { idea: IDEA },
        fakeConfig(),
        undefined,
        { upstreamTimeoutMs: 2_000, idleTimeoutMs: 1_000 },
      ).then(() => null, (error) => error);

      const elapsed = Date.now() - startedAt;
      expect(isTimeoutAbort(outcome)).toBe(true);
      expect(NoObjectGeneratedError.isInstance(outcome)).toBe(false);
      // The deadline is spent — no retry attempt was even started.
      expect(requests).toHaveLength(1);
      expect(elapsed).toBeGreaterThanOrEqual(1_900);
      expect(elapsed).toBeLessThan(6_000);
    } finally {
      server.closeAllConnections();
    }
  }, 15_000);

  it("retries a stall cleanly, then repairs the retry's own malformed JSON", async () => {
    requests = [];
    hangAt = new Set([0]);
    // Attempt 1 (request 0) stalls and consumes no scripted content; attempt
    // 2 completes with malformed output; attempt 3 is the targeted repair
    // carrying attempt 2's response.
    scriptedResponses = ["(unused — attempt 1 stalls)", "no JSON here", VALID_FENCED_JSON];
    const statuses: string[] = [];

    const result = await runLlmOperationStream(
      "analyzeIdea",
      { idea: IDEA },
      fakeConfig(),
      undefined,
      { upstreamTimeoutMs: 10_000, idleTimeoutMs: 400, onStatus: (m) => statuses.push(m) },
    );

    expect(requests).toHaveLength(3);
    // The timeout retry was CLEAN (byte-identical prompt, no repair baggage)…
    expect(userPrompt(requests[1])).toBe(userPrompt(requests[0]));
    expect(userPrompt(requests[1])).not.toContain("Validation failure");
    // …while the malformed COMPLETED response still entered targeted repair.
    expect(userPrompt(requests[2])).toContain("Validation failure");
    expect(userPrompt(requests[2])).toContain("Previous response (truncated): no JSON here");
    expect((result as { intent: { goal: string } }).intent.goal).toBe("a study tool");
    expect(statuses).toEqual([
      "The response attempt stalled — trying again automatically…",
      "Response structure incomplete — repairing automatically…",
    ]);
  }, 15_000);

  it("keeps caller abort immediate — no recovery attempts after disconnect", async () => {
    requests = [];
    scriptedTimelines = [
      Array.from({ length: 40 }, (_, i) => ({
        delayMs: i * 200,
        delta:
          i === 0
            ? { role: "assistant", reasoning_content: "Streaming…\n" }
            : { reasoning_content: `Still streaming ${i}…\n` },
      })),
    ];
    const controller = new AbortController();
    const startedAt = Date.now();
    try {
      const operation = runLlmOperationStream(
        "analyzeIdea",
        { idea: IDEA },
        fakeConfig(),
        controller.signal,
        { upstreamTimeoutMs: 60_000, idleTimeoutMs: 5_000 },
      ).then(() => null, (error) => error);
      setTimeout(() => controller.abort(), 250);
      const outcome = await operation;

      const elapsed = Date.now() - startedAt;
      expect(outcome).toBeInstanceOf(Error);
      // A caller abort is not a timeout and not a structured failure.
      expect(isTimeoutAbort(outcome)).toBe(false);
      expect(NoObjectGeneratedError.isInstance(outcome)).toBe(false);
      // Immediate: no retry was started after the disconnect.
      expect(requests).toHaveLength(1);
      expect(elapsed).toBeLessThan(3_000);
    } finally {
      server.closeAllConnections();
    }
  }, 15_000);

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
