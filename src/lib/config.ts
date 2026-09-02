import { DEFAULT_QUESTION_CAP, QUESTION_CAP_PRESETS, type QuestionCap } from "./constants";
import { llmConfigSchema } from "./schemas";
import type { LlmConfig } from "./types";

const KEY = "intent-compiler.config.v1";

export function loadConfig(): LlmConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = llmConfigSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function saveConfig(config: LlmConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(config));
  } catch {
    // Storage unavailable (private mode etc.) — the app still works per-session.
  }
}

/**
 * Resolve the user-configured clarification cap (C1) at decision time.
 * Missing or unknown values fall back to DEFAULT_QUESTION_CAP — never to an
 * error, and never by invalidating the rest of the stored config.
 */
export function resolveQuestionCap(config: LlmConfig | null): QuestionCap {
  const raw = config?.maxQuestions;
  if (raw === "unlimited") return "unlimited";
  if (
    typeof raw === "number" &&
    (QUESTION_CAP_PRESETS as readonly number[]).includes(raw)
  ) {
    return raw as QuestionCap;
  }
  return DEFAULT_QUESTION_CAP;
}

/**
 * DeepSeek V4 transparent-thinking controls (openai-compatible only). Both
 * resolvers return null for anything missing or unrecognized, which means
 * "inject nothing" — other OpenAI-compatible servers must never see fields
 * they do not know.
 */
export function resolveThinkingMode(config: LlmConfig | null): "on" | "off" | null {
  const raw = config?.thinkingMode;
  return raw === "on" || raw === "off" ? raw : null;
}

export function resolveReasoningEffort(config: LlmConfig | null): "low" | "high" | "max" | null {
  const raw = config?.reasoningEffort;
  return raw === "low" || raw === "high" || raw === "max" ? raw : null;
}
