import { afterEach, describe, expect, it } from "vitest";
import { callLlmStream, DEFAULT_TIMEOUT_MS, LlmError } from "@/lib/llm/client";
import { OPERATION_TIMEOUT_MS } from "@/lib/llm/operations";
import type { LlmConfig } from "@/lib/schemas";

/*
 * Browser-side contract of the SSE stream client (v0.7.1): reasoning deltas,
 * plain-language status notices (transparent recovery) and exactly one
 * terminal result or error event.
 */

const CONFIG: LlmConfig = { provider: "mock", model: "mock", apiKey: "" };

function sseResponse(events: object[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const event of events) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      }
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("callLlmStream", () => {
  it("sends the logical run key as the x-prompter-run-key header (v0.8.2 observability)", async () => {
    let capturedInit: RequestInit | undefined;
    globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
      capturedInit = init;
      return sseResponse([{ type: "result", data: { ok: true } }]);
    }) as typeof fetch;

    await callLlmStream("analyzeIdea", { idea: "x" }, CONFIG, {
      runKey: "session-1:3:analyzing:5",
    });

    const headers = new Headers(capturedInit?.headers);
    expect(headers.get("x-prompter-run-key")).toBe("session-1:3:analyzing:5");
    expect(headers.get("content-type")).toBe("application/json");
  });

  it("omits the run key header when no run key is provided", async () => {
    let capturedInit: RequestInit | undefined;
    globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
      capturedInit = init;
      return sseResponse([{ type: "result", data: { ok: true } }]);
    }) as typeof fetch;

    await callLlmStream("analyzeIdea", { idea: "x" }, CONFIG);

    expect(new Headers(capturedInit?.headers).get("x-prompter-run-key")).toBeNull();
  });

  it("forwards reasoning and status events and resolves with the terminal result", async () => {
    const reasoning: string[] = [];
    const statuses: string[] = [];
    globalThis.fetch = (async () =>
      sseResponse([
        { type: "reasoning", delta: "Weighing the goal…" },
        { type: "status", message: "Response structure incomplete — repairing automatically…" },
        { type: "result", data: { intent: { goal: "done" } } },
      ])) as typeof fetch;

    const result = await callLlmStream("analyzeIdea", { idea: "x" }, CONFIG, {
      onReasoning: (delta) => reasoning.push(delta),
      onStatus: (message) => statuses.push(message),
    });

    expect(result).toEqual({ intent: { goal: "done" } });
    expect(reasoning).toEqual(["Weighing the goal…"]);
    expect(statuses).toEqual(["Response structure incomplete — repairing automatically…"]);
  });

  it("rejects with LlmError carrying code and retryable from the error event", async () => {
    globalThis.fetch = (async () =>
      sseResponse([
        {
          type: "error",
          error: { code: "invalid_output", message: "could not parse", retryable: true },
        },
      ])) as typeof fetch;

    const outcome = await callLlmStream("analyzeIdea", { idea: "x" }, CONFIG).then(
      () => null,
      (error) => error,
    );
    expect(outcome).toBeInstanceOf(LlmError);
    expect((outcome as LlmError).code).toBe("invalid_output");
    expect((outcome as LlmError).retryable).toBe(true);
  });

  it("rejects with a network error when the stream ends without a terminal event", async () => {
    globalThis.fetch = (async () => sseResponse([{ type: "reasoning", delta: "partial…" }])) as typeof fetch;

    await expect(callLlmStream("analyzeIdea", { idea: "x" }, CONFIG)).rejects.toMatchObject({
      name: "LlmError",
      code: "network",
    });
  });
});

// ---------------------------------------------------------------------------
// v0.7.2 timeout budget hierarchy: the browser budget must exceed the
// server's absolute operation ceiling so the server — not the browser —
// always owns the terminal decision (a structured, retryable
// upstream_timeout error) before the fetch timer gives up.
// ---------------------------------------------------------------------------

describe("timeout budget hierarchy", () => {
  it("browser budget exceeds the server's absolute operation ceiling", () => {
    expect(DEFAULT_TIMEOUT_MS).toBeGreaterThan(OPERATION_TIMEOUT_MS);
  });
});
