import { NoObjectGeneratedError } from "ai";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { operationPayloadSchemas, llmConfigSchema } from "@/lib/schemas";
import { runLlmOperation } from "@/lib/llm/operations";
import { isTimeoutAbort } from "@/lib/llm/abort";
import { ConfigError } from "@/lib/llm/provider";
import { readPhysicalRequests } from "@/lib/llm/trace";
import { readFailureClass } from "@/lib/llm/classify";

export const runtime = "nodejs";

const bodySchema = z.object({
  operation: z.enum(["analyzeIdea", "generateQuestion", "updateIntent", "compileArtifact", "testConnection"]),
  payload: z.unknown(),
  llmConfig: llmConfigSchema,
});

function errorResponse(status: number, code: string, message: string, retryable: boolean) {
  return NextResponse.json({ ok: false, error: { code, message, retryable } }, { status });
}

export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return errorResponse(400, "invalid_request", "Request body must be JSON.", false);
  }

  const body = bodySchema.safeParse(raw);
  if (!body.success) {
    return errorResponse(
      400,
      "invalid_request",
      "Invalid request: a valid operation and provider configuration are required.",
      false,
    );
  }

  const payload = operationPayloadSchemas[body.data.operation].safeParse(body.data.payload);
  if (!payload.success) {
    return errorResponse(400, "invalid_request", "Invalid payload for this operation.", false);
  }

  try {
    const data = await runLlmOperation(
      body.data.operation,
      payload.data as never,
      body.data.llmConfig,
      request.signal,
    );
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    // Log only the operation and provider id — never keys or full config.
    const message = error instanceof Error ? error.message : "Unknown error.";
    const physical = readPhysicalRequests(error);
    const failureClass = readFailureClass(error);
    console.error(
      `[llm] ${body.data.operation} via ${body.data.llmConfig.provider} failed: ${message} (physical requests: ${physical ?? "unknown"}${failureClass ? `, class: ${failureClass}` : ""})`,
    );
    if (isTimeoutAbort(error)) {
      return errorResponse(
        504,
        "upstream_timeout",
        "The model provider did not respond in time. You can retry.",
        true,
      );
    }
    if (NoObjectGeneratedError.isInstance(error)) {
      // Diagnostics: the underlying parse/validation failure plus a truncated
      // slice of the raw model output. Never contains keys or full config.
      const cause =
        error.cause instanceof Error ? error.cause.message : String(error.cause ?? "unknown");
      const raw = typeof error.text === "string" ? error.text.slice(0, 400) : "";
      console.error(
        `[llm] ${body.data.operation} invalid_output cause: ${cause}${raw ? ` | raw output: ${raw}` : ""}`,
      );
      return errorResponse(
        502,
        "invalid_output",
        "The model's response could not be parsed into the required structure. You can retry.",
        true,
      );
    }
    if (error instanceof ConfigError) {
      return errorResponse(400, "config_error", message, false);
    }
    return errorResponse(502, "provider_error", message, true);
  }
}
