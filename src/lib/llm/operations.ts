import { generateObject, generateText, NoObjectGeneratedError, type LanguageModel, type ModelMessage } from "ai";
import { z } from "zod";
import { reconcileArtifact } from "../compiler/reconcile";
import {
  normalizeAgentReadyArtifact,
  normalizeAnalysisResult,
  normalizeQuestionResult,
  wireAnalysisResultSchema,
  wireArtifactResultSchema,
  wireQuestionResultSchema,
} from "../schemas";
import { fetchSource, resolveAnalyzeSources, type SourceFetcher } from "../sources/fetcher";
import { buildSourceRefs } from "../sources/refs";
import type { LlmConfig, OperationKind, OperationPayload, OperationResultMap } from "../types";
import { isTimeoutAbort } from "./abort";
import {
  buildRepairPrompt,
  createTimeoutRecovery,
  failureFromCause,
  isRetryableUpstreamFailure,
  preOutputRetryDelayMs,
  NON_STREAMING_ATTEMPT_TIMEOUT_MS,
  planStructuredAttempt,
  StructuredOutputFailure,
  STRUCTURED_ATTEMPT_COUNT,
  TIMEOUT_FAILURE_DETAIL,
} from "./recovery";
import { resolveModel } from "./provider";
import { runMockOperation, mockFetchSource } from "./mock";
import { conflictRegistrationProblem } from "./conflict-registration";
import { forkRegistrationProblem } from "./fork-registration";
import { stampFailureClass } from "./classify";
import { stampPhysicalRequests, traceLlm } from "./trace";
import { COMPILATION_SYSTEM, buildCompilationPrompt } from "./prompts/compilation";
import { INTENT_ANALYSIS_SYSTEM, buildIntentAnalysisPrompt } from "./prompts/intent-analysis";
import { INTENT_UPDATE_SYSTEM, buildIntentUpdatePrompt } from "./prompts/intent-update";
import {
  QUESTION_GENERATION_SYSTEM,
  buildQuestionGenerationPrompt,
} from "./prompts/question-generation";

/**
 * Server-side upstream budgets. OPERATION_TIMEOUT_MS is the ABSOLUTE operation
 * ceiling: the browser gives up at 360s with only a vague timeout message, so
 * the server must always own the terminal decision first and surface a
 * structured, retryable error. Streaming attempts are killed only by the idle
 * watchdog or this ceiling — never by a fixed per-attempt slice; non-streaming
 * attempts (no observable progress) carry a generous per-attempt cap within
 * the same ceiling (recovery.ts).
 */
export const OPERATION_TIMEOUT_MS = 300_000;
export const TEST_CONNECTION_TIMEOUT_MS = 30_000;

/**
 * Prompter-owned output budget for every structured operation, set explicitly
 * on generateObject/streamText so no provider adapter ever invents one for us
 * (AUQ-3.1: @ai-sdk/anthropic silently clamps UNKNOWN model ids to 4096 when
 * maxOutputTokens is unset — long reasoning plus the JSON payload then gets
 * truncated or emptied; known Claude ids meanwhile receive the model's full
 * maximum as max_tokens. Both shapes are the provider deciding Prompter's
 * protocol budget). Sizing is measured, not aspirational: the largest real
 * wire schema is ~660 tokens, real GLM-5.3 outputs measured ≤ ~1.8k tokens
 * (full artifact), and a 4096 budget is observed to be too small once model
 * reasoning shares it — 8192 gives ≥2× headroom over the largest observed
 * reasoning+payload, while staying at or below every known provider limit
 * (e.g. DeepSeek chat's 8192 output max), so explicit budgets cannot break a
 * provider that works today. Model-neutral by design: no model-name logic,
 * bounded, and known-model limits are still enforced upstream by the SDK.
 */
export const STRUCTURED_OUTPUT_TOKEN_BUDGET = 8192;

