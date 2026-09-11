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
  STRUCTURED_OUTPUT_TOKEN_BUDGET,
  systemPromptFor,
  TEST_CONNECTION_TIMEOUT_MS,
  wireSchemaFor,
  type ImagePromptMessage,
} from "./operations";
import { isTimeoutAbort } from "./abort";
import { stampFailureClass } from "./classify";
import {
  buildRepairPrompt,
  createTimeoutRecovery,
  failureFromStage,
  isRetryableUpstreamFailure,
  preOutputRetryDelayMs,
  STREAM_IDLE_TIMEOUT_MS,
  STRUCTURED_ATTEMPT_COUNT,
  StructuredOutputFailure,
  TIMEOUT_FAILURE_DETAIL,
  planStructuredAttempt,
  describeZodFailure,
} from "./recovery";
import { resolveModel } from "./provider";
import { runMockOperation, mockFetchSource } from "./mock";
import { conflictRegistrationProblem } from "./conflict-registration";
import { forkRegistrationProblem } from "./fork-registration";
import { stampPhysicalRequests, traceLlm, type LlmTraceContext } from "./trace";

/**
 * Streaming engine for the four clarification operations.
 *
 * - openai-compatible (DeepSeek): streamText streams `reasoning-delta` chunks
 *   to the UI in real time while the JSON payload is buffered server-side.
 *   The complete buffered payload — never a delta — goes through
 *   extractJsonObject + Zod parse + the same finalize step as the
 *   non-streaming path, so structured-output validation survives verbatim.
 *   v0.7.2 progress-aware recovery: up to three attempts — normal generation,
 *   targeted repair with the condensed actual failure (no JSON found /
 *   invalid JSON / Zod issues), then a clean regeneration from the original
 *   prompt. An attempt is NEVER aborted for merely being slow: only the idle
 *   watchdog (no provider output for STREAM_IDLE_TIMEOUT_MS; every reasoning
 *   or text delta resets it) or the absolute operation ceiling can stop it,
 *   and a genuine stall is retried at most once, cleanly. The caller-visible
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
  /** Test hook: overrides the absolute operation ceiling (ms). */
  upstreamTimeoutMs?: number;
  /** Test hook: stall-watchdog window for streaming attempts (ms). */
  idleTimeoutMs?: number;
  /** Test hook: delay between mock reasoning chunks (ms). */
  mockReasoningDelayMs?: number;
  /** Test hook: replaces the server-side source fetcher (fake upstream). */
  sourceFetcher?: SourceFetcher;
  /**
   * v0.8.2 observability: the client's logical run key
   * (session:epoch:phase:attempt) for the physical-request trace.
   */
  logicalId?: string;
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
  const ceilingMs =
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
    return runLlmOperation(operation, resolved, config, signal, {
      upstreamTimeoutMs: ceilingMs,
      logicalId: options?.logicalId,
    });
  }
  // v0.7.2: the streaming ladder bounds itself with the absolute operation
  // ceiling (shared across all attempts) plus the per-attempt idle watchdog;
  // `signal` remains a pure caller-abort channel layered on top of both.
  return streamWithRepair(
    operation as Exclude<OperationKind, "testConnection">,
    resolved,
    config,
    signal,
    ceilingMs,
    {
      onReasoning: options?.onReasoning,
      onStatus: options?.onStatus,
      idleTimeoutMs: options?.idleTimeoutMs,
      trace: { logicalId: options?.logicalId ?? "anon", operation, provider: config.provider },
    },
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
 * v0.7.2 progress-aware transparent recovery for the streaming structured
 * path. Three attempts maximum: normal generation, targeted repair (carrying
 * the condensed ACTUAL failure and the truncated previous response), then a
 * clean regeneration from the original prompt so a doomed repair conversation
 * does not keep circling bad JSON. Timeouts are progress-aware: an attempt is
 * aborted only by the idle watchdog (no provider output for the idle window —
 * every reasoning/text delta resets it) or the absolute operation ceiling,
 * and a genuine stall/deadline is retried at most once, cleanly — never
 * through the JSON-repair path. A stream that is actively producing output
 * is never aborted for elapsed wall time and never has its partial buffer
 * discarded mid-flight. The session stays in its async phase the whole time —
 * recovery is invisible to the reducer until a terminal result/error.
 *
 * v0.8.2 no-mystery-restarts: every physical upstream request is
 * Prompter-owned. The AI SDK's own retry is disabled (maxRetries: 0 — its
 * retry would silently re-issue the initial request with a ~2s backoff,
 * invisible to this ladder); a transient failure BEFORE any output reached
 * us gets exactly ONE Prompter-issued retry that does not consume the
 * structured ladder; once output has streamed, a transport failure SURFACES —
 * it is never silently turned into a second full generation. Every physical
 * request is traced with its recovery reason (see trace.ts), and failures
 * carry the physical request count for the routes' error logs.
 */
