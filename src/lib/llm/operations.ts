import { generateObject, generateText, NoObjectGeneratedError, type LanguageModel } from "ai";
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
import type { LlmConfig, OperationKind, OperationPayload, OperationResultMap } from "../types";
import { resolveModel } from "./provider";
import { runMockOperation } from "./mock";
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
 * and surface a structured, retryable error. The connection test is a single
 * tiny completion; the structured operations may spend the budget on an
 * original call plus a repair retry.
 */
const OPERATION_TIMEOUT_MS = 150_000;
const TEST_CONNECTION_TIMEOUT_MS = 30_000;

/** Overrides for tests; production callers use the defaults. */
export interface LlmOperationOptions {
  upstreamTimeoutMs?: number;
}

export async function runLlmOperation<K extends OperationKind>(
  operation: K,
  payload: OperationPayload[K],
  config: LlmConfig,
  signal?: AbortSignal,
  options?: LlmOperationOptions,
): Promise<OperationResultMap[K]> {
  if (config.provider === "mock") {
    return runMockOperation(operation, payload) as Promise<OperationResultMap[K]>;
  }
  const timeoutMs =
    options?.upstreamTimeoutMs ??
    (operation === "testConnection" ? TEST_CONNECTION_TIMEOUT_MS : OPERATION_TIMEOUT_MS);
  const budget = AbortSignal.timeout(timeoutMs);
  const upstream = signal ? AbortSignal.any([signal, budget]) : budget;
  const result = await runRealOperation(
    operation,
    payload as OperationPayload[OperationKind],
    config,
    upstream,
  );
  return result as OperationResultMap[K];
}

/** The four logical LLM operations (analyze / generateQuestion / update / compile). */
async function runRealOperation(
  operation: OperationKind,
  payload: OperationPayload[OperationKind],
  config: LlmConfig,
  signal?: AbortSignal,
): Promise<unknown> {
  const model = resolveModel(config);
  // The openai-compatible adapter sends plain json_object mode and drops the
  // JSON schema from response_format, so the schema must travel in the prompt.
  const includeSchemaInPrompt = config.provider === "openai-compatible";

  switch (operation) {
    case "analyzeIdea": {
      const input = payload as OperationPayload["analyzeIdea"];
      const object = await generateWithRepair({
        model,
        schema: wireAnalysisResultSchema,
        system: INTENT_ANALYSIS_SYSTEM,
        prompt: buildIntentAnalysisPrompt(input),
        includeSchemaInPrompt,
        signal,
      });
      return normalizeAnalysisResult(object);
    }

    case "generateQuestion": {
      const input = payload as OperationPayload["generateQuestion"];
      const object = await generateWithRepair({
        model,
        schema: wireQuestionResultSchema,
        system: QUESTION_GENERATION_SYSTEM,
        prompt: buildQuestionGenerationPrompt(input),
        includeSchemaInPrompt,
        signal,
      });
      // Every operation returns its OperationResultMap envelope ({ question }),
      // matching the mock provider: the browser re-validates the /api/llm
      // response against the same wire schemas before rendering.
      return { question: normalizeQuestionResult(object) };
    }

    case "updateIntent": {
      const input = payload as OperationPayload["updateIntent"];
      const object = await generateWithRepair({
        model,
        schema: wireAnalysisResultSchema,
        system: INTENT_UPDATE_SYSTEM,
        prompt: buildIntentUpdatePrompt(input),
        includeSchemaInPrompt,
        signal,
      });
      return normalizeAnalysisResult(object);
    }

    case "compileArtifact": {
      const input = payload as OperationPayload["compileArtifact"];
      const object = await generateWithRepair({
        model,
        schema: wireArtifactResultSchema,
        system: COMPILATION_SYSTEM,
        prompt: buildCompilationPrompt(input),
        includeSchemaInPrompt,
        signal,
      });
      const artifact = normalizeAgentReadyArtifact(
        wireArtifactResultSchema.parse(object).artifact,
      );
      // Traceability guard (G2): demote invented "requirements" into marked
      // Expert Recommendations and restore everything the user actually
      // established (§25). The original idea backs the objective fallback.
      return { artifact: reconcileArtifact(artifact, input.intent, input.originalIdea) };
    }

    case "testConnection": {
      await generateText({
        model,
        prompt: "Reply with the single word: ready.",
        maxOutputTokens: 200,
        abortSignal: signal,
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
function schemaPromptSuffix(schema: z.ZodTypeAny): string {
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
 * the wire schema is appended to the prompt, noisy output is repaired via the
 * AI SDK's repairText hook, and one final retry re-asks with the raw bad
 * output attached. Failures surface as NoObjectGeneratedError.
 */
async function generateWithRepair(options: {
  model: LanguageModel;
  schema: z.ZodTypeAny;
  system: string;
  prompt: string;
  includeSchemaInPrompt: boolean;
  signal?: AbortSignal;
}): Promise<unknown> {
  const prompt = options.includeSchemaInPrompt
    ? options.prompt + schemaPromptSuffix(options.schema)
    : options.prompt;

  const doCall = (currentPrompt: string) =>
    generateObject({
      model: options.model,
      schema: options.schema,
      system: options.system,
      prompt: currentPrompt,
      maxRetries: 1,
      abortSignal: options.signal,
      experimental_repairText: extractJsonRepair,
    }).then((r) => r.object);

  try {
    return await doCall(prompt);
  } catch (error) {
    if (!NoObjectGeneratedError.isInstance(error)) throw error;
    const raw =
      typeof (error as { text?: unknown }).text === "string"
        ? ((error as { text: string }).text ?? "")
        : "";
    const repairPrompt = [
      prompt,
      "Your previous response could not be parsed into the required JSON schema.",
      raw ? `Previous response (truncated): ${raw.slice(0, 1500)}` : "",
      "Respond again with a single JSON object that exactly matches the required schema. No markdown fences, no commentary.",
    ]
      .filter(Boolean)
      .join("\n\n");
    return doCall(repairPrompt);
  }
}