/** Overrides for tests; production callers use the defaults. */
export interface LlmOperationOptions {
  upstreamTimeoutMs?: number;
  /** Test hook: per-attempt wall-clock cap for the non-streaming ladder (ms). */
  attemptTimeoutMs?: number;
  /** Test hook: replaces the server-side source fetcher (fake upstream). */
  sourceFetcher?: SourceFetcher;
  /** v0.8.2 observability: the client's logical run key for the trace. */
  logicalId?: string;
}

/** The fetcher matching the provider: scripted for mock, real otherwise. */
function sourceFetcherFor(config: LlmConfig, options?: { sourceFetcher?: SourceFetcher }): SourceFetcher {
  return options?.sourceFetcher ?? (config.provider === "mock" ? mockFetchSource : fetchSource);
}

/**
 * A user message whose content is always a part array: one text part (the
 * full prompt) plus optional image parts (v0.5, F2). Deliberately narrower
 * than the AI SDK's UserModelMessage so the repair rewrite of the text part
 * typechecks without casts.
 */
export interface ImagePromptMessage {
  role: "user";
  content: Array<{ type: "text"; text: string } | { type: "image"; image: string }>;
}

/**
 * Image parts ride as a separate user-message part AFTER the full text prompt
 * (v0.5, F2/F4) — only callers that resolved the payload's images pass them;
 * undefined keeps the plain string-prompt path for text-only runs.
 */
export function buildMessagesWithImages(
  prompt: string,
  images: readonly string[] | null | undefined,
): ImagePromptMessage[] | undefined {
  if (!images || images.length === 0) return undefined;
  return [
    {
      role: "user",
      content: [
        { type: "text", text: prompt },
        ...images.map((image) => ({ type: "image" as const, image })),
      ],
    },
  ];
}

export async function runLlmOperation<K extends OperationKind>(
  operation: K,
  payload: OperationPayload[K],
  config: LlmConfig,
  signal?: AbortSignal,
  options?: LlmOperationOptions,
): Promise<OperationResultMap[K]> {
  // v0.5: user-supplied url sources are fetched server-side BEFORE any
  // provider branch (mock included) — failures become payload.failure refs
  // and never block the loop (F5).
  const resolved =
    operation === "analyzeIdea"
      ? ((await resolveAnalyzeSources(
          payload as OperationPayload["analyzeIdea"],
          sourceFetcherFor(config, options),
        )) as OperationPayload[K])
      : payload;
  if (config.provider === "mock") {
    return runMockOperation(operation, resolved) as Promise<OperationResultMap[K]>;
  }
  const ceilingMs =
    options?.upstreamTimeoutMs ??
    (operation === "testConnection" ? TEST_CONNECTION_TIMEOUT_MS : OPERATION_TIMEOUT_MS);
  // `signal` stays a pure caller-abort channel; the structured ladders bound
  // themselves with the operation ceiling plus their per-attempt watchdogs
  // (recovery.ts), and testConnection applies the whole budget itself.
  const result = await runRealOperation(
    operation,
    resolved as OperationPayload[OperationKind],
    config,
    signal,
    ceilingMs,
    options?.attemptTimeoutMs,
    options?.logicalId,
  );
  return result as OperationResultMap[K];
}

/** System prompt per operation. The connection test has none. */
export function systemPromptFor(operation: OperationKind): string {
  switch (operation) {
    case "analyzeIdea":
      return INTENT_ANALYSIS_SYSTEM;
    case "generateQuestion":
      return QUESTION_GENERATION_SYSTEM;
    case "updateIntent":
      return INTENT_UPDATE_SYSTEM;
    case "compileArtifact":
      return COMPILATION_SYSTEM;
    case "testConnection":
      return "";
  }
}

/** User prompt per operation, built from the validated payload. */
export function buildOperationPrompt(
  operation: OperationKind,
  payload: OperationPayload[OperationKind],
): string {
  switch (operation) {
    case "analyzeIdea":
      return buildIntentAnalysisPrompt(payload as OperationPayload["analyzeIdea"]);
    case "generateQuestion":
      return buildQuestionGenerationPrompt(payload as OperationPayload["generateQuestion"]);
    case "updateIntent":
      return buildIntentUpdatePrompt(payload as OperationPayload["updateIntent"]);
    case "compileArtifact":
      return buildCompilationPrompt(payload as OperationPayload["compileArtifact"]);
    case "testConnection":
      return "Reply with the single word: ready.";
  }
}

