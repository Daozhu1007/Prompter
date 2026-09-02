import { NoObjectGeneratedError, streamText } from "ai";
import type { LlmConfig, OperationKind, OperationPayload } from "../types";
import {
  buildOperationPrompt,
  extractJsonObject,
  finalizeOperationResult,
  OPERATION_TIMEOUT_MS,
  runLlmOperation,
  schemaPromptSuffix,
  systemPromptFor,
  TEST_CONNECTION_TIMEOUT_MS,
  wireSchemaFor,
} from "./operations";
import { resolveModel } from "./provider";
import { runMockOperation } from "./mock";

/**
 * Streaming engine for the four clarification operations.
 *
 * - openai-compatible (DeepSeek): streamText streams `reasoning-delta` chunks
 *   to the UI in real time while the JSON payload is buffered server-side.
 *   The complete buffered payload — never a delta — goes through
 *   extractJsonObject + Zod parse + the same finalize step as the
 *   non-streaming path, so structured-output validation survives verbatim.
 *   One repair retry re-asks with the raw bad output attached.
 * - openai / anthropic: keep the proven generateObject path (native
 *   structured output, repairText hook); the SSE layer simply emits the final
 *   result as one event. These providers do not advertise a reasoning stream
 *   for this app, so the Thinking Panel stays empty for them.
 * - mock: a short scripted reasoning trace so the Thinking Panel is
 *   testable without an API key.
 */

export interface LlmStreamOptions {
  onReasoning?: (delta: string) => void;
  upstreamTimeoutMs?: number;
  /** Test hook: delay between mock reasoning chunks (ms). */
  mockReasoningDelayMs?: number;
}

const MOCK_REASONING: Record<OperationKind, readonly string[]> = {
  analyzeIdea: [
    "Reading the idea and separating stated goals from implied constraints…",
    "Checking the understanding against the core dimensions (goal, scope, environment, behaviors)…",
    "Judging which unknowns would change the final artifact the most…",
  ],
  generateQuestion: [
    "Reviewing the gaps that are still open…",
    "Eliminating questions already answered in the history…",
    "Drafting concrete, mutually exclusive choices for the highest-value uncertainty…",
  ],
  updateIntent: [
    "Folding the answer into the structured intent…",
    "Re-checking completeness and which critical dimensions remain…",
    "Deciding whether another question would still change the outcome…",
  ],
  compileArtifact: [
    "Turning the intent into an Agent-ready task…",
    "Marking which sections the user confirmed and which stay Prompter suggestions…",
    "Keeping genuinely open questions visible instead of inventing answers…",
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
  const budget = AbortSignal.timeout(timeoutMs);
  const upstream = signal ? AbortSignal.any([signal, budget]) : budget;

  if (config.provider === "mock") {
    return runMockStream(operation, payload, options?.onReasoning, options?.mockReasoningDelayMs);
  }
  // OpenAI and Anthropic keep the proven generateObject path, and the
  // connection test needs no streaming — the stream contract is still
  // honored: just one terminal result event, no reasoning deltas.
  if (operation === "testConnection" || config.provider !== "openai-compatible") {
    return runLlmOperation(operation, payload, config, upstream);
  }
  return streamWithRepair(
    operation as Exclude<OperationKind, "testConnection">,
    payload,
    config,
    upstream,
    options?.onReasoning,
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

async function streamWithRepair(
  operation: Exclude<OperationKind, "testConnection">,
  payload: OperationPayload[OperationKind],
  config: LlmConfig,
  signal: AbortSignal | undefined,
  onReasoning?: (delta: string) => void,
): Promise<unknown> {
  const model = resolveModel(config);
  const schema = wireSchemaFor(operation);
  const system = systemPromptFor(operation);
  // The openai-compatible adapter has no native structured output, so the
  // schema travels in the prompt — same contract as the generateObject path.
  const basePrompt = buildOperationPrompt(operation, payload) + schemaPromptSuffix(schema);

  let lastText = "";
  let lastCause: Error | undefined;

  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt =
      attempt === 0
        ? basePrompt
        : [
            basePrompt,
            "Your previous response could not be parsed into the required JSON schema.",
            lastText ? `Previous response (truncated): ${lastText.slice(0, 1500)}` : "",
            "Respond again with a single JSON object that exactly matches the required schema. No markdown fences, no commentary.",
          ]
            .filter(Boolean)
            .join("\n\n");
    try {
      lastText = await streamOnce({ model, system, prompt, signal, onReasoning });
    } catch (error) {
      // Transport-level failures are not repairable by re-asking — surface them.
      throw error;
    }

    const json = extractJsonObject(lastText);
    if (!json) {
      lastCause = new Error("No JSON object could be located in the model output.");
      continue;
    }
    try {
      const parsed = schema.parse(JSON.parse(json));
      return finalizeOperationResult(operation, parsed, payload);
    } catch (error) {
      lastCause = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw new NoObjectGeneratedError({
    message: "The model's response could not be parsed into the required structure.",
    text: lastText,
    cause: lastCause,
    response: { id: "", modelId: config.model, timestamp: new Date() },
    usage: { inputTokens: undefined, outputTokens: undefined, totalTokens: undefined },
    finishReason: "unknown",
  });
}

async function streamOnce(options: {
  model: ReturnType<typeof resolveModel>;
  system: string;
  prompt: string;
  signal?: AbortSignal;
  onReasoning?: (delta: string) => void;
}): Promise<string> {
  const result = streamText({
    model: options.model,
    system: options.system,
    prompt: options.prompt,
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
