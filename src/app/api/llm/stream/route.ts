import { NoObjectGeneratedError } from "ai";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isTimeoutAbort } from "@/lib/llm/abort";
import { runLlmOperationStream } from "@/lib/llm/streaming";
import { ConfigError } from "@/lib/llm/provider";
import { readPhysicalRequests } from "@/lib/llm/trace";
import { readFailureClass } from "@/lib/llm/classify";
import { llmConfigSchema, operationPayloadSchemas } from "@/lib/schemas";

export const runtime = "nodejs";

const bodySchema = z.object({
  operation: z.enum(["analyzeIdea", "generateQuestion", "updateIntent", "compileArtifact"]),
  payload: z.unknown(),
  llmConfig: llmConfigSchema,
});

type StreamEvent =
  | { type: "reasoning"; delta: string }
  // v0.7.1 transparent recovery: plain-language notices (no schema/debug
  // details) while the server repairs or regenerates structured output.
  | { type: "status"; message: string }
  | { type: "result"; data: unknown }
  | { type: "error"; error: { code: string; message: string; retryable: boolean } };

function encodeEvent(event: StreamEvent): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`);
}

/**
 * Streaming variant of /api/llm for the four clarification operations:
 * Server-Sent Events with `reasoning` deltas as they arrive from the provider
 * and exactly one terminal `result` or `error` event. The terminal result is
 * the same normalized envelope /api/llm returns, so the browser-side
 * re-validation contract is unchanged.
 */
export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: { code: "invalid_request", message: "Request body must be JSON.", retryable: false } },
      { status: 400 },
    );
  }

  const body = bodySchema.safeParse(raw);
  if (!body.success) {
    return NextResponse.json(
      { ok: false, error: { code: "invalid_request", message: "Invalid request: a valid operation and provider configuration are required.", retryable: false } },
      { status: 400 },
    );
  }

  const payload = operationPayloadSchemas[body.data.operation].safeParse(body.data.payload);
  if (!payload.success) {
    return NextResponse.json(
      { ok: false, error: { code: "invalid_request", message: "Invalid payload for this operation.", retryable: false } },
      { status: 400 },
    );
  }

  const { operation, llmConfig } = body.data;

  // v0.8.2 observability: the client's logical run key (non-sensitive internal
  // ids) attributes every physical upstream request in the trace.
  const logicalId = request.headers.get("x-prompter-run-key") ?? `anon-${Date.now().toString(36)}`;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const push = (event: StreamEvent) => controller.enqueue(encodeEvent(event));
      try {
        const data = await runLlmOperationStream(
          operation,
          payload.data as never,
          llmConfig,
          request.signal,
          {
            onReasoning: (delta) => {
              if (delta) push({ type: "reasoning", delta });
            },
            onStatus: (message) => {
              if (message) push({ type: "status", message });
            },
            logicalId,
          },
        );
        push({ type: "result", data });
      } catch (error) {
        // Log only the operation and provider id — never keys or full config.
        const message = error instanceof Error ? error.message : "Unknown error.";
        const physical = readPhysicalRequests(error);
        const failureClass = readFailureClass(error);
        console.error(
          `[llm-stream] ${operation} via ${llmConfig.provider} failed: ${message} (physical requests: ${physical ?? "unknown"}${failureClass ? `, class: ${failureClass}` : ""})`,
        );
        if (isTimeoutAbort(error)) {
          push({
            type: "error",
            error: {
              code: "upstream_timeout",
              message: "The model provider did not respond in time. You can retry.",
              retryable: true,
            },
          });
        } else if (NoObjectGeneratedError.isInstance(error)) {
          push({
            type: "error",
            error: {
              code: "invalid_output",
              message: "The model's response could not be parsed into the required structure. You can retry.",
              retryable: true,
            },
          });
        } else if (error instanceof ConfigError) {
          push({ type: "error", error: { code: "config_error", message, retryable: false } });
        } else {
          push({ type: "error", error: { code: "provider_error", message, retryable: true } });
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}