/** Wire schema per operation — the contract the model output must satisfy. */
export function wireSchemaFor(operation: OperationKind): z.ZodTypeAny {
  switch (operation) {
    case "analyzeIdea":
    case "updateIntent":
      return wireAnalysisResultSchema;
    case "generateQuestion":
      return wireQuestionResultSchema;
    case "compileArtifact":
      return wireArtifactResultSchema;
    case "testConnection":
      return z.object({});
  }
}

/**
 * Wire object → normalized OperationResultMap envelope. Shared by the
 * generateObject path and the streaming path so both operations return the
 * exact same envelope shape ({ intent, understanding, gaps } / { question } /
 * { artifact }).
 * testConnection is excluded: it returns no model object to finalize.
 */
export function finalizeOperationResult(
  operation: Exclude<OperationKind, "testConnection">,
  object: unknown,
  payload: OperationPayload[OperationKind],
): unknown {
  switch (operation) {
    case "analyzeIdea": {
      const input = payload as OperationPayload["analyzeIdea"];
      const normalized = normalizeAnalysisResult(object);
      // v0.5 (F3): merge the model's sourceNotes into the user's refs. The
      // envelope stays { intent, gaps } plus `sources` only when present.
      const sources = buildSourceRefs(input.sources, input.images, normalized.sourceNotes);
      return {
        intent: normalized.intent,
        understanding: normalized.understanding,
        gaps: normalized.gaps,
        ...(sources.length > 0 ? { sources } : {}),
        // v0.8: the semantic research decision rides the envelope (null when
        // the model did not emit one) — the client reducer owns the one-shot
        // research gate from here.
        researchNeed: normalized.researchNeed,
      };
    }
    case "updateIntent": {
      const normalized = normalizeAnalysisResult(object);
      return {
        intent: normalized.intent,
        understanding: normalized.understanding,
        gaps: normalized.gaps,
      };
    }
    case "generateQuestion":
      return { question: normalizeQuestionResult(object) };
    case "compileArtifact": {
      const input = payload as OperationPayload["compileArtifact"];
      const artifact = normalizeAgentReadyArtifact(
        wireArtifactResultSchema.parse(object).artifact,
      );
      // Traceability guard (G2): demote invented "requirements" into marked
      // Expert Recommendations and restore everything the user actually
      // established (§25). The original idea backs the objective fallback.
      return {
        artifact: reconcileArtifact(
          artifact,
          input.intent,
          input.originalIdea,
          input.understanding,
          input.history ?? undefined,
        ),
      };
    }
  }
}

