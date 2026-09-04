import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from "vitest";
import { NoObjectGeneratedError } from "ai";
import { createDeepSeekBodyFetch } from "@/lib/llm/provider";
import { collectStreamedReasoning, runLlmOperationStream } from "@/lib/llm/streaming";
import type { LlmConfig } from "@/lib/schemas";

/*
 * The streaming engine (v0.3 Transparent Thinking):
 * - the mock provider streams a scripted reasoning trace before its result;
 * - openai-compatible providers stream reasoning deltas (reasoning_content)
 *   while the JSON payload is buffered server-side and validated against the
 *   wire schema — a rephrased failure triggers one repair retry;
 * - openai/anthropic stay on the proven generateObject path.
 */

const IDEA = "Build a tool that helps students manage study materials.";

const VALID_FENCED_JSON =
  'Here you go:\n```json\n{"intent":{"goal":"a study tool"},"understanding":{"workingTheory":"A student wants one place to manage study materials.","decisionFrontier":[{"id":"d1","decision":"Which management failure comes first?","whyItMatters":"It changes what the tool optimizes for.","competingDirections":["Organize materials","Plan study time"]}]},"gaps":{"sufficientlyClear":true}}\n```';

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
// ---------------------------------------------------------------------------

interface RecordedRequest {
  stream?: boolean;
  thinking?: unknown;
  reasoning_effort?: unknown;
  messages: Array<{ role: string; content: unknown }>;
}

let server: http.Server;
let baseUrl = "";
let requests: RecordedRequest[];
/** Scripted content deltas; reasoning deltas are always sent. */
let contentChunks: string[];
/** When true, the server answers the repair request (marker in prompt) with valid JSON. */
let repairWithValidJson: boolean;

function sseResponse(res: http.ServerResponse, chunks: object[]): void {
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const chunk of chunks) res.write(`data: ${JSON.stringify(chunk)}\n\n`);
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
      const isRepair = JSON.stringify(parsed.messages ?? []).includes("could not be parsed");
      const valid = isRepair ? [VALID_FENCED_JSON] : contentChunks;
      if (isRepair && !repairWithValidJson) {
        sseResponse(res, [
          chunk({ role: "assistant", reasoning_content: "Still confused." }),
          chunk({ content: "Sorry, I cannot help with that." }),
          chunk({}, true),
        ]);
        return;
      }
      sseResponse(res, [
        chunk({ role: "assistant", reasoning_content: "Weighing the stated goal…\n" }),
        chunk({ reasoning_content: "Checking the gap dimensions…" }),
        ...valid.map((text) => chunk({ content: text })),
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

describe("streaming over a DeepSeek-style upstream (openai-compatible)", () => {
  it("streams reasoning deltas and validates the buffered JSON against the wire schema", async () => {
    requests = [];
    contentChunks = [VALID_FENCED_JSON.slice(0, 40), VALID_FENCED_JSON.slice(40)];
    const deltas: string[] = [];

    const result = await runLlmOperationStream(
      "analyzeIdea",
      { idea: IDEA },
      fakeConfig(),
      undefined,
      { onReasoning: (delta) => deltas.push(delta) },
    );

    expect(deltas).toEqual(["Weighing the stated goal…\n", "Checking the gap dimensions…"]);
    expect((result as { intent: { goal: string } }).intent.goal).toBe("a study tool");
    expect(requests).toHaveLength(1);
    expect(requests[0].stream).toBe(true);
    const userMessage = requests[0].messages.find((m) => m.role === "user");
    expect(String(userMessage?.content)).toContain("required JSON schema");
  });

  it("injects DeepSeek thinking/reasoning_effort into the request body when configured", async () => {
    requests = [];
    contentChunks = [VALID_FENCED_JSON];

    await runLlmOperationStream(
      "analyzeIdea",
      { idea: IDEA },
      fakeConfig({ thinkingMode: "on", reasoningEffort: "high" }),
    );

    expect(requests[0].thinking).toEqual({ type: "enabled" });
    expect(requests[0].reasoning_effort).toBe("high");
  });

  it("repairs with one retry when the streamed payload is unparseable", async () => {
    requests = [];
    contentChunks = ["Sorry, I cannot help with that."];
    repairWithValidJson = true;
    const deltas: string[] = [];

    const result = await runLlmOperationStream(
      "analyzeIdea",
      { idea: IDEA },
      fakeConfig(),
      undefined,
      { onReasoning: (delta) => deltas.push(delta) },
    );

    expect(requests).toHaveLength(2);
    const repairPrompt = String(requests[1].messages.find((m) => m.role === "user")?.content);
    expect(repairPrompt).toContain("could not be parsed");
    expect(repairPrompt).toContain("required JSON schema");
    // The repair response is the valid fenced JSON → parsed and normalized.
    expect((result as { intent: { goal: string } }).intent.goal).toBe("a study tool");
    // Both attempts stream their reasoning.
    expect(deltas.length).toBeGreaterThanOrEqual(3);
  });

  it("fails with NoObjectGeneratedError when both attempts are unparseable", async () => {
    requests = [];
    contentChunks = ["Sorry, I cannot help with that."];
    repairWithValidJson = false;

    await expect(
      runLlmOperationStream("analyzeIdea", { idea: IDEA }, fakeConfig()),
    ).rejects.toThrow(NoObjectGeneratedError);
    expect(requests).toHaveLength(2);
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
    contentChunks = [VALID_FENCED_JSON];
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
    contentChunks = [VALID_FENCED_JSON];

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
