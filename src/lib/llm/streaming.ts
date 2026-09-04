import { NoObjectGeneratedError, streamText, type ModelMessage } from "ai";
import type { LlmConfig, OperationKind, OperationPayload } from "../types";
import { fetchSource, resolveAnalyzeSources, type SourceFetcher } from "../sources/fetcher";
import {
  buildMessagesWithImages,
  buildOperationPrompt,
  extractJsonObject,
  finalizeOperationResult,
  OPERATION_TIMEOUT_MS,
  runLlmOperation,
  schemaPromptSuffix,
  systemPromptFor,
  TEST_CONNECTION_TIMEOUT_MS,
  wireSchemaFor,
  type ImagePromptMessage,
} from "./operations";
import { isTimeoutAbort } from "./abort";
import {
  attemptBudgetMs,
  buildRepairPrompt,
  failureFromStage,
  REGEN_STATUS_MESSAGE,
  REPAIR_STATUS_MESSAGE,
  STRUCTURED_ATTEMPT_COUNT,
  StructuredOutputFailure,
  TIMEOUT_FAILURE_DETAIL,
  TIMEOUT_RETRY_STATUS_MESSAGE,
  describeZodFailure,
} from "./recovery";
import { resolveModel } from "./provider";
import { runMockOperation, mockFetchSource } from "./mock";

/**
 * Streaming engine for the four clarification operations.
 *
 * - openai-compatible (DeepSeek): streamText streams `reasoning-delta` chunks
 *   to the UI in real time while the JSON payload is buffered server-side.
 *   The complete buffered payload — never a delta — goes through
 *   extractJsonObject + Zod parse + the same finalize step as the
 *   non-streaming path, so structured-output validation survives verbatim.
 *   v0.7.1 transparent recovery: up to three attempts — normal generation,
 *   targeted repair with the condensed actual failure (no JSON found /
 *   invalid JSON / Zod issues), then a clean regeneration from the original
 *   prompt. Each attempt owns its own timeout slice; the caller-visible
 *   status stream carries a plain-language recovery notice. Transport,
 *   provider and config errors are never "repaired" — they surface.
 * - openai / anthropic: keep the proven generateObject path (native
 *   structured output, repairText hook) with the same recovery ladder; the
 *   SSE layer simply emits the final result as one event. These providers do
 *   not advertise a reasoning stream for this app, so the Thinking Panel
 *   stays empty for them.
 * - mock: a short scripted reasoning trace so the Thinking Panel is
 *   testable without an API key.
 *
 * v0.5: user-supplied url sources are fetched before any branch (scripted
 * fetcher for mock) and analyzeIdea may carry image message parts.
 */

export interface LlmStreamOptions {
  onReasoning?: (delta: string) => void;
  /** Receives plain-language recovery notices (repair/regeneration) for the UI. */
  onStatus?: (message: string) => void;
  upstreamTimeoutMs?: number;
  /** Test hook: delay between mock reasoning chunks (ms). */
  mockReasoningDelayMs?: number;
  /** Test hook: replaces the server-side source fetcher (fake upstream). */
  sourceFetcher?: SourceFetcher;
}

const MOCK_REASONING: Record<OperationKind, readonly string[]> = {
  analyzeIdea: [
    "Separating user-established intent from Prompter's provisional interpretation…",
    "Forming a working theory from the complete evidence…",
    "Finding only unresolved decisions that could materially change the outcome…",
  ],
  generateQuestion: [
    "Re-reading the original idea and complete clarification history…",
    "Ranking the current decision frontier by impact on the artifact…",
    "Drafting distinct choices for the single highest-value decision…",
  ],
  updateIntent: [
    "Re-evaluating all evidence in light of the new answer…",
    "Updating confirmed intent without promoting interpretation into requirements…",
    "Revising the working theory and rebuilding the decision frontier…",
  ],
  compileArtifact: [
    "Turning confirmed intent and working understanding into an Agent-ready task…",
    "Keeping interpretation and execution guidance separate from user requirements…",
    "Adding a task-specific execution and verification strategy…",
  ],
  testConnection: [],
};

