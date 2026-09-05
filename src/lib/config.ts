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
    // Merge over the raw stored document: unknown top-level keys (ui.theme,
    // future additions) must survive every settings save — the zod-parsed
    // config only speaks for the keys it defines.
    let prev: Record<string, unknown> = {};
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
          prev = parsed as Record<string, unknown>;
        }
      } catch {
        prev = {};
      }
    }
    window.localStorage.setItem(KEY, JSON.stringify({ ...prev, ...config }));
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

/**
 * Vision capability (v0.5, F4): openai/anthropic are capable by default and
 * mock is capable; the openai-compatible provider needs the explicit
 * user-visible toggle ("Model supports images", default off) because
 * compatibility endpoints vary wildly in what they accept.
 */
export function resolveVisionCapability(config: LlmConfig | null): boolean {
  if (!config) return false;
  switch (config.provider) {
    case "openai":
    case "anthropic":
    case "mock":
      return true;
    case "openai-compatible":
      return config.supportsImages === true;
  }
}

// ---------------------------------------------------------------------------
// v0.8 Web Search (§8) — stored leniently at `webSearch` inside the EXISTING
// config document, like the other extra fields. MIGRATION SAFETY: missing or
// unrecognized values resolve to the CONSERVATIVE DEFAULT — disabled with the
// auto provider — so every config persisted before Web Search existed keeps
// exactly the data flows it opted into (search queries would be sent directly
// from the device to third-party providers; that requires explicit consent).
// ---------------------------------------------------------------------------

export type WebSearchProviderSetting = "auto" | "exa" | "parallel";

export interface WebSearchSettings {
  enabled: boolean;
  provider: WebSearchProviderSetting;
}

export const DEFAULT_WEB_SEARCH: WebSearchSettings = { enabled: false, provider: "auto" };

export function resolveWebSearch(config: LlmConfig | null): WebSearchSettings {
  const raw = config?.webSearch;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return DEFAULT_WEB_SEARCH;
  }
  const doc = raw as { enabled?: unknown; provider?: unknown };
  return {
    enabled: doc.enabled === true,
    provider:
      doc.provider === "exa" || doc.provider === "parallel" ? doc.provider : "auto",
  };
}

/**
 * Sidebar IA v2 (S7): pinned workspace nodes, persisted at the raw top-level
 * `pinnedWorkspaces` of the EXISTING config document. Lenient like ui.theme:
 * anything but a string array resolves to [] and never invalidates the rest.
 */
export function loadPinnedWorkspaces(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const doc = JSON.parse(raw) as { pinnedWorkspaces?: unknown };
    const rawList = doc?.pinnedWorkspaces;
    if (!Array.isArray(rawList)) return [];
    return rawList.filter((entry): entry is string => typeof entry === "string");
  } catch {
    return [];
  }
}

export function savePinnedWorkspaces(keys: string[]): void {
  if (typeof window === "undefined") return;
  try {
    let doc: Record<string, unknown> = {};
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      try {
        doc = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        doc = {};
      }
    }
    doc.pinnedWorkspaces = keys;
    window.localStorage.setItem(KEY, JSON.stringify(doc));
  } catch {
    // Storage unavailable — pinning stays session-local.
  }
}

// ---------------------------------------------------------------------------
// Sidebar v3 — view / collapse / known workspaces, persisted at the raw
// top-level `sidebarView` / `sidebarCollapsed` / `knownWorkspaces` of the
// EXISTING config document. Lenient like pinnedWorkspaces and ui.theme: any
// missing or unrecognized value resolves to its default and never invalidates
// the rest of the stored config.
// ---------------------------------------------------------------------------

export type SidebarView = "grouped" | "projects";

function readRawConfig(): Record<string, unknown> {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Fall through to an empty document.
  }
  return {};
}

function patchRawConfig(patch: Record<string, unknown>): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...readRawConfig(), ...patch }));
  } catch {
    // Storage unavailable (private mode etc.) — the setting stays session-local.
  }
}

/** Missing or unrecognized values resolve to "projects" (IA v2 behavior). */
export function loadSidebarView(): SidebarView {
  if (typeof window === "undefined") return "projects";
  return readRawConfig().sidebarView === "grouped" ? "grouped" : "projects";
}

export function saveSidebarView(view: SidebarView): void {
  if (typeof window === "undefined") return;
  patchRawConfig({ sidebarView: view });
}

export function loadSidebarCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  return readRawConfig().sidebarCollapsed === true;
}

export function saveSidebarCollapsed(collapsed: boolean): void {
  if (typeof window === "undefined") return;
  patchRawConfig({ sidebarCollapsed: collapsed });
}

export function loadKnownWorkspaces(): string[] {
  if (typeof window === "undefined") return [];
  const rawList = readRawConfig().knownWorkspaces;
  if (!Array.isArray(rawList)) return [];
  return rawList.filter((entry): entry is string => typeof entry === "string" && entry.length > 0);
}

export function saveKnownWorkspaces(paths: string[]): void {
  if (typeof window === "undefined") return;
  patchRawConfig({ knownWorkspaces: paths });
}

// ---------------------------------------------------------------------------
// UI theme (V2) — persisted at `ui.theme` inside the EXISTING config document.
//
// The LLM config schema deliberately stays untouched (the theme is not part of
// the provider contract), so these helpers read and patch the raw JSON
// document around the zod parse. saveConfig() merges over the raw document and
// preserves unknown top-level keys, so `ui` (and anything else it does not
// know about) survives every settings save.
// ---------------------------------------------------------------------------

export type ThemePreference = "light" | "dark" | "system";

const THEME_VALUES: readonly ThemePreference[] = ["light", "dark", "system"];

function readThemeFromDocument(): ThemePreference {
  if (typeof window === "undefined") return "system";
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return "system";
    const doc = JSON.parse(raw) as { ui?: { theme?: unknown } };
    const theme = doc?.ui?.theme;
    return THEME_VALUES.includes(theme as ThemePreference) ? (theme as ThemePreference) : "system";
  } catch {
    return "system";
  }
}

/** Missing or unrecognized values resolve to "system" — the OS preference. */
export function loadThemePreference(): ThemePreference {
  return readThemeFromDocument();
}

export function saveThemePreference(pref: ThemePreference): void {
  if (typeof window === "undefined") return;
  try {
    let doc: Record<string, unknown> = {};
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      try {
        doc = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        doc = {};
      }
    }
    const ui = typeof doc.ui === "object" && doc.ui !== null ? (doc.ui as Record<string, unknown>) : {};
    doc.ui = { ...ui, theme: pref };
    window.localStorage.setItem(KEY, JSON.stringify(doc));
  } catch {
    // Storage unavailable (private mode etc.) — theme stays session-local.
  }
}
