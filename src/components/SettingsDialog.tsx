"use client";

import { useState } from "react";
import { resolveQuestionCap } from "@/lib/config";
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
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const resolvedCap = maxQuestions === "unlimited" ? ("unlimited" as const) : Number(maxQuestions);

  const draft: LlmConfig = {
    provider,
    model: model.trim(),
    apiKey: apiKey.trim(),
    baseURL: baseURL.trim() ? baseURL.trim() : undefined,
    maxQuestions: resolvedCap,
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
          Safety cap — completeness-driven termination still applies. Unlimited removes the cap
          but keeps the stall breaker.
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
                    ? { provider, model: model.trim() || "mock", apiKey: "", baseURL: undefined, maxQuestions: resolvedCap }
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
