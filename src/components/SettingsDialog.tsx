"use client";

import { useState } from "react";
import {
  resolveQuestionCap,
  resolveReasoningEffort,
  resolveThinkingMode,
  resolveVisionCapability,
  resolveWebSearch,
  type WebSearchProviderSetting,
} from "@/lib/config";
import { QUESTION_CAP_PRESETS } from "@/lib/constants";
import { callLlm, LlmError } from "@/lib/llm/client";
import type { LlmConfig } from "@/lib/types";

const PROVIDERS: ReadonlyArray<{ id: LlmConfig["provider"]; label: string; hint: string }> = [
  {
    id: "openai",
    label: "OpenAI",
    hint: "Model example: gpt-4o-mini. Create a key at platform.openai.com.",
  },
  {
    id: "anthropic",
    label: "Anthropic",
    hint: "Model example: claude-sonnet-4-5. Create a key at console.anthropic.com.",
  },
  {
    id: "openai-compatible",
    label: "OpenAI-compatible (DeepSeek, Ollama, OpenRouter…)",
    hint: "Requires a base URL, e.g. https://api.deepseek.com/v1",
  },
  {
    id: "mock",
    label: "Mock — offline, no API key needed",
    hint: "Simulates the whole clarification loop locally for testing; no network calls.",
  },
];

