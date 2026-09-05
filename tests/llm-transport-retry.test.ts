import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runLlmOperationStream } from "@/lib/llm/streaming";
import { readPhysicalRequests } from "@/lib/llm/trace";
import { DEFAULT_TIMEOUT_MS } from "@/lib/llm/client";
import { OPERATION_TIMEOUT_MS } from "@/lib/llm/operations";
import type { LlmConfig } from "@/lib/schemas";

/*
 * v0.8.2 — transport-failure retry policy (no hidden retries, no mystery
 * restarts at the transport layer).
 *
 * Prompter owns ALL retry policy: the AI SDK's own maxRetries is set to 0 and
 * Prompter applies the documented policy itself —
 *
 *   CATEGORY 1 (pre-output): an upstream request that fails before ANY
 *   reasoning/text reached Prompter may be retried exactly ONCE per
 *   operation, only for transient connect-level failures (the same shapes the
 *   AI SDK used to retry invisibly: APICallError with isRetryable=true, i.e.
 *   connection refused/reset — never HTTP status errors from a reachable
 *   server). The retry is Prompter-observable and adds no backoff silence.
 *
 *   CATEGORY 2 (post-output): once meaningful output streamed, a transport
 *   interruption NEVER triggers a silent second full generation — the error
 *   surfaces to the caller.
 *
 * The fake upstream counts physical requests; scenario A destroys the
 * connection before its first byte on the first hit only.
 */

const IDEA = "Build a tool that helps students manage study materials.";

const CONFIG: LlmConfig = {
  provider: "openai-compatible",
  model: "test-model",
  apiKey: "sk-test",
  baseURL: "", // filled after the server binds
};

const VALID_JSON =
  '{"intent":{"goal":"a study tool"},"understanding":{"workingTheory":"A student wants one place to manage study materials.","decisionFrontier":[]},"gaps":{"sufficientlyClear":true}}';

interface Hit {
  destroyed: boolean;
  status: number;
}

let server: http.Server;
let baseUrl = "";
let hits: Hit[] = [];

function chunk(delta: object, finish = false): object {
  return {
    id: "chatcmpl-test",
    model: "test-model",
    choices: [{ index: 0, delta, finish_reason: finish ? "stop" : null }],
  };
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const hit = { destroyed: false, status: 200 };
    hits.push(hit);
    req.on("error", () => {});
    res.on("error", () => {});
    req.on("data", () => {});
    req.on("end", () => {
      if (hits.length === 1) {
        // Scenario A hit 1: transport reset before the first byte.
        hit.destroyed = true;
        res.socket?.destroy();
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`data: ${JSON.stringify(chunk({ role: "assistant", reasoning_content: "Reading the idea…\n" }))}\n\n`);
      res.write(`data: ${JSON.stringify(chunk({ content: VALID_JSON }))}\n\n`);
      res.write(`data: ${JSON.stringify(chunk({}, true))}\n\n`);
      res.end("data: [DONE]\n\n");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("transport retry policy — Prompter owns every physical request", () => {
  it("a connect-level failure BEFORE any output retries exactly once, promptly, and succeeds", async () => {
    const started = Date.now();
    const result = await runLlmOperationStream(
      "analyzeIdea",
      { idea: IDEA },
      { ...CONFIG, baseURL: baseUrl },
    );
    const elapsed = Date.now() - started;
    // Exactly one automatic retry happened (2 physical requests)…
    expect(hits.length).toBe(2);
    expect(hits[0].destroyed).toBe(true);
    // …and the operation still delivered its normalized envelope.
    const envelope = result as { intent: { goal: string | null } };
    expect(envelope.intent.goal).toContain("study");
    // No silent 2s SDK backoff: the Prompter-owned retry is immediate.
    expect(elapsed).toBeLessThan(1800);
  });

  it("a transport interruption AFTER output began never triggers a second generation", async () => {
    // Fresh scenario server for an unambiguous hit count.
    await new Promise<void>((resolve) => server.close(() => resolve()));
    hits = [];
    let killStream = true;
    server = http.createServer((req, res) => {
      hits.push({ destroyed: false, status: 200 });
      req.on("error", () => {});
      res.on("error", () => {});
      req.on("data", () => {});
      req.on("end", () => {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(`data: ${JSON.stringify(chunk({ role: "assistant", reasoning_content: "Reading the idea…\n" }))}\n\n`);
        if (killStream) {
          killStream = false;
          // Output has already streamed — destroy mid-response.
          setTimeout(() => res.socket?.destroy(), 20);
          return;
        }
        res.write(`data: ${JSON.stringify(chunk({ content: VALID_JSON }))}\n\n`);
        res.write(`data: ${JSON.stringify(chunk({}, true))}\n\n`);
        res.end("data: [DONE]\n\n");
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;

    const status: string[] = [];
    await expect(
      runLlmOperationStream("analyzeIdea", { idea: IDEA }, { ...CONFIG, baseURL: baseUrl }, undefined, {
        onStatus: (message) => status.push(message),
      }),
    ).rejects.toThrow();
    // The interrupted attempt is never silently regenerated: one physical
    // request, and the failure surfaces to the caller.
    expect(hits.length).toBe(1);
  });

  it("the browser budget stays above the server's absolute operation ceiling (I)", () => {
    expect(DEFAULT_TIMEOUT_MS).toBeGreaterThan(OPERATION_TIMEOUT_MS);
  });

  it("failed operations carry the physical request count for the route error logs", async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    hits = [];
    server = http.createServer((req, res) => {
      hits.push({ destroyed: false, status: 500 });
      req.on("error", () => {});
      res.on("error", () => {});
      req.on("data", () => {});
      req.on("end", () => {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: "counted failure" } }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;

    await expect(
      runLlmOperationStream("analyzeIdea", { idea: IDEA }, { ...CONFIG, baseURL: baseUrl }),
    ).rejects.toSatisfy((error: unknown) => readPhysicalRequests(error) === 2);
  });

  it("an HTTP 5xx from a reachable server gets exactly the one Prompter-owned pre-output retry, then surfaces", async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    hits = [];
    server = http.createServer((req, res) => {
      hits.push({ destroyed: false, status: 500 });
      req.on("error", () => {});
      res.on("error", () => {});
      req.on("data", () => {});
      req.on("end", () => {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: "synthetic upstream failure" } }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;

    // The retryable failure (5xx per the provider's own classification) gets
    // the ONE Prompter-owned pre-output retry — then the LAST upstream error
    // surfaces directly (not an SDK RetryError wrapping hidden attempts).
    await expect(
      runLlmOperationStream("analyzeIdea", { idea: IDEA }, { ...CONFIG, baseURL: baseUrl }),
    ).rejects.toThrow(/synthetic upstream failure/);
    expect(hits.length).toBe(2);
  });
});
