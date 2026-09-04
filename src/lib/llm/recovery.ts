import { z } from "zod";

/**
 * Shared transparent-recovery primitives for structured LLM output (v0.7.2).
 *
 * Both the streaming path (streamWithRepair) and the non-streaming
 * generateObject path (generateWithRepair) run the same three-attempt ladder:
 *
 *   1. normal generation from the original prompt
 *   2. targeted repair — the condensed ACTUAL failure (JSON/Zod issues), plus
 *      a truncated slice of the previous response, re-asked against the schema
 *   3. clean regeneration from the original prompt/schema, so a hopeless
 *      repair conversation does not keep circling bad output
 *
 * v0.7.2 progress-aware timeouts: only structured-output failures (no JSON
 * found, invalid JSON, schema violations) drive the repair ladder. A
 * streaming attempt is aborted solely by the idle watchdog (no provider
 * output at all) or the absolute operation ceiling — never because a fixed
 * wall-clock slice expired — and a genuine stall or deadline is retried at
 * most once, cleanly, never through the JSON-repair path. The non-streaming
 * path has no observable progress, so its attempts carry a generous bounded
 * cap instead of pretending deltas can be watched. Transport, provider and
 * config errors surface immediately. The schemas themselves are untouched —
 * recovery never relaxes validation.
 */

/** Total attempts per structured operation: normal + targeted repair + clean regeneration. */
export const STRUCTURED_ATTEMPT_COUNT = 3;

/**
 * Streaming (openai-compatible) stall watchdog: an attempt counts as stalled
 * only after this long with NO provider output at all. Every reasoning or
 * text delta resets it, so a model that is actively producing output — even
 * for minutes — is never killed.
 */
export const STREAM_IDLE_TIMEOUT_MS = 90_000;

/**
 * Non-streaming attempts (generateObject) have no live deltas to observe, so
 * instead of pretending progress can be detected, each attempt carries this
 * generous wall-clock cap — still bounded by the shared operation ceiling.
 */
export const NON_STREAMING_ATTEMPT_TIMEOUT_MS = 180_000;

/** User-comprehensible recovery statuses for the reasoning/status stream. */
export const REPAIR_STATUS_MESSAGE = "Response structure incomplete — repairing automatically…";
export const REGEN_STATUS_MESSAGE = "Still incomplete — regenerating the response automatically…";
export const TIMEOUT_RETRY_STATUS_MESSAGE =
  "The response attempt stalled — trying again automatically…";

/** How a structured attempt failed; drives the condensed repair detail. */
export type StructuredFailureStage =
  | "extract" // no complete JSON object could be located (e.g. truncated output)
  | "json" // a JSON object was located but JSON.parse rejected it
  | "schema" // valid JSON that violated the wire schema
  | "timeout"; // the attempt stalled (idle watchdog) or hit the operation ceiling

/**
 * The reason the last structured attempt failed. An Error subclass so it can
 * ride the `cause` chain of NoObjectGeneratedError; `detail` carries the
 * condensed failure for the repair prompt — never shown to the user.
 */
export class StructuredOutputFailure extends Error {
  stage: StructuredFailureStage;
  detail: string;

  constructor(stage: StructuredFailureStage, detail: string) {
    super(`structured output failure (${stage}): ${detail}`);
    this.name = "StructuredOutputFailure";
    this.stage = stage;
    this.detail = detail;
  }
}

