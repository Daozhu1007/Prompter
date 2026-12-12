import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { appRoot, ensureWorkspace, workspaceRoot } from "./workspace.ts";

export type Protocol = "chat-completions" | "responses" | "anthropic";
export type LanguagePref = "auto" | "zh" | "en";
export type Language = "zh" | "en";
export type EvidenceMode = "auto" | "always" | "never";

export interface PiModel {
  id: string;
  name?: string;
  reasoning?: boolean;
  input?: string[];
  contextWindow?: number;
  maxTokens?: number;
  thinkingLevelMap?: Record<string, string | null>;
  compat?: Record<string, unknown>;
  cost?: Record<string, number>;
  [key: string]: unknown;
}

export interface PiProvider {
  name?: string;
  baseUrl: string;
  api: string;
  apiKey?: string;
  headers?: Record<string, string>;
  compat?: Record<string, unknown>;
  models: PiModel[];
  [key: string]: unknown;
}

export interface ModelsFile {
  $schema?: string;
  providers: Record<string, PiProvider>;
}

export interface Preferences {
  version: number;
  providerId: string;
  modelId: string;
  language: LanguagePref;
  evidence: EvidenceMode;
  theme: "dark";
}

export interface LoadedConfig {
  workspace: string;
  appRoot: string;
  home: string;
  configPath: string;
  workspaceConfigPath: string;
  agentDir: string;
  modelsPath: string;
  prefs: Preferences;
  models: ModelsFile;
  /** provider/model, or "" when unconfigured. */
  model: string;
  language: Language;
  evidence: EvidenceMode;
}

const DEFAULT_PREFS: Preferences = {
  version: 2,
  providerId: "",
  modelId: "",
  language: "auto",
  evidence: "auto",
  theme: "dark",
};

export function prompterHome(): string {
  const fromEnv = process.env.PROMPTER_HOME?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  return path.join(os.homedir(), ".prompter");
}

export function globalConfigPath(): string {
  return path.join(prompterHome(), "config.json");
}

export function piAgentDir(): string {
  return path.join(prompterHome(), "pi", "agent");
}

export function modelsPath(): string {
  return path.join(piAgentDir(), "models.json");
}

export function workspaceConfigPath(workspace: string): string {
  return path.join(workspace, ".prompter", "config.json");
}

function readJson<T>(file: string): T | null {
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

function partialPrefs(file: string): Partial<Preferences> {
  const data = readJson<Partial<Preferences>>(file);
  if (!data || typeof data !== "object") return {};
  const out: Partial<Preferences> = {};
  for (const key of ["providerId", "modelId", "language", "evidence", "theme"] as const) {
    const value = data[key];
    if (typeof value === "string" && value.trim()) {
      (out as Record<string, string>)[key] = value.trim();
    }
  }
  if (typeof data.version === "number") out.version = data.version;
  return out;
}

export function detectLanguage(pref: LanguagePref): Language {
  if (pref === "zh" || pref === "en") return pref;
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale || "";
    return locale.toLowerCase().startsWith("zh") ? "zh" : "en";
  } catch {
    return "en";
  }
}

export function mergeModels(raw: unknown): ModelsFile {
  if (!raw || typeof raw !== "object") return { providers: {} };
  const obj = raw as Record<string, unknown>;
  const providers = obj.providers;
  if (!providers || typeof providers !== "object") return { providers: {} };
  return {
    $schema:
      typeof obj.$schema === "string" ? obj.$schema : "https://pi.dev/schemas/models.schema.json",
    providers: providers as Record<string, PiProvider>,
  };
}

export function loadModels(): ModelsFile {
  return mergeModels(readJson<unknown>(modelsPath()));
}