interface StreamLadderHooks {
  onReasoning?: (delta: string) => void;
  onStatus?: (message: string) => void;
  idleTimeoutMs?: number;
  trace: LlmTraceContext;
}

async function streamWithRepair(
  operation: Exclude<OperationKind, "testConnection">,
  payload: OperationPayload[OperationKind],
  config: LlmConfig,
  signal: AbortSignal | undefined,
  ceilingMs: number,
  hooks: StreamLadderHooks,
): Promise<unknown> {
  const { onReasoning, onStatus } = hooks;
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
  // The absolute operation ceiling spans every attempt: a stream that keeps
  // producing chunks may run until the ceiling, but not beyond it. This is
  // the ONLY wall-clock bound besides the idle watchdog — there is no
  // per-attempt time slice.
  const ceilingSignal = AbortSignal.timeout(ceilingMs);
  const timeoutRecovery = createTimeoutRecovery();
  const idleMs = hooks.idleTimeoutMs ?? STREAM_IDLE_TIMEOUT_MS;
  let lastText = "";
  let lastFailure: StructuredOutputFailure | undefined;
  let repairedOnce = false;
  // v0.8.2: physical-request bookkeeping (trace + stamped count on errors).
  const physical = { requests: 0 };
  let preOutputRetryUsed = false;
  let nextReasonOverride: string | null = null;

  try {
    for (let attempt = 0; attempt < STRUCTURED_ATTEMPT_COUNT; attempt++) {
      // attempt 0 runs the normal generation; later attempts are planned from
      // the previous failure (timeout → clean retry, structured → repair/regen).
      const plan = planStructuredAttempt(lastFailure, repairedOnce);
      if (plan.status) onStatus?.(plan.status);
      const reason =
        nextReasonOverride ??
        (lastFailure === undefined
          ? "initial"
          : lastFailure.stage === "timeout"
            ? "timeout_retry"
            : plan.prompt === "repair"
              ? "structured_repair"
              : "structured_regeneration");
      nextReasonOverride = null;
      const prompt =
        plan.prompt === "repair" ? buildRepairPrompt(basePrompt, lastText, lastFailure!) : basePrompt;
      if (plan.prompt === "repair") repairedOnce = true;

      // Progress-aware attempt budget: the idle watchdog aborts only when the
      // provider has produced NOTHING for the idle window; streamOnce resets it
      // on every reasoning/text delta. The caller signal stays a pure
      // caller-abort channel; the shared ceiling bounds the whole operation.
      const idleController = new AbortController();
      const stall = () =>
        idleController.abort(
          new DOMException(`The provider produced no output for ${Math.round(idleMs / 1000)}s.`, "TimeoutError"),
        );
      let idleTimer: ReturnType<typeof setTimeout> | undefined = setTimeout(stall, idleMs);
      const resetIdle = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(stall, idleMs);
      };
      const attemptSignal = AbortSignal.any(
        signal
          ? [signal, ceilingSignal, idleController.signal]
          : [ceilingSignal, idleController.signal],
      );
      physical.requests += 1;
      const requestIndex = physical.requests;
      const startedAt = Date.now();
      let firstDeltaMs: number | undefined;
      const progress = { sawOutput: false };
      traceLlm(hooks.trace, { request: requestIndex, attempt, reason });
      let text: string;
      try {
        text = await streamOnce({
          model,
          system,
          prompt,
          messages: messagesFor(prompt),
          maxOutputTokens: STRUCTURED_OUTPUT_TOKEN_BUDGET,
          signal: attemptSignal,
          onReasoning,
          onProgress: () => {
            if (firstDeltaMs === undefined) firstDeltaMs = Date.now() - startedAt;
            progress.sawOutput = true;
            resetIdle();
          },
        });
      } catch (error) {
        // Caller disconnect: nothing to recover with.
        if (signal?.aborted) {
          traceLlm(hooks.trace, {
            request: requestIndex,
            sawOutput: progress.sawOutput,
            firstDeltaMs,
            durationMs: Date.now() - startedAt,
            finish: "aborted:caller",
          });
          throw error;
        }
        if (idleController.signal.aborted || ceilingSignal.aborted || isTimeoutAbort(error)) {
          // Idle watchdog or the absolute ceiling — recoverable at most once.
          traceLlm(hooks.trace, {
            request: requestIndex,
            sawOutput: progress.sawOutput,
            firstDeltaMs,
            durationMs: Date.now() - startedAt,
            finish: ceilingSignal.aborted ? "aborted:ceiling" : "aborted:idle_watchdog",
          });
          lastText = "";
          lastFailure = new StructuredOutputFailure("timeout", TIMEOUT_FAILURE_DETAIL);
          if (
            !timeoutRecovery.note(
              idleController.signal.aborted
                ? idleController.signal.reason
                : ceilingSignal.aborted
                  ? ceilingSignal.reason
                  : error,
              ceilingSignal.aborted,
            )
          ) {
            break;
          }
          continue;
        }
        // v0.8.2 CATEGORY 1: a transient transport failure before ANY output
        // reached us gets exactly one Prompter-owned retry. It re-runs this
        // structured slot WITHOUT consuming the ladder; a provider-signaled
        // Retry-After is respected, bounded below the idle watchdog.
        if (!progress.sawOutput && !preOutputRetryUsed && isRetryableUpstreamFailure(error)) {
          preOutputRetryUsed = true;
          nextReasonOverride = "pre_output_retry";
          traceLlm(hooks.trace, {
            request: requestIndex,
            sawOutput: false,
            durationMs: Date.now() - startedAt,
            finish: "transport:pre_output_retry",
          });
          await new Promise((resolve) => setTimeout(resolve, preOutputRetryDelayMs(error)));
          attempt -= 1;
          continue;
        }
        // v0.8.2 CATEGORY 2 (and non-retryable shapes): transport failures
        // surface — never a silent second full generation.
        traceLlm(hooks.trace, {
          request: requestIndex,
          sawOutput: progress.sawOutput,
          firstDeltaMs,
          durationMs: Date.now() - startedAt,
          finish: `error:${error instanceof Error ? error.name : String(error)}`,
        });
        throw error;
      } finally {
        clearTimeout(idleTimer);
      }
      // The AI SDK terminates a stream QUIETLY when its abort signal fires, so
      // caller aborts and watchdog/ceiling firings can also show up as a normal
      // return (empty or partial text) instead of a throw — detect them from
      // the signals. The idle/ceiling reasons are TimeoutError DOMExceptions,
      // which the route maps to a retryable upstream_timeout.
      if (signal?.aborted) {
        traceLlm(hooks.trace, {
          request: requestIndex,
          sawOutput: progress.sawOutput,
          firstDeltaMs,
          durationMs: Date.now() - startedAt,
          finish: "aborted:caller",
        });
        throw signal.reason instanceof Error
          ? signal.reason
          : new DOMException("The request was aborted.", "AbortError");
      }
      if (idleController.signal.aborted || ceilingSignal.aborted) {
        traceLlm(hooks.trace, {
          request: requestIndex,
          sawOutput: progress.sawOutput,
          firstDeltaMs,
          durationMs: Date.now() - startedAt,
          finish: ceilingSignal.aborted ? "aborted:ceiling" : "aborted:idle_watchdog",
        });
        lastText = "";
        lastFailure = new StructuredOutputFailure("timeout", TIMEOUT_FAILURE_DETAIL);
        if (
          !timeoutRecovery.note(
            idleController.signal.aborted ? idleController.signal.reason : ceilingSignal.reason,
            ceilingSignal.aborted,
          )
        ) {
          break;
        }
        continue;
      }
      traceLlm(hooks.trace, {
        request: requestIndex,
        sawOutput: progress.sawOutput,
        firstDeltaMs,
        durationMs: Date.now() - startedAt,
        finish: "delivered",
      });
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
      let parsed: unknown;
      try {
        parsed = schema.parse(value);
      } catch (error) {
        lastFailure = new StructuredOutputFailure("schema", describeZodFailure(error));
        continue;
      }
      // UX-3 conflict-registration guard + UX-4 fork-registration guard: a
      // result that NAMES an unresolved conflict without registering a
      // conflict candidate, or whose transient fork-routing ledger disagrees
      // with the decisionFrontier it claims, is repaired like any structured
      // failure — one targeted re-ask naming the exact evasion. On the final
      // attempt the result is accepted as-is; the compile boundary's
      // theory-conflict backstop and the Remaining-Uncertainty projection
      // keep the fate honest.
      if (
        (operation === "analyzeIdea" || operation === "updateIntent") &&
        attempt < STRUCTURED_ATTEMPT_COUNT - 1
      ) {
        const consistencyProblem = [
          conflictRegistrationProblem(parsed),
          forkRegistrationProblem(parsed),
        ]
          .filter((problem): problem is string => problem !== null)
          .join("\n");
        if (consistencyProblem) {
          lastFailure = new StructuredOutputFailure("schema", consistencyProblem);
          continue;
        }
      }
      return finalizeOperationResult(operation, parsed, payload);
    }

    // Every transparent attempt failed. A stall/deadline on the final attempt
    // means the provider never delivered — surface it as upstream_timeout;
    // otherwise the structured-output failure surfaces as the existing retryable
    // invalid_output error. The UI never sees raw schema/debug details.
    if (timeoutRecovery.lastTimeoutError !== undefined && lastFailure?.stage === "timeout") {
      throw timeoutRecovery.lastTimeoutError;
    }
    throw new NoObjectGeneratedError({
      message: "The model's response could not be parsed into the required structure.",
      text: lastText,
      cause: lastFailure,
      response: { id: "", modelId: config.model, timestamp: new Date() },
      usage: { inputTokens: undefined, outputTokens: undefined, totalTokens: undefined },
      finishReason: "unknown",
    });
  } catch (error) {
    stampPhysicalRequests(error, physical.requests);
    stampFailureClass(error);
    throw error;
  }
}