export async function runLlmOperationStream(
  operation: OperationKind,
  payload: OperationPayload[OperationKind],
  config: LlmConfig,
  signal?: AbortSignal,
  options?: LlmStreamOptions,
): Promise<unknown> {
  const timeoutMs =
    options?.upstreamTimeoutMs ??
    (operation === "testConnection" ? TEST_CONNECTION_TIMEOUT_MS : OPERATION_TIMEOUT_MS);

  // v0.5 (F5): url sources are fetched before any branch; failures ride in
  // the payload as failure refs. Idempotent — already-filled refs are kept.
  const resolved =
    operation === "analyzeIdea"
      ? ((await resolveAnalyzeSources(
          payload as OperationPayload["analyzeIdea"],
          options?.sourceFetcher ??
            (config.provider === "mock" ? mockFetchSource : fetchSource),
        )) as OperationPayload[OperationKind])
      : payload;

  if (config.provider === "mock") {
    return runMockStream(operation, resolved, options?.onReasoning, options?.mockReasoningDelayMs);
  }
  // OpenAI and Anthropic keep the proven generateObject path (already-fetched
  // sources pass through untouched), and the connection test needs no
  // streaming — the stream contract is still honored: just one terminal
  // result event, no reasoning deltas. runLlmOperation owns the upstream
  // budget for these single-shot paths.
  if (operation === "testConnection" || config.provider !== "openai-compatible") {
    return runLlmOperation(operation, resolved, config, signal, { upstreamTimeoutMs: timeoutMs });
  }
  // The recovery ladder owns time for the streaming structured path: each
  // attempt gets its own slice of the total budget, and the slices sum to the
  // total — bounded by construction, so no separate global budget signal is
  // layered on top (one would race the final attempt's slice). `signal`
  // remains a pure caller-abort channel.
  return streamWithRepair(
    operation as Exclude<OperationKind, "testConnection">,
    resolved,
    config,
    signal,
    timeoutMs,
    options?.onReasoning,
    options?.onStatus,
  );
}

