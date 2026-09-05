import type { LlmConfig, OperationKind, OperationPayload, OperationResultMap } from "../types";

/**
 * Browser-side clients for the app's own /api/llm routes. The BYOK config is
 * sent in the request body only — never in a URL — and stays in the browser's
 * local storage between requests.
 */
export class LlmError extends Error {
  code: string;
  retryable: boolean;

  constructor(message: string, code: string, retryable: boolean) {
    super(message);
    this.name = "LlmError";
    this.code = code;
    this.retryable = retryable;
  }
}

/**
 * Browser-side budget. Must exceed the server's absolute operation ceiling
 * (OPERATION_TIMEOUT_MS = 300s) so the server — not the browser — owns the
 * terminal decision and surfaces a structured, retryable upstream_timeout
 * before the browser gives up with a vague timeout.
 */
export const DEFAULT_TIMEOUT_MS = 360_000;

type JsonEnvelope =
  | { ok?: boolean; data?: unknown; error?: { code?: string; message?: string; retryable?: boolean } }
  | null;

function envelopeError(envelope: JsonEnvelope, status: number): LlmError {
  return new LlmError(
    envelope?.error?.message ?? `Request failed (HTTP ${status}).`,
    envelope?.error?.code ?? "http_error",
    envelope?.error?.retryable ?? true,
  );
}

export async function callLlm<K extends OperationKind>(
  operation: K,
  payload: OperationPayload[K],
  config: LlmConfig,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<OperationResultMap[K]> {
  let response: Response;
  try {
    response = await fetch("/api/llm", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ operation, payload, llmConfig: config }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw networkError(error);
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON response (proxy error page etc.) — fall through to generic error.
  }
  const envelope = body as JsonEnvelope;

  if (!response.ok || !envelope?.ok) {
    throw envelopeError(envelope, response.status);
  }

  return envelope.data as OperationResultMap[K];
}

export interface LlmStreamHandlers {
  /** Receives reasoning/thinking deltas as they arrive from the provider. */
  onReasoning?: (delta: string) => void;
  /**
   * Receives plain-language recovery notices (transparent structured-output
   * repair/regeneration on the server) so the UI can show what is happening
   * without exposing schema/debug details.
   */
  onStatus?: (message: string) => void;
  /** Aborts the request when the caller leaves the phase (session switch/reset). */
  signal?: AbortSignal;
  /**
   * v0.8.2 observability: the logical run key (session:epoch:phase:attempt —
   * non-sensitive internal ids only) sent as the `x-prompter-run-key` header
   * so the server trace can attribute each physical upstream request.
   */
  runKey?: string;
}

/**
 * Streaming variant of callLlm against /api/llm/stream. Reasoning deltas are
 * forwarded to `handlers.onReasoning` while they stream; the terminal result
 * event resolves with the same normalized envelope the non-streaming route
 * returns, so callers stay agnostic of the transport.
 */
export async function callLlmStream<K extends OperationKind>(
  operation: K,
  payload: OperationPayload[K],
  config: LlmConfig,
  handlers?: LlmStreamHandlers,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<OperationResultMap[K]> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = handlers?.signal ? AbortSignal.any([timeout, handlers.signal]) : timeout;

  let response: Response;
  try {
    response = await fetch("/api/llm/stream", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(handlers?.runKey ? { "x-prompter-run-key": handlers.runKey } : {}),
      },
      body: JSON.stringify({ operation, payload, llmConfig: config }),
      signal,
    });
  } catch (error) {
    throw networkError(error);
  }

  if (!response.ok) {
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      // Fall through to generic error.
    }
    throw envelopeError(body as JsonEnvelope, response.status);
  }
  if (!response.body) {
    throw new LlmError("The server returned an empty stream.", "network", true);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const handleEvent = (rawEvent: string): OperationResultMap[K] | null => {
    for (const line of rawEvent.split("\n")) {
      if (!line.startsWith("data: ")) continue;
      let event: {
        type?: string;
        delta?: string;
        message?: string;
        data?: unknown;
        error?: { code?: string; message?: string; retryable?: boolean };
      };
      try {
        event = JSON.parse(line.slice(6));
      } catch {
        continue;
      }
      if (event.type === "reasoning" && typeof event.delta === "string") {
        handlers?.onReasoning?.(event.delta);
      } else if (event.type === "status" && typeof event.message === "string") {
        handlers?.onStatus?.(event.message);
      } else if (event.type === "result") {
        return event.data as OperationResultMap[K];
      } else if (event.type === "error") {
        throw new LlmError(
          event.error?.message ?? "The request failed.",
          event.error?.code ?? "http_error",
          event.error?.retryable ?? true,
        );
      }
    }
    return null;
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary: number;
      while ((boundary = buffer.indexOf("\n\n")) !== -1) {
        const rawEvent = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const result = handleEvent(rawEvent);
        if (result !== null) return result;
      }
    }
    // Stream ended without a terminal event (flush a trailing event, if any).
    if (buffer.trim().length > 0) {
      const result = handleEvent(buffer);
      if (result !== null) return result;
    }
    throw new LlmError("The stream ended before a result was delivered.", "network", true);
  } catch (error) {
    if (error instanceof LlmError) throw error;
    throw networkError(error);
  }
}

function networkError(error: unknown): LlmError {
  const timedOut = error instanceof Error && error.name === "TimeoutError";
  const aborted = error instanceof Error && error.name === "AbortError";
  if (timedOut) {
    return new LlmError(
      "The request timed out. Check the provider configuration or try again.",
      "timeout",
      true,
    );
  }
  if (aborted) {
    return new LlmError("The request was cancelled.", "aborted", false);
  }
  return new LlmError("Could not reach the Prompter server.", "network", true);
}
