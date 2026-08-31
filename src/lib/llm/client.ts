import type { LlmConfig, OperationKind, OperationPayload, OperationResultMap } from "../types";

/**
 * Browser-side client for the app's own /api/llm route. The BYOK config is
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

const DEFAULT_TIMEOUT_MS = 180_000;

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
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new LlmError(
      timedOut
        ? "The request timed out. Check the provider configuration or try again."
        : "Could not reach the Prompter server.",
      timedOut ? "timeout" : "network",
      true,
    );
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON response (proxy error page etc.) — fall through to generic error.
  }
  const envelope = body as
    | { ok?: boolean; data?: unknown; error?: { code?: string; message?: string; retryable?: boolean } }
    | null;

  if (!response.ok || !envelope?.ok) {
    throw new LlmError(
      envelope?.error?.message ?? `Request failed (HTTP ${response.status}).`,
      envelope?.error?.code ?? "http_error",
      envelope?.error?.retryable ?? true,
    );
  }

  return envelope.data as OperationResultMap[K];
}
