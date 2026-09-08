import { NoObjectGeneratedError } from "ai";
import { StructuredOutputFailure } from "./recovery";

/**
 * AUQ-3.2 minimal failure classification for structured LLM operations.
 *
 * Before this, four very different failures — a provider transport error, an
 * empty model response, an output truncated by an output-token budget, and a
 * semantic/schema violation — could all surface as the same retryable
 * "invalid_output" (or an unclassified provider_error), so a live eval could
 * not tell "the model was wrong" from "the answer was cut off in transit".
 *
 * This is deliberately observability-only: it names the failure class for
 * logs and eval evidence. It never changes what is retried, repaired or
 * surfaced — the recovery ladders keep their own semantics
 * (recovery.ts). Built solely on metadata the SDK already attaches to
 * NoObjectGeneratedError (text, finishReason, cause chain) and on existing
 * error shapes — no telemetry framework.
 */
export type StructuredFailureClass =
  | "transport_failure"
  | "empty_model_output"
  | "truncated_or_budget_exhausted"
  | "schema_validation_failure";

/**
 * The StructuredOutputFailure stage recorded by the recovery ladder, if the
 * error carries one (it rides the NoObjectGeneratedError cause chain).
 */
function causeStage(error: NoObjectGeneratedError): string | null {
  let current: unknown = error.cause;
  for (let depth = 0; depth < 5 && current !== undefined && current !== null; depth += 1) {
    if (current instanceof StructuredOutputFailure) return current.stage;
    if (typeof current !== "object") return null;
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}

/**
 * Classifies a structured-operation failure from SDK-attached metadata:
 *
 * - anything that is not a NoObjectGeneratedError (APICallError, fetch
 *   TypeError, TimeoutError/DOMException timeouts, caller aborts) — the
 *   provider never delivered a response at all — is a transport failure;
 * - an empty or whitespace-only response text is an empty model output
 *   (the provider answered with nothing, not with broken JSON);
 * - a "length" finish reason, or a ladder record of output that could not be
 *   located/parsed as JSON, means the response arrived but was cut short —
 *   truncated or budget-exhausted;
 * - a complete response that failed the wire schema is a schema validation
 *   failure (the model's semantics, not the transport).
 */
export function classifyStructuredFailure(error: unknown): StructuredFailureClass {
  if (!NoObjectGeneratedError.isInstance(error)) return "transport_failure";
  const text = typeof error.text === "string" ? error.text : "";
  if (text.trim().length === 0) return "empty_model_output";
  if (error.finishReason === "length") return "truncated_or_budget_exhausted";
  const stage = causeStage(error);
  if (stage === "extract" || stage === "json") return "truncated_or_budget_exhausted";
  return "schema_validation_failure";
}

const FAILURE_CLASS_PROPERTY = "failureClass";

/** Stamps the classification onto a thrown error for the routes' error logs. */
export function stampFailureClass(error: unknown): void {
  if (error instanceof Error) {
    (error as Error & { [FAILURE_CLASS_PROPERTY]?: StructuredFailureClass })[FAILURE_CLASS_PROPERTY] =
      classifyStructuredFailure(error);
  }
}

/** Reads a stamped classification (undefined when absent). */
export function readFailureClass(error: unknown): StructuredFailureClass | undefined {
  return (error as { failureClass?: StructuredFailureClass } | undefined)?.failureClass;
}
