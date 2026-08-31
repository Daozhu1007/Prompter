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