export function loadConfig(workspace: string = workspaceRoot()): LoadedConfig {
  const globalPrefs = partialPrefs(globalConfigPath());
  const localPrefs = partialPrefs(workspaceConfigPath(workspace));
  const prefs: Preferences = {
    ...DEFAULT_PREFS,
    ...globalPrefs,
    ...localPrefs,
  };

  const envModel = process.env.PROMPTER_MODEL?.trim();
  const envLang = process.env.PROMPTER_LANG?.trim().toLowerCase();
  const envEvidence = process.env.PROMPTER_EVIDENCE?.trim().toLowerCase();

  if (envLang === "zh" || envLang === "en" || envLang === "auto") prefs.language = envLang;
  if (envEvidence === "auto" || envEvidence === "always" || envEvidence === "never") {
    prefs.evidence = envEvidence;
  }

  const models = loadModels();
  const fromPrefs =
    prefs.providerId && prefs.modelId ? `${prefs.providerId}/${prefs.modelId}` : "";
  const model = envModel || fromPrefs;

  return {
    workspace,
    appRoot: appRoot(),
    home: prompterHome(),
    configPath: globalConfigPath(),
    workspaceConfigPath: workspaceConfigPath(workspace),
    agentDir: piAgentDir(),
    modelsPath: modelsPath(),
    prefs,
    models,
    model,
    language: detectLanguage(prefs.language),
    evidence: prefs.evidence,
  };
}

export function savePreferences(patch: Partial<Preferences>): Preferences {
  fs.mkdirSync(prompterHome(), { recursive: true });
  const current = partialPrefs(globalConfigPath());
  const next: Preferences = {
    ...DEFAULT_PREFS,
    ...current,
    ...patch,
  };
  fs.writeFileSync(globalConfigPath(), JSON.stringify(next, null, 2) + "\n", "utf8");
  return next;
}

export function saveWorkspacePreferences(workspace: string, patch: Partial<Preferences>): void {
  ensureWorkspace(workspace);
  const file = workspaceConfigPath(workspace);
  const current = partialPrefs(file);
  const next = { ...current, ...patch };
  fs.writeFileSync(file, JSON.stringify(next, null, 2) + "\n", "utf8");
}

export function saveModels(models: ModelsFile): void {
  fs.mkdirSync(piAgentDir(), { recursive: true });
  const clean: ModelsFile = {
    $schema: models.$schema ?? "https://pi.dev/schemas/models.schema.json",
    providers: models.providers,
  };
  fs.writeFileSync(modelsPath(), JSON.stringify(clean, null, 2) + "\n", "utf8");
}

/**
 * One-time migration from the old repository-local `agent/models.json`.
 * Preserves every provider, model and field. The key stays inline in the
 * generated models.json; no auth.json is written.
 */
export function migrateLegacyModels(workspace: string): boolean {
  const models = loadModels();
  if (Object.keys(models.providers).length > 0) return false;

  const legacy = path.join(appRoot(), "agent", "models.json");
  if (!fs.existsSync(legacy)) return false;

  const raw = readJson<unknown>(legacy);
  if (!raw) return false;
  const migrated = mergeModels(raw);
  if (Object.keys(migrated.providers).length === 0) return false;

  saveModels(migrated);

  const providerId = Object.keys(migrated.providers)[0] ?? "";
  const modelId = migrated.providers[providerId]?.models?.[0]?.id ?? "";
  const current = partialPrefs(globalConfigPath());
  if (!current.providerId && !current.modelId) {
    savePreferences({ providerId, modelId });
  }

  // Touch the workspace layout so the first run already has a home.
  ensureWorkspace(workspace);
  return true;
}

/** Provider/model ids split from a `provider/model` string. */
export function splitModel(model: string): { providerId: string; modelId: string } | null {
  const index = model.indexOf("/");
  if (index <= 0 || index === model.length - 1) return null;
  return {
    providerId: model.slice(0, index),
    modelId: model.slice(index + 1),
  };
}

export function modelKey(providerId: string, modelId: string): string {
  return `${providerId}/${modelId}`;
}