async function streamOnce(options: {
  model: ReturnType<typeof resolveModel>;
  system: string;
  prompt: string;
  /** Set when image parts ride along (analyzeIdea, vision-capable). */
  messages?: ImagePromptMessage[];
  /** Prompter-owned output budget, set on every physical request. */
  maxOutputTokens: number;
  signal?: AbortSignal;
  onReasoning?: (delta: string) => void;
  /** Called on every reasoning/text delta so the caller can reset its idle watchdog. */
  onProgress?: () => void;
}): Promise<string> {
  const result = streamText({
    model: options.model,
    system: options.system,
    ...(options.messages ? { messages: options.messages } : { prompt: options.prompt }),
    // Prompter's own output budget — the provider must never invent one.
    maxOutputTokens: options.maxOutputTokens,
    // v0.8.2: the AI SDK's own retry is OFF. It wraps only the initial
    // request, but it re-issues it silently (~2s backoff, no callback), which
    // would create an unowned second physical upstream request. Prompter
    // applies its documented pre-output retry policy instead (recovery.ts).
    maxRetries: 0,
    abortSignal: options.signal,
  });

  let text = "";
  for await (const part of result.fullStream) {
    switch (part.type) {
      case "reasoning-delta":
        options.onProgress?.();
        options.onReasoning?.(part.text);
        break;
      case "text-delta":
        options.onProgress?.();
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
