import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { APICallError, NoObjectGeneratedError } from "ai";
import { classifyStructuredFailure, readFailureClass, stampFailureClass } from "@/lib/llm/classify";
import { StructuredOutputFailure } from "@/lib/llm/recovery";
import { runLlmOperation, STRUCTURED_OUTPUT_TOKEN_BUDGET } from "@/lib/llm/operations";
import { runLlmOperationStream } from "@/lib/llm/streaming";
import type { LlmConfig } from "@/lib/schemas";

/*
 * AUQ-3.2 — Prompter-owned output budget + structured-failure classification.
 *
 * Budget: every structured operation sets maxOutputTokens explicitly so no
 * provider adapter can invent one (@ai-sdk/anthropic silently clamps unknown
 * model ids to 4096 — the AUQ-3.1 case-B killer). The contract tests below
 * capture the ACTUAL outgoing request bodies and assert the budget rides on
 * both structured paths (generateObject + stream).
 *
 * Classification: transport failure / empty output / truncation / schema
 * violation become distinguishable from metadata the SDK already provides —
 * so a live-eval failure can be attributed without a telemetry framework.
 */

const VALID_ANALYSIS_JSON =
  '{"intent":{"goal":"a study tool"},"understanding":{"workingTheory":"A student wants one place to manage study materials.","decisionFrontier":[]},"gaps":{"sufficientlyClear":true}}';

describe("structured failure classification (metadata the SDK already provides)", () => {
  it("classifies transport-level failures (API errors, fetch, timeouts)", () => {
    expect(
      classifyStructuredFailure(
        new APICallError({
          message: "Internal Server Error",
          url: "https://api.example.com/v1/messages",
          requestBodyValues: { model: "test-unknown-model" },
          statusCode: 500,
          isRetryable: true,
        }),
      ),
    ).toBe("transport_failure");
    expect(classifyStructuredFailure(new TypeError("fetch failed"))).toBe("transport_failure");
    expect(classifyStructuredFailure(new DOMException("timed out", "TimeoutError"))).toBe(
      "transport_failure",
    );
    expect(classifyStructuredFailure(undefined)).toBe("transport_failure");
  });

  it("classifies an empty model response even when the ladder recorded an extract failure", () => {
    const error = new NoObjectGeneratedError({
      message: "No object generated.",
      text: "",
      cause: new StructuredOutputFailure("extract", "no complete JSON object was found"),
      response: { id: "", modelId: "", timestamp: new Date() },
      usage: { inputTokens: undefined, outputTokens: undefined, totalTokens: undefined },
      finishReason: "unknown",
    });
    expect(classifyStructuredFailure(error)).toBe("empty_model_output");
    const whitespace = new NoObjectGeneratedError({
      message: "No object generated.",
      text: "   \n",
      response: { id: "", modelId: "", timestamp: new Date() },
      usage: { inputTokens: undefined, outputTokens: undefined, totalTokens: undefined },
      finishReason: "stop",
    });
    expect(classifyStructuredFailure(whitespace)).toBe("empty_model_output");
  });

  it("classifies truncation via the length finish reason or a non-empty unparseable output", () => {
    const lengthCut = new NoObjectGeneratedError({
      message: "No object generated.",
      text: '{"intent":{"goal":"cut off',
      response: { id: "", modelId: "", timestamp: new Date() },
      usage: { inputTokens: 100, outputTokens: 8192, totalTokens: 8292 },
      finishReason: "length",
    });
    expect(classifyStructuredFailure(lengthCut)).toBe("truncated_or_budget_exhausted");

    const unparseable = new NoObjectGeneratedError({
      message: "No object generated.",
      text: '{"intent":{"goal":"truncated json…',
      cause: new StructuredOutputFailure("extract", "no complete JSON object was found"),
      response: { id: "", modelId: "", timestamp: new Date() },
      usage: { inputTokens: 100, outputTokens: 8192, totalTokens: 8292 },
      finishReason: "unknown",
    });
    expect(classifyStructuredFailure(unparseable)).toBe("truncated_or_budget_exhausted");
  });

  it("classifies a complete response that violated the schema", () => {
    const error = new NoObjectGeneratedError({
      message: "No object generated.",
      text: '{"intent":{}}',
      cause: new StructuredOutputFailure("schema", "intent.goal: required"),
      response: { id: "", modelId: "", timestamp: new Date() },
      usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
      finishReason: "stop",
    });
    expect(classifyStructuredFailure(error)).toBe("schema_validation_failure");
  });

  it("stamps and reads the class on thrown errors", () => {
    const error = new NoObjectGeneratedError({
      message: "No object generated.",
      text: "",
      response: { id: "", modelId: "", timestamp: new Date() },
      usage: { inputTokens: undefined, outputTokens: undefined, totalTokens: undefined },
      finishReason: "unknown",
    });
    stampFailureClass(error);
    expect(readFailureClass(error)).toBe("empty_model_output");
    const plain = new TypeError("fetch failed");
    stampFailureClass(plain);
    expect(readFailureClass(plain)).toBe("transport_failure");
  });
});