export function SettingsDialog({
  config,
  onSave,
  onClose,
}: {
  config: LlmConfig | null;
  onSave: (config: LlmConfig) => void;
  onClose: () => void;
}) {
  const [provider, setProvider] = useState<LlmConfig["provider"]>(config?.provider ?? "openai");
  const [model, setModel] = useState(config?.model ?? "");
  const [apiKey, setApiKey] = useState(config?.apiKey ?? "");
  const [baseURL, setBaseURL] = useState(config?.baseURL ?? "");
  const [maxQuestions, setMaxQuestions] = useState<string>(() =>
    String(resolveQuestionCap(config)),
  );
  const [thinkingMode, setThinkingMode] = useState<string>(() =>
    resolveThinkingMode(config) ?? "",
  );
  const [reasoningEffort, setReasoningEffort] = useState<string>(() =>
    resolveReasoningEffort(config) ?? "",
  );
  // Vision toggle (v0.5, F4): openai-compatible only, default off. openai/
  // anthropic/mock are vision-capable without a toggle.
  const [supportsImages, setSupportsImages] = useState<boolean>(
    () => resolveVisionCapability(config) && config?.provider === "openai-compatible",
  );
  // v0.8 Web Search: conservative on load — an existing persisted config
  // without the field resolves to disabled (its consent was never asked).
  const [webSearchEnabled, setWebSearchEnabled] = useState<boolean>(
    () => resolveWebSearch(config).enabled,
  );
  const [webSearchProvider, setWebSearchProvider] = useState<WebSearchProviderSetting>(
    () => resolveWebSearch(config).provider,
  );
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const resolvedCap = maxQuestions === "unlimited" ? ("unlimited" as const) : Number(maxQuestions);
  // Always explicit so the saved document records the actual choice.
  const webSearch = { enabled: webSearchEnabled, provider: webSearchProvider };

  const draft: LlmConfig = {
    provider,
    model: model.trim(),
    apiKey: apiKey.trim(),
    baseURL: baseURL.trim() ? baseURL.trim() : undefined,
    maxQuestions: resolvedCap,
    // Empty string means "provider default" — inject nothing. Lenient schema:
    // resolveThinkingMode/resolveReasoningEffort re-validate on load.
    thinkingMode: thinkingMode || undefined,
    reasoningEffort: reasoningEffort || undefined,
    supportsImages: provider === "openai-compatible" && supportsImages ? true : undefined,
    webSearch,
  };

  const validationError =
    provider === "mock"
      ? null
      : !draft.model
        ? "A model id is required."
        : !draft.apiKey
          ? "An API key is required for this provider."
          : provider === "openai-compatible" && !draft.baseURL
            ? "A base URL is required for OpenAI-compatible providers."
            : null;

  const runTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await callLlm("testConnection", {}, draft, 30_000);
      setTestResult({ ok: true, message: result.message });
    } catch (error) {
      setTestResult({
        ok: false,
        message: error instanceof LlmError ? error.message : String(error),
      });
    } finally {
      setTesting(false);
    }
  };

  const activeProvider = PROVIDERS.find((p) => p.id === provider) ?? PROVIDERS[0];

  return (
    <div
      className="dialog-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Model provider settings"
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
      >
        <h2>Model provider</h2>
        <p className="dialog-sub">
          Your key is stored only in this browser&apos;s local storage and sent only to this
          app&apos;s own API route.
        </p>

        <label className="field">
          <span>Provider</span>
          <select
            value={provider}
            onChange={(event) => {
              setProvider(event.target.value as LlmConfig["provider"]);
              setTestResult(null);
            }}
          >
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <p className="field-hint">{activeProvider.hint}</p>

        {provider !== "mock" && (
          <label className="field">
            <span>Model</span>
            <input
              value={model}
              onChange={(event) => setModel(event.target.value)}
              placeholder="e.g. gpt-4o-mini"
            />
          </label>
        )}

        {provider !== "mock" && (
          <label className="field">
            <span>API key</span>
            <input
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder="sk-…"
              autoComplete="off"
            />
          </label>
        )}

        {provider !== "mock" && (
          <label className="field">
            <span>Base URL {provider === "openai-compatible" ? "(required)" : "(optional)"}</span>
            <input
              value={baseURL}
              onChange={(event) => setBaseURL(event.target.value)}
              placeholder={
                provider === "openai-compatible"
                  ? "https://api.deepseek.com/v1"
                  : "Leave empty for the official API."
              }
            />
          </label>
        )}

        {provider === "openai-compatible" && (
          <>
            <label className="field">
              <span>Thinking mode</span>
              <select
                value={thinkingMode}
                onChange={(event) => setThinkingMode(event.target.value)}
              >
                <option value="">Provider default</option>
                <option value="on">On — stream the thinking process</option>
                <option value="off">Off</option>
              </select>
            </label>
            <p className="field-hint">
              DeepSeek V4 transparent thinking. On streams the model&apos;s reasoning into the
              Thinking Process panel while the answer is prepared.
            </p>

            <label className="field">
              <span>Reasoning effort</span>
              <select
                value={reasoningEffort}
                onChange={(event) => setReasoningEffort(event.target.value)}
              >
                <option value="">Provider default</option>
                <option value="low">Low</option>
                <option value="high">High</option>
                <option value="max">Max</option>
              </select>
            </label>
            <p className="field-hint">
              How hard the model reasons before answering. Higher effort is slower and more
              expensive.
            </p>

            <label className="field field-check">
              <input
                type="checkbox"
                checked={supportsImages}
                onChange={(event) => setSupportsImages(event.target.checked)}
              />
              <span>Model supports images</span>
            </label>
            <p className="field-hint">
              Enable only if this model accepts image input (vision). Off by default — with it
              off, attached images are skipped and clarification continues text-only.
            </p>
          </>
        )}

        <label className="field">
          <span>Max clarification questions</span>
          <select
            value={maxQuestions}
            onChange={(event) => setMaxQuestions(event.target.value)}
          >
            {QUESTION_CAP_PRESETS.map((preset) => (
              <option key={preset} value={String(preset)}>
                {preset}
                {preset === 12 ? " (default)" : ""}
              </option>
            ))}
            <option value="unlimited">Unlimited</option>
          </select>
        </label>
        <p className="field-hint">
          Safety cap only — Prompter normally stops when no decision worth asking remains.
          Unlimited removes the cap but keeps the stall breaker.
        </p>

        <h2>Web Search</h2>
        <label className="field field-check">
          <input
            type="checkbox"
            checked={webSearchEnabled}
            onChange={(event) => setWebSearchEnabled(event.target.checked)}
          />
          <span>Let Prompter check current web sources</span>
        </label>
        <p className="field-hint">
          When the model judges that current information would materially sharpen its
          understanding, Prompter runs at most two focused searches. Search queries are
          sent directly from your device to third-party search providers such as Exa or
          Parallel — no API key is used, and Prompter&apos;s own server is never in the
          loop. Web results inform Prompter&apos;s interpretation only; they are never
          treated as your requirements.
        </p>
        <label className="field">
          <span>Search provider</span>
          <select
            value={webSearchProvider}
            onChange={(event) => setWebSearchProvider(event.target.value as WebSearchProviderSetting)}
            disabled={!webSearchEnabled}
          >
            <option value="auto">Auto — deterministic per session</option>
            <option value="exa">Exa</option>
            <option value="parallel">Parallel</option>
          </select>
        </label>
        <p className="field-hint">
          Auto picks one provider per session and falls back to the other once if it
          fails. If both fail, clarification simply continues without web search.
        </p>

        <div className="dialog-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={runTest}
            disabled={testing || validationError !== null}
          >
            {testing ? "Testing…" : "Test connection"}
          </button>
          <div className="dialog-actions-right">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={validationError !== null}
              onClick={() =>
              onSave(
                provider === "mock"
                  ? {
                      provider,
                      model: model.trim() || "mock",
                      apiKey: "",
                      baseURL: undefined,
                      maxQuestions: resolvedCap,
                      thinkingMode: undefined,
                      reasoningEffort: undefined,
                      supportsImages: undefined,
                      webSearch,
                    }
                  : draft,
              )
              }
            >
              Save
            </button>
          </div>
        </div>

        {validationError && (
          <p className="field-error" role="alert">
            {validationError}
          </p>
        )}
        {testResult && (
          <p className={testResult.ok ? "field-ok" : "field-error"} role="status">
            {testResult.message}
          </p>
        )}
      </div>
    </div>
  );
}
