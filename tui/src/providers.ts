import type { ModelsFile, PiModel, PiProvider, Protocol } from "./config.ts";

export interface ModelEntry {
  providerId: string;
  providerName: string;
  model: PiModel;
  key: string;
}

export const PROTOCOLS: Array<{ value: Protocol; label: string; hint: string }> = [
  { value: "chat-completions", label: "Chat Completions", hint: "OpenAI-compatible /chat/completions" },
  { value: "responses", label: "Responses", hint: "OpenAI Responses API" },
  { value: "anthropic", label: "Anthropic Messages", hint: "Claude /v1/messages" },
];

export const DEFAULT_CONTEXT_WINDOW = 128000;
export const DEFAULT_MAX_TOKENS = 16384;

export function apiForProtocol(protocol: Protocol): string {
  if (protocol === "responses") return "openai-responses";
  if (protocol === "anthropic") return "anthropic-messages";
  return "openai-completions";
}

export function protocolForApi(api: string): Protocol | null {
  if (api === "openai-responses") return "responses";
  if (api === "anthropic-messages") return "anthropic";
  if (api === "openai-completions") return "chat-completions";
  return null;
}

export function presetName(protocol: Protocol): string {
  if (protocol === "anthropic") return "Anthropic";
  if (protocol === "responses") return "OpenAI (Responses)";
  return "OpenAI-compatible";
}

export function presetBaseUrl(protocol: Protocol): string {
  if (protocol === "anthropic") return "https://api.anthropic.com";
  if (protocol === "responses") return "https://api.openai.com/v1";
  return "https://api.openai.com/v1";
}

export function normalizeModel(model: PiModel): PiModel {
  return {
    ...model,
    name: model.name?.trim() || model.id,
    reasoning: model.reasoning ?? false,
    input: Array.isArray(model.input) && model.input.length > 0 ? model.input : ["text"],
    contextWindow: model.contextWindow ?? DEFAULT_CONTEXT_WINDOW,
    maxTokens: model.maxTokens ?? DEFAULT_MAX_TOKENS,
  };
}

export function providerIdFor(baseUrl: string, models: ModelsFile): string {
  let host = "";
  try {
    host = new URL(baseUrl).hostname.toLowerCase();
  } catch {
    host = baseUrl.toLowerCase();
  }
  if (host.split(".").includes("openkodo")) return "openkodo";
  if (host === "api.openai.com") return "openai";
  if (host === "api.anthropic.com") return "anthropic";

  const base = "custom";
  if (!models.providers[base]) return base;
  if (models.providers[base]?.baseUrl === baseUrl) return base;
  for (let i = 2; i < 100; i++) {
    const candidate = `${base}-${i}`;
    if (!models.providers[candidate] || models.providers[candidate]?.baseUrl === baseUrl) {
      return candidate;
    }
  }
  return `${base}-${Date.now()}`;
}

export function validProviderId(id: string): boolean {
  return /^[a-z0-9][a-z0-9._-]*$/i.test(id) && !Object.hasOwn(Object.prototype, id);
}

export function validBaseUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password &&
      !url.hash && !url.search && !/\s/.test(value) && value.split("://").length === 2 &&
      /^https?:\/\//i.test(value);
  } catch {
    return false;
  }
}

export function providerConflict(existing: PiProvider | undefined, baseUrl: string, protocol: Protocol): boolean {
  return !!existing && (existing.baseUrl?.replace(/\/+$/, "") !== baseUrl ||
    existing.api !== apiForProtocol(protocol));
}

export interface AddModelInput {
  providerId?: string;
  protocol: Protocol;
  baseUrl: string;
  apiKey: string;
  modelId: string;
  modelName?: string;
}

export interface AddModelResult {
  models: ModelsFile;
  providerId: string;
  modelId: string;
  provider: PiProvider;
}

export function addOrUpdateModel(models: ModelsFile, input: AddModelInput): AddModelResult {
  const baseUrl = input.baseUrl.trim().replace(/\/+$/, "");
  const modelId = input.modelId.trim();
  if (!validBaseUrl(baseUrl)) throw new Error("Invalid Base URL");
  if (!modelId) throw new Error("model id is required");

  const requested = input.providerId?.trim();
  const providerId = requested || providerIdFor(baseUrl, models);
  if (!validProviderId(providerId)) throw new Error("Invalid provider ID");
  const existing = models.providers[providerId];
  const api = apiForProtocol(input.protocol);
  if (providerConflict(existing, baseUrl, input.protocol)) {
    throw new Error("Provider already uses another URL or protocol. Choose a different provider ID.");
  }
  const label = providerId === "openkodo" ? "OpenKodo" : requested || presetName(input.protocol);
  const provider: PiProvider = {
    ...(existing ?? {}),
    name: existing?.name && existing.name !== presetName(input.protocol) ? existing.name : label,
    baseUrl,
    api,
    models: [...(existing?.models ?? [])],
  };
  if (input.apiKey.trim()) provider.apiKey = input.apiKey.trim();

  const index = provider.models.findIndex((model) => model.id === modelId);
  const model = normalizeModel({
    ...(index >= 0 ? provider.models[index] : { id: modelId }),
    id: modelId,
    name: input.modelName?.trim() || (index >= 0 ? provider.models[index]?.name : undefined) || modelId,
  });
  if (index >= 0) provider.models[index] = model;
  else provider.models.push(model);

  return {
    models: { ...models, providers: { ...models.providers, [providerId]: provider } },
    providerId,
    modelId,
    provider,
  };
}

export function listModelEntries(models: ModelsFile): ModelEntry[] {
  const entries: ModelEntry[] = [];
  for (const [providerId, provider] of Object.entries(models.providers)) {
    for (const model of provider.models ?? []) {
      entries.push({
        providerId,
        providerName: provider.name ?? providerId,
        model,
        key: `${providerId}/${model.id}`,
      });
    }
  }
  return entries;
}

export function findModel(models: ModelsFile, key: string): ModelEntry | null {
  return listModelEntries(models).find((entry) => entry.key === key) ?? null;
}

export function selectedModel(models: ModelsFile, providerId: string, modelId: string): ModelEntry | null {
  return findModel(models, `${providerId}/${modelId}`);
}

export function hasAnyModel(models: ModelsFile): boolean {
  return listModelEntries(models).length > 0;
}