/** The four logical LLM operations (analyze / generateQuestion / update / compile). */
async function runRealOperation(
  operation: OperationKind,
  payload: OperationPayload[OperationKind],
  config: LlmConfig,
  signal?: AbortSignal,
  ceilingMs: number = OPERATION_TIMEOUT_MS,
  attemptTimeoutMs?: number,
  logicalId?: string,
): Promise<unknown> {
  const model = resolveModel(config);
  // The openai-compatible adapter sends plain json_object mode and drops the
  // JSON schema from response_format, so the schema must travel in the prompt.
  const includeSchemaInPrompt = config.provider === "openai-compatible";

  switch (operation) {
    case "analyzeIdea":
    case "generateQuestion":
    case "updateIntent":
    case "compileArtifact": {
      const prompt = buildOperationPrompt(operation, payload);
      // v0.5 (F2): images travel as message parts with the analyze call only.
      const images =
        operation === "analyzeIdea"
          ? (payload as OperationPayload["analyzeIdea"]).images
          : undefined;
      const object = await generateWithRepair({
        operation,
        model,
        schema: wireSchemaFor(operation),
        system: systemPromptFor(operation),
        prompt,
        messages: buildMessagesWithImages(prompt, images),
        includeSchemaInPrompt,
        maxOutputTokens: STRUCTURED_OUTPUT_TOKEN_BUDGET,
        signal,
        ceilingMs,
        attemptTimeoutMs,
        trace: { logicalId: logicalId ?? "anon", operation, provider: config.provider },
      });
      return finalizeOperationResult(operation, object, payload);
    }

    case "testConnection": {
      // Single tiny completion: the total budget aborts a stalled provider.
      // v0.8.2: the AI SDK's own retry is off (maxRetries: 0) — a connection
      // test surfaces provider failures directly instead of silently waiting
      // through invisible backoff retries.
      const budget = AbortSignal.timeout(ceilingMs);
      await generateText({
        model,
        prompt: "Reply with the single word: ready.",
        maxOutputTokens: 200,
        maxRetries: 0,
        abortSignal: signal ? AbortSignal.any([signal, budget]) : budget,
      });
      return { message: `Connected to ${config.model}.` };
    }
  }
}

/**
 * Extract the outermost balanced JSON object from raw model output, tolerating
 * the common real-world deviations: <think> reasoning blocks, markdown code
 * fences, and prose around the object. Returns null when no complete object
 * can be located (e.g. truncated output).
 */
export function extractJsonObject(text: string): string | null {
  let rest = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  // An unterminated reasoning block: keep only what follows its opening tag.
  const openThink = rest.toLowerCase().lastIndexOf("<think>");
  if (openThink !== -1) rest = rest.slice(openThink + "<think>".length).trim();

  const fence = rest.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) rest = fence[1].trim();

  const start = rest.indexOf("{");
  if (start === -1) return null;

  // Scan for the closing brace that balances the opening one, skipping over
  // braces that appear inside string literals.
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < rest.length; i++) {
    const ch = rest[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return rest.slice(start, i + 1);
    }
  }
  return null;
}

/** repairText hook for generateObject: pull the JSON object out of noisy output. */
async function extractJsonRepair({ text }: { text: string }): Promise<string | null> {
  return extractJsonObject(text ?? "");
}

/** The schema, appended to the prompt for providers without native structured output. */
export function schemaPromptSuffix(schema: z.ZodTypeAny): string {
  return [
    "",
    "",
    "Here is the required JSON schema:",
    JSON.stringify(z.toJSONSchema(schema)),
    "Respond with a single JSON object that exactly matches this schema. No markdown fences, no commentary.",
  ].join("\n");
}

/**
 * generateObject hardened for providers that only support plain JSON mode:
 * the wire schema is appended to the prompt and noisy output is repaired via
 * the AI SDK's repairText hook. v0.7.2: the same transparent recovery ladder
 * as the streaming path — up to three attempts (normal generation, targeted
 * repair with the condensed actual failure, clean regeneration from the
 * original prompt). There are no live deltas to observe on this path, so
 * instead of pretending progress can be detected, each attempt carries a
 * generous bounded wall-clock cap, with the shared operation ceiling bounding
 * the whole ladder; a genuine stall is retried at most once, cleanly — never
 * through the JSON-repair path. Transport, provider and config errors are
 * never "repaired" — they surface immediately. Failures surface as
 * NoObjectGeneratedError (or the raw TimeoutError for stalls).
 *
 * v0.8.2 no-mystery-restarts: the AI SDK's own retry is disabled
 * (maxRetries: 0); a transient retryable failure gets exactly ONE
 * Prompter-owned pre-output retry per operation (this path cannot observe
 * output, so any retryable transport failure counts as pre-output), and
 * every physical request is traced (see trace.ts).
 */