async function runMockStream(
  operation: OperationKind,
  payload: OperationPayload[OperationKind],
  onReasoning?: (delta: string) => void,
  delayMs: number = 40,
): Promise<unknown> {
  for (const line of MOCK_REASONING[operation]) {
    onReasoning?.(line + "\n");
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return runMockOperation(operation, payload);
}

/**
 * v0.7.1 transparent recovery for the streaming structured path. Three
 * attempts maximum: normal generation, targeted repair (carrying the
 * condensed ACTUAL failure and the truncated previous response), then a clean
 * regeneration from the original prompt so a doomed repair conversation does
 * not keep circling bad JSON. The session stays in its async phase the whole
 * time — recovery is invisible to the reducer until a terminal result/error.
 */
async function streamWithRepair(
  operation: Exclude<OperationKind, "testConnection">,
  payload: OperationPayload[OperationKind],
  config: LlmConfig,
  signal: AbortSignal | undefined,
  totalTimeoutMs: number,
  onReasoning?: (delta: string) => void,
  onStatus?: (message: string) => void,
): Promise<unknown> {
  const model = resolveModel(config);
  const schema = wireSchemaFor(operation);
  const system = systemPromptFor(operation);
  // The openai-compatible adapter has no native structured output, so the
  // schema travels in the prompt — same contract as the generateObject path.
  const basePrompt = buildOperationPrompt(operation, payload) + schemaPromptSuffix(schema);
  // v0.5 (F2): image parts ride with the analyze call only.
  const images =
    operation === "analyzeIdea" ? (payload as OperationPayload["analyzeIdea"]).images : undefined;
  const messagesFor = (prompt: string): ImagePromptMessage[] | undefined =>
    buildMessagesWithImages(prompt, images);
  const attemptBudget = attemptBudgetMs(totalTimeoutMs);
  let lastText = "";
  let lastFailure: StructuredOutputFailure | undefined;
  let lastTimeoutError: unknown;

  for (let attempt = 0; attempt < STRUCTURED_ATTEMPT_COUNT; attempt++) {
    if (attempt > 0) {
      onStatus?.(
        lastFailure?.stage === "timeout"
          ? TIMEOUT_RETRY_STATUS_MESSAGE
          : attempt === 1
            ? REPAIR_STATUS_MESSAGE
            : REGEN_STATUS_MESSAGE,
      );
    }
    // Attempt 1 targets the reported failure; attempt 2 regenerates cleanly
    // from the original prompt (no bad-output baggage in the conversation).
    const prompt =
      attempt === 1 && lastFailure
        ? buildRepairPrompt(basePrompt, lastText, lastFailure)
        : basePrompt;
    // Each attempt owns a fresh budget slice — a first generation that
    // consumed most of the total budget must not starve the repairs. The
    // slices sum to the total, so the operation stays strictly bounded.
    const attemptSignal = AbortSignal.any(
      signal ? [signal, AbortSignal.timeout(attemptBudget)] : [AbortSignal.timeout(attemptBudget)],
    );
    let text: string;
    try {
      text = await streamOnce({
        model,
        system,
        prompt,
        messages: messagesFor(prompt),
        signal: attemptSignal,
        onReasoning,
      });
    } catch (error) {
      // Caller disconnect: nothing to recover with.
      if (signal?.aborted) throw error;
      if (isTimeoutAbort(error) || attemptSignal.aborted) {
        // Our own per-attempt slice expired (stalled provider) — recoverable.
        lastTimeoutError = attemptSignal.reason instanceof Error ? attemptSignal.reason : error;
        lastText = "";
        lastFailure = new StructuredOutputFailure("timeout", TIMEOUT_FAILURE_DETAIL);
        continue;
      }
      // Transport/provider/config failures are not repairable — surface them.
      throw error;
    }
    // The AI SDK terminates a stream QUIETLY when its abort signal fires, so
    // caller aborts and expired attempt slices show up as a normal return
    // (empty or partial text), not a throw — detect them from the signals.
    // The slice signal's abort reason is the TimeoutError DOMException of its
    // AbortSignal.timeout, which the route maps to a retryable upstream_timeout.
    if (signal?.aborted) {
      throw signal.reason instanceof Error
        ? signal.reason
        : new DOMException("The request was aborted.", "AbortError");
    }
    if (attemptSignal.aborted) {
      lastTimeoutError =
        attemptSignal.reason instanceof Error
          ? attemptSignal.reason
          : new DOMException("The operation timed out.", "TimeoutError");
      lastText = "";
      lastFailure = new StructuredOutputFailure("timeout", TIMEOUT_FAILURE_DETAIL);
      continue;
    }
    lastText = text;

    const json = extractJsonObject(text);
    if (!json) {
      lastFailure = failureFromStage("extract");
      continue;
    }
    let value: unknown;
    try {
      value = JSON.parse(json);
    } catch (error) {
      lastFailure = failureFromStage(
        "json",
        error instanceof Error ? error.message : String(error),
      );
      continue;
    }
    try {
      const parsed = schema.parse(value);
      return finalizeOperationResult(operation, parsed, payload);
    } catch (error) {
      lastFailure = new StructuredOutputFailure("schema", describeZodFailure(error));
    }
  }

  // Every transparent attempt failed. A timeout on the final attempt means
  // the provider never delivered — surface it as upstream_timeout; otherwise
  // the structured-output failure surfaces as the existing retryable
  // invalid_output error. The UI never sees raw schema/debug details.
  if (lastTimeoutError !== undefined && lastFailure?.stage === "timeout") {
    throw lastTimeoutError;
  }
  throw new NoObjectGeneratedError({
    message: "The model's response could not be parsed into the required structure.",
    text: lastText,
    cause: lastFailure,
    response: { id: "", modelId: config.model, timestamp: new Date() },
    usage: { inputTokens: undefined, outputTokens: undefined, totalTokens: undefined },
    finishReason: "unknown",
  });
}

async function streamOnce(options: {
  model: ReturnType<typeof resolveModel>;
  system: string;
  prompt: string;
  /** Set when image parts ride along (analyzeIdea, vision-capable). */
  messages?: ImagePromptMessage[];
  signal?: AbortSignal;
  onReasoning?: (delta: string) => void;
}): Promise<string> {
  const result = streamText({
    model: options.model,
    system: options.system,
    ...(options.messages ? { messages: options.messages } : { prompt: options.prompt }),
    maxRetries: 1,
    abortSignal: options.signal,
  });

  let text = "";
  for await (const part of result.fullStream) {
    switch (part.type) {
      case "reasoning-delta":
        options.onReasoning?.(part.text);
        break;
      case "text-delta":
        text += part.text;
        break;
      case "error":
        throw part.error instanceof Error ? part.error : new Error(String(part.error));
      default:
        break;
    }
  }
  return text;
}

/**
 * Reasoning chunks collected but not consumed live (tests, non-UI callers).
 * Not used by the SSE route, which forwards deltas as they arrive.
 */
export async function collectStreamedReasoning(
  operation: OperationKind,
  payload: OperationPayload[OperationKind],
  config: LlmConfig,
  signal?: AbortSignal,
): Promise<{ reasoning: string; result: unknown }> {
  let reasoning = "";
  const result = await runLlmOperationStream(operation, payload, config, signal, {
    onReasoning: (delta) => {
      reasoning += delta;
    },
  });
  return { reasoning, result };
}
