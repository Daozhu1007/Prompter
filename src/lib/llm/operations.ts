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
  attemptBudgetMs,
  buildRepairPrompt,
  failureFromCause,
  StructuredOutputFailure,
  STRUCTURED_ATTEMPT_COUNT,
  TIMEOUT_FAILURE_DETAIL,
} from "./recovery";
import { resolveModel } from "./provider";
import { runMockOperation, mockFetchSource } from "./mock";
import { COMPILATION_SYSTEM, buildCompilationPrompt } from "./prompts/compilation";
import { INTENT_ANALYSIS_SYSTEM, buildIntentAnalysisPrompt } from "./prompts/intent-analysis";
import { INTENT_UPDATE_SYSTEM, buildIntentUpdatePrompt } from "./prompts/intent-update";
import {
  QUESTION_GENERATION_SYSTEM,
  buildQuestionGenerationPrompt,
} from "./prompts/question-generation";

/**
 * Server-side upstream budgets. The browser gives up at 180s with only a
 * vague timeout message, so the server must abort a stalled provider first
 * and surface a structured, retryable error. Structured operations run up to
 * three transparent recovery attempts (normal + targeted repair + clean
 * regeneration); each attempt owns an equal slice of this total budget, so a
 * slow first generation never starves the repairs (recovery.ts).
 */
export const OPERATION_TIMEOUT_MS = 150_000;
export const TEST_CONNECTION_TIMEOUT_MS = 30_000;

/** Overrides for tests; production callers use the defaults. */
export interface LlmOperationOptions {
  upstreamTimeoutMs?: number;
  /** Test hook: replaces the server-side source fetcher (fake upstream). */
  sourceFetcher?: SourceFetcher;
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
  const timeoutMs =
    options?.upstreamTimeoutMs ??
    (operation === "testConnection" ? TEST_CONNECTION_TIMEOUT_MS : OPERATION_TIMEOUT_MS);
  // `signal` stays a pure caller-abort channel; the structured ladder slices
  // the total budget per attempt (recovery.ts), and testConnection applies
  // the whole budget itself.
  const result = await runRealOperation(
    operation,
    resolved as OperationPayload[OperationKind],
    config,
    signal,
    timeoutMs,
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
  totalTimeoutMs: number = OPERATION_TIMEOUT_MS,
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
        model,
        schema: wireSchemaFor(operation),
        system: systemPromptFor(operation),
        prompt,
        messages: buildMessagesWithImages(prompt, images),
        includeSchemaInPrompt,
        signal,
        totalTimeoutMs,
      });
      return finalizeOperationResult(operation, object, payload);
    }

    case "testConnection": {
      // Single tiny completion: the total budget aborts a stalled provider.
      const budget = AbortSignal.timeout(totalTimeoutMs);
      await generateText({
        model,
        prompt: "Reply with the single word: ready.",
        maxOutputTokens: 200,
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
 * the AI SDK's repairText hook. v0.7.1: the same transparent recovery ladder
 * as the streaming path — up to three attempts (normal generation, targeted
 * repair with the condensed actual failure, clean regeneration from the
 * original prompt), each with its own timeout slice. Transport, provider and
 * config errors are never "repaired" — they surface immediately. Failures
 * surface as NoObjectGeneratedError.
 */
async function generateWithRepair(options: {
  model: LanguageModel;
  schema: z.ZodTypeAny;
  system: string;
  prompt: string;
  /** Set when images ride along (analyzeIdea, vision-capable). */
  messages?: ImagePromptMessage[];
  includeSchemaInPrompt: boolean;
  signal?: AbortSignal;
  totalTimeoutMs: number;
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
      maxRetries: 1,
      abortSignal: signal,
      experimental_repairText: extractJsonRepair,
    }).then((r) => r.object);
  };

  const attemptBudget = attemptBudgetMs(options.totalTimeoutMs);
  let lastRaw = "";
  let lastFailure: StructuredOutputFailure | undefined;
  let lastError: NoObjectGeneratedError | undefined;
  let lastTimeoutError: unknown;

  for (let attempt = 0; attempt < STRUCTURED_ATTEMPT_COUNT; attempt++) {
    // Attempt 1 targets the reported failure; attempt 2 regenerates cleanly
    // from the original prompt (no bad-output baggage in the conversation).
    const prompt =
      attempt === 1 && lastFailure
        ? buildRepairPrompt(basePrompt, lastRaw, lastFailure)
        : basePrompt;
    // Each attempt owns a fresh budget slice — repairs never inherit a
    // budget already spent by the first generation.
    const attemptSignal = AbortSignal.any(
      options.signal
        ? [options.signal, AbortSignal.timeout(attemptBudget)]
        : [AbortSignal.timeout(attemptBudget)],
    );
    try {
      return await doCall(prompt, attemptSignal);
    } catch (error) {
      // Caller disconnect: nothing to recover with.
      if (options.signal?.aborted) throw error;
      if (isTimeoutAbort(error) || attemptSignal.aborted) {
        // Our own per-attempt slice expired — the slice signal's abort reason
        // is the TimeoutError DOMException the route maps to upstream_timeout.
        lastTimeoutError = attemptSignal.reason instanceof Error ? attemptSignal.reason : error;
        lastRaw = "";
        lastFailure = new StructuredOutputFailure("timeout", TIMEOUT_FAILURE_DETAIL);
        continue;
      }
      if (!NoObjectGeneratedError.isInstance(error)) throw error;
      lastError = error;
      lastRaw =
        typeof (error as { text?: unknown }).text === "string"
          ? ((error as { text: string }).text ?? "")
          : "";
      lastFailure = failureFromCause(error);
    }
  }

  // A timeout on the final attempt means the provider never delivered —
  // surface it as upstream_timeout; otherwise re-throw the structured-output
  // failure (invalid_output for the routes).
  if (lastTimeoutError !== undefined && lastFailure?.stage === "timeout") {
    throw lastTimeoutError;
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
}
