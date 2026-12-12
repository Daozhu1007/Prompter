import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  detectLanguage,
  loadConfig,
  loadModels,
  mergeModels,
  migrateLegacyModels,
  modelsPath,
  prompterHome,
  savePreferences,
} from "../src/config.ts";
import { ensureWorkspace } from "../src/workspace.ts";

function withEnv<T>(values: Record<string, string | undefined>, run: () => T): T {
  const previous: Record<string, string | undefined> = {};
  for (const key of Object.keys(values)) {
    previous[key] = process.env[key];
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key]!;
  }
  try {
    return run();
  } finally {
    for (const key of Object.keys(previous)) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key]!;
    }
  }
}

test("detectLanguage follows the preference or the system locale", () => {
  assert.equal(detectLanguage("zh"), "zh");
  assert.equal(detectLanguage("en"), "en");
  assert.ok(["zh", "en"].includes(detectLanguage("auto")));
});

test("mergeModels preserves every provider field", () => {
  const merged = mergeModels({
    providers: {
      openkodo: {
        name: "OpenKodo",
        baseUrl: "https://api.openkodo.dev/v1",
        api: "openai-completions",
        apiKey: "k",
        compat: { supportsReasoningEffort: true },
        models: [
          {
            id: "m",
            name: "M",
            contextWindow: 1000,
            maxTokens: 100,
            thinkingLevelMap: { high: "high" },
            compat: { thinkingFormat: "openai" },
          },
        ],
      },
    },
  });
  const provider = merged.providers.openkodo!;
  assert.equal(provider.api, "openai-completions");
  assert.deepEqual(provider.compat, { supportsReasoningEffort: true });
  assert.deepEqual(provider.models[0]!.thinkingLevelMap, { high: "high" });
});

test("migrateLegacyModels preserves all providers and models", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-home-"));
  const app = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-app-"));
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-ws-"));
  ensureWorkspace(workspace);
  fs.mkdirSync(path.join(app, "agent"), { recursive: true });
  fs.writeFileSync(
    path.join(app, "agent", "models.json"),
    JSON.stringify({
      providers: {
        openkodo: {
          name: "OpenKodo",
          baseUrl: "https://api.openkodo.dev/v1",
          api: "openai-completions",
          apiKey: "test-key",
          compat: { supportsDeveloperRole: false },
          models: [
            { id: "a", name: "A", contextWindow: 1000, maxTokens: 100, thinkingLevelMap: { high: "high" } },
            { id: "b", name: "B", contextWindow: 2000, maxTokens: 200 },
          ],
        },
        other: {
          name: "Other",
          baseUrl: "https://other.example/v1",
          api: "anthropic-messages",
          apiKey: "other-key",
          models: [{ id: "c", name: "C" }],
        },
      },
    }),
    "utf8",
  );

  withEnv({ PROMPTER_HOME: home, PROMPTER_APP_ROOT: app }, () => {
    assert.equal(prompterHome(), home);
    assert.equal(migrateLegacyModels(workspace), true);
    const models = loadModels();
    assert.deepEqual(Object.keys(models.providers).sort(), ["openkodo", "other"]);
    assert.equal(models.providers.openkodo!.models.length, 2);
    assert.deepEqual(models.providers.openkodo!.models[0]!.thinkingLevelMap, { high: "high" });
    assert.equal(models.providers.other!.api, "anthropic-messages");

    const config = loadConfig(workspace);
    assert.equal(config.model, "openkodo/a");
    assert.ok(fs.existsSync(modelsPath()));
  });
});

test("savePreferences writes the global config and loadConfig merges the workspace", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-home-"));
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-ws-"));
  ensureWorkspace(workspace);
  withEnv({ PROMPTER_HOME: home }, () => {
    savePreferences({ providerId: "p", modelId: "m", language: "en" });
    fs.writeFileSync(
      path.join(workspace, ".prompter", "config.json"),
      JSON.stringify({ language: "zh" }),
      "utf8",
    );
    const config = loadConfig(workspace);
    assert.equal(config.model, "p/m");
    assert.equal(config.language, "zh");
  });
});