async function generateWithRepair(options: {
  /** The logical operation — the UX-3 conflict guard runs on analyze/update. */
  operation: OperationKind;
  model: LanguageModel;
  schema: z.ZodTypeAny;
  system: string;
  prompt: string;
  /** Set when images ride along (analyzeIdea, vision-capable). */
  messages?: ImagePromptMessage[];
  includeSchemaInPrompt: boolean;
  /** Prompter-owned output budget, set on every physical request. */
  maxOutputTokens: number;
  signal?: AbortSignal;
  ceilingMs: number;
  attemptTimeoutMs?: number;
  trace: { logicalId: string; operation: string; provider: string };
}): Promise<unknown> {
  const basePrompt = options.includeSchemaInPrompt
    ? options.prompt + schemaPromptSuffix(options.schema)
    : options.prompt;
  // With image parts, the (possibly repair-rewritten) prompt must stay in the
  // SAME first text part so the schema suffix remains adjacent to the
  // instructions; the image parts ride along unchanged.
  const messagesFor = (text: string): ImagePromptMessage[] | undefined =>
    options.messages?.map((message, index) =>
      index === 0
        ? {
            role: "user" as const,
            content: message.content.map((part) =>
              part.type === "text" ? { ...part, text } : part,
            ),
          }
        : message,
    );

  const doCall = (currentPrompt: string, signal: AbortSignal) => {
    const messages = messagesFor(currentPrompt);
    return generateObject({
      model: options.model,
      schema: options.schema,
      system: options.system,
      ...(messages ? { messages } : { prompt: currentPrompt }),
      // Prompter's own output budget — the provider must never invent one
      // (the unknown-model 4096 clamp is exactly what this prevents).
      maxOutputTokens: options.maxOutputTokens,
      // v0.8.2: Prompter owns retry policy (see recovery.ts) — the AI SDK's
      // invisible initial-request retry is off.
      maxRetries: 0,
      abortSignal: signal,
      experimental_repairText: extractJsonRepair,
    }).then((r) => r.object);
  };

  // The absolute operation ceiling spans every attempt; each attempt adds a
  // generous wall-clock cap (the effective budget is the smaller of the two).
  const ceilingSignal = AbortSignal.timeout(options.ceilingMs);
  const timeoutRecovery = createTimeoutRecovery();
  const attemptCapMs = options.attemptTimeoutMs ?? NON_STREAMING_ATTEMPT_TIMEOUT_MS;
  let lastRaw = "";
  let lastFailure: StructuredOutputFailure | undefined;
  let lastError: NoObjectGeneratedError | undefined;
  let repairedOnce = false;
  const physical = { requests: 0 };
  let preOutputRetryUsed = false;
  let nextReasonOverride: string | null = null;

  try {
    for (let attempt = 0; attempt < STRUCTURED_ATTEMPT_COUNT; attempt++) {
      // attempt 0 runs the normal generation; later attempts are planned from
      // the previous failure (timeout → clean retry, structured → repair/regen).
      const plan = planStructuredAttempt(lastFailure, repairedOnce);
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
        plan.prompt === "repair" ? buildRepairPrompt(basePrompt, lastRaw, lastFailure!) : basePrompt;
      if (plan.prompt === "repair") repairedOnce = true;
      const attemptCapSignal = AbortSignal.timeout(attemptCapMs);
      const attemptSignal = AbortSignal.any(
        options.signal
          ? [options.signal, ceilingSignal, attemptCapSignal]
          : [ceilingSignal, attemptCapSignal],
      );
      physical.requests += 1;
      const requestIndex = physical.requests;
      const startedAt = Date.now();
      traceLlm(options.trace, { request: requestIndex, attempt, reason });
      try {
        const object = await doCall(prompt, attemptSignal);
        // UX-3 conflict-registration guard + UX-4 fork-registration guard
        // (same contract as the streaming ladder): a named-but-unregistered
        // conflict, or a routing ledger that disagrees with the frontier it
        // claims, gets one targeted repair re-ask; the final attempt is
        // accepted and the compile backstop keeps the fate honest.
        if (
          (options.operation === "analyzeIdea" || options.operation === "updateIntent") &&
          attempt < STRUCTURED_ATTEMPT_COUNT - 1
        ) {
          const consistencyProblem = [
            conflictRegistrationProblem(object),
            forkRegistrationProblem(object),
          ]
            .filter((problem): problem is string => problem !== null)
            .join("\n");
          if (consistencyProblem) {
            lastRaw = JSON.stringify(object);
            lastFailure = new StructuredOutputFailure("schema", consistencyProblem);
            traceLlm(options.trace, {
              request: requestIndex,
              durationMs: Date.now() - startedAt,
              finish: "delivered:registration_guard",
            });
            continue;
          }
        }
        traceLlm(options.trace, {
          request: requestIndex,
          durationMs: Date.now() - startedAt,
          finish: "delivered",
        });
        return object;
      } catch (error) {
        // Caller disconnect: nothing to recover with.
        if (options.signal?.aborted) {
          traceLlm(options.trace, {
            request: requestIndex,
            durationMs: Date.now() - startedAt,
            finish: "aborted:caller",
          });
          throw error;
        }
        if (ceilingSignal.aborted || attemptCapSignal.aborted || isTimeoutAbort(error)) {
          // A stalled attempt (no progress is observable on this path, so the
          // cap plays the role of the streaming idle watchdog) — recoverable
          // at most once; the spent ceiling leaves no budget for a retry.
          traceLlm(options.trace, {
            request: requestIndex,
            durationMs: Date.now() - startedAt,
            finish: ceilingSignal.aborted ? "aborted:ceiling" : "aborted:attempt_cap",
          });
          lastRaw = "";
          lastFailure = new StructuredOutputFailure("timeout", TIMEOUT_FAILURE_DETAIL);
          if (
            !timeoutRecovery.note(
              ceilingSignal.aborted
                ? ceilingSignal.reason
                : attemptCapSignal.aborted
                  ? attemptCapSignal.reason
                  : error,
              ceilingSignal.aborted,
            )
          ) {
            break;
          }
          continue;
        }
        // v0.8.2 CATEGORY 1: one Prompter-owned retry for a transient
        // retryable failure (this path cannot observe output, so any
        // retryable transport failure counts as pre-output). Provider-signaled
        // Retry-After is respected, bounded well below the attempt cap.
        if (!preOutputRetryUsed && isRetryableUpstreamFailure(error)) {
          preOutputRetryUsed = true;
          nextReasonOverride = "pre_output_retry";
          traceLlm(options.trace, {
            request: requestIndex,
            durationMs: Date.now() - startedAt,
            finish: "transport:pre_output_retry",
          });
          await new Promise((resolve) => setTimeout(resolve, preOutputRetryDelayMs(error)));
          attempt -= 1;
          continue;
        }
        traceLlm(options.trace, {
          request: requestIndex,
          durationMs: Date.now() - startedAt,
          finish: `error:${error instanceof Error ? error.name : String(error)}`,
        });
        if (!NoObjectGeneratedError.isInstance(error)) throw error;
        lastError = error;
        lastRaw =
          typeof (error as { text?: unknown }).text === "string"
            ? ((error as { text: string }).text ?? "")
            : "";
        lastFailure = failureFromCause(error);
      }
    }

    // A stall/deadline on the final attempt means the provider never delivered
    // — surface it as upstream_timeout; otherwise re-throw the structured-output
    // failure (invalid_output for the routes).
    if (timeoutRecovery.lastTimeoutError !== undefined && lastFailure?.stage === "timeout") {
      throw timeoutRecovery.lastTimeoutError;
    }
    throw (
      lastError ??
      new NoObjectGeneratedError({
        message: "The model's response could not be parsed into the required structure.",
        text: lastRaw,
        response: { id: "", modelId: "", timestamp: new Date() },
        usage: { inputTokens: undefined, outputTokens: undefined, totalTokens: undefined },
        finishReason: "unknown",
      })
    );
  } catch (error) {
    stampPhysicalRequests(error, physical.requests);
    stampFailureClass(error);
    throw error;
  }
}