// ---------------------------------------------------------------------------
// Budget contract: the outgoing request bodies must carry Prompter's budget.
// ---------------------------------------------------------------------------

const CONFIG_BASE = { apiKey: "sk-test", model: "test-unknown-model" } as const;

describe("output budget rides on every structured request (AUQ-3.2)", () => {
  let server: http.Server;
  let baseUrl = "";
  const bodies: unknown[] = [];

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        bodies.push(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        if (req.url?.endsWith("/chat/completions")) {
          // OpenAI-compatible streaming response.
          res.writeHead(200, { "content-type": "text/event-stream" });
          const chunk = (delta: object, finish = false) =>
            `data: ${JSON.stringify({
              id: "chatcmpl-test",
              model: "test-unknown-model",
              choices: [{ index: 0, delta, finish_reason: finish ? "stop" : null }],
            })}\n\n`;
          res.write(chunk({ role: "assistant" }));
          res.write(chunk({ content: VALID_ANALYSIS_JSON }));
          res.write(chunk({}, true));
          res.end("data: [DONE]\n\n");
          return;
        }
        // Anthropic messages response: when the SDK requests structured
        // output via tool mode, answer with a tool_use block carrying the
        // JSON; otherwise answer with a plain text block.
        const body = bodies[bodies.length - 1] as {
          tools?: Array<{ name: string }>;
        };
        const tool = body.tools?.[0];
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify(
            tool
              ? {
                  id: "msg_test",
                  type: "message",
                  role: "assistant",
                  content: [
                    {
                      type: "tool_use",
                      id: "toolu_test",
                      name: tool.name,
                      input: JSON.parse(VALID_ANALYSIS_JSON),
                    },
                  ],
                  model: "test-unknown-model",
                  stop_reason: "tool_use",
                  stop_sequence: null,
                  usage: { input_tokens: 10, output_tokens: 10 },
                }
              : {
                  id: "msg_test",
                  type: "message",
                  role: "assistant",
                  content: [{ type: "text", text: VALID_ANALYSIS_JSON }],
                  model: "test-unknown-model",
                  stop_reason: "end_turn",
                  stop_sequence: null,
                  usage: { input_tokens: 10, output_tokens: 10 },
                },
          ),
        );
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it("generateObject path: anthropic request body carries max_tokens = budget", async () => {
    const config: LlmConfig = {
      ...CONFIG_BASE,
      provider: "anthropic",
      baseURL: baseUrl,
    };
    await runLlmOperation("analyzeIdea", { idea: "Build a study tool." }, config);
    expect(bodies.length).toBeGreaterThan(0);
    const body = bodies[bodies.length - 1] as { max_tokens?: number };
    expect(body.max_tokens).toBe(STRUCTURED_OUTPUT_TOKEN_BUDGET);
    expect(STRUCTURED_OUTPUT_TOKEN_BUDGET).toBeGreaterThan(4096);
  });

  it("stream path: openai-compatible request body carries max_tokens = budget", async () => {
    bodies.length = 0;
    const config: LlmConfig = {
      ...CONFIG_BASE,
      provider: "openai-compatible",
      baseURL: `${baseUrl}/v1`,
    };
    await runLlmOperationStream("analyzeIdea", { idea: "Build a study tool." }, config);
    expect(bodies.length).toBeGreaterThan(0);
    const body = bodies[bodies.length - 1] as { max_tokens?: number };
    expect(body.max_tokens).toBe(STRUCTURED_OUTPUT_TOKEN_BUDGET);
  });
});