const MAX_DETAIL_LENGTH = 300;
const MAX_ISSUES = 5;

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`;
}

/**
 * Condenses an issues array (ZodError-shaped: { path, message }) into a short
 * "path: message" list. Field omissions, type errors and enum/array
 * cardinality violations all arrive as issues with a path, so the model sees
 * exactly which fields to fix — not a generic parse complaint.
 */
function condenseIssues(issues: unknown[]): string | null {
  const lines: string[] = [];
  for (const issue of issues) {
    if (typeof issue !== "object" || issue === null) continue;
    const { path, message } = issue as { path?: unknown; message?: unknown };
    if (typeof message !== "string") continue;
    const location = Array.isArray(path) && path.length > 0 ? path.map(String).join(".") : "";
    lines.push(location ? `${location}: ${message}` : message);
  }
  if (lines.length === 0) return null;
  const condensed = lines.slice(0, MAX_ISSUES).join("; ");
  return lines.length > MAX_ISSUES ? `${condensed}; (+${lines.length - MAX_ISSUES} more)` : condensed;
}

/** Condensed Zod failure detail for the repair prompt; non-Zod errors get a plain fallback. */
export function describeZodFailure(error: unknown): string {
  if (error instanceof z.ZodError) {
    const condensed = condenseIssues(error.issues);
    if (condensed) return truncate(condensed, MAX_DETAIL_LENGTH);
  }
  return "the response did not match the required JSON schema";
}

/**
 * Walks an error cause chain (AI SDK NoObjectGeneratedError.cause, which may
 * wrap the ZodError or a JSON parse error depending on where validation
 * failed) and condenses the first recognizable failure into repair-prompt
 * detail. Returns null when nothing structured can be extracted.
 */
export function describeErrorCause(error: unknown): string | null {
  let current: unknown = error;
  for (let depth = 0; depth < 5; depth += 1) {
    if (typeof current !== "object" || current === null) return null;
    const candidate = current as { issues?: unknown; message?: unknown; name?: unknown; cause?: unknown };
    if (Array.isArray(candidate.issues)) {
      const condensed = condenseIssues(candidate.issues);
      if (condensed) return truncate(condensed, MAX_DETAIL_LENGTH);
    }
    if (candidate.name === "SyntaxError" || candidate.name === "JSONParseError") {
      return typeof candidate.message === "string"
        ? truncate(candidate.message, MAX_DETAIL_LENGTH)
        : null;
    }
    current = candidate.cause;
  }
  return null;
}

/** Structured failure for an attempt whose output text could not be located/parsed. */
export function failureFromStage(stage: "extract" | "json", detail?: string): StructuredOutputFailure {
  if (stage === "extract") {
    return new StructuredOutputFailure(
      stage,
      "no complete JSON object was found in the response (the output may have been truncated or was not JSON)",
    );
  }
  return new StructuredOutputFailure(
    stage,
    `the response was not valid JSON: ${truncate(detail ?? "unparseable", MAX_DETAIL_LENGTH)}`,
  );
}

export const TIMEOUT_FAILURE_DETAIL =
  "the response attempt did not complete within its time budget (no output was produced in time)";

/**
 * Structured failure for a generateObject NoObjectGeneratedError: condenses
 * the underlying cause chain (Zod issues or JSON parse error) when possible,
 * so the repair prompt names the real problem instead of a generic complaint.
 */
export function failureFromCause(error: unknown): StructuredOutputFailure {
  const detail = describeErrorCause(error);
  return new StructuredOutputFailure(
    "schema",
    detail ?? "the response did not match the required JSON structure",
  );
}

/** Builds the targeted-repair user prompt from the original prompt and the actual failure. */
export function buildRepairPrompt(
  basePrompt: string,
  previousText: string | undefined,
  failure: StructuredOutputFailure,
): string {
  return [
    basePrompt,
    "Your previous response did not match the required JSON structure.",
    `Validation failure: ${failure.detail}`,
    previousText ? `Previous response (truncated): ${previousText.slice(0, 1500)}` : "",
    "Fix the reported problem and respond again with a single JSON object that exactly matches the required schema. No markdown fences, no commentary.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * What the next structured attempt should be, given how the previous one
 * failed. Timeout failures always retry CLEAN from the original prompt — a
 * stall or deadline says nothing about the JSON structure, so carrying the
 * previous response into a "repair" would only add bad baggage. Structured
 * failures get one targeted repair carrying the condensed actual failure,
 * then a clean regeneration if the repair also failed.
 */
export function planStructuredAttempt(
  lastFailure: StructuredOutputFailure | undefined,
  repairedOnce: boolean,
): { prompt: "original" | "repair"; status?: string } {
  if (!lastFailure) return { prompt: "original" };
  if (lastFailure.stage === "timeout") {
    return { prompt: "original", status: TIMEOUT_RETRY_STATUS_MESSAGE };
  }
  return repairedOnce
    ? { prompt: "original", status: REGEN_STATUS_MESSAGE }
    : { prompt: "repair", status: REPAIR_STATUS_MESSAGE };
}

export interface TimeoutRecovery {
  /** The raw timeout error to surface (upstream_timeout) when no retry remains. */
  lastTimeoutError: unknown;
  /**
   * Records a timeout failure and reports whether a retry is still allowed:
   * at most ONE explicitly-justified clean retry per operation, and none once
   * the absolute ceiling has expired (its budget is spent by definition).
   * Returning false means the timeout surfaces immediately.
   */
  note(reason: unknown, deadlineSpent: boolean): boolean;
}

/**
 * Shared timeout-recovery state for both structured ladders: a genuine stall
 * or ceiling expiry may be retried at most once (cleanly, from the original
 * prompt) — a second timeout surfaces as upstream_timeout instead of blindly
 * re-entering the recovery ladder.
 */
export function createTimeoutRecovery(): TimeoutRecovery {
  let lastTimeoutError: unknown;
  let retryUsed = false;
  return {
    get lastTimeoutError() {
      return lastTimeoutError;
    },
    note(reason: unknown, deadlineSpent: boolean): boolean {
      lastTimeoutError =
        reason instanceof Error ? reason : new DOMException("The operation timed out.", "TimeoutError");
      const mayRetry = !deadlineSpent && !retryUsed;
      retryUsed = true;
      return mayRetry;
    },
  };
}
