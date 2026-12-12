import test from "node:test";
import assert from "node:assert/strict";

import type { ModelsFile } from "../src/config.ts";
import {
  DEFAULT_CONTEXT_WINDOW,
  DEFAULT_MAX_TOKENS,
  addOrUpdateModel,
  apiForProtocol,
  listModelEntries,
  normalizeModel,
  protocolForApi,
} from "../src/providers.ts";

test("protocols map to the Pi api identifiers", () => {
  assert.equal(apiForProtocol("chat-completions"), "openai-completions");
  assert.equal(apiForProtocol("responses"), "openai-responses");
  assert.equal(apiForProtocol("anthropic"), "anthropic-messages");
  assert.equal(protocolForApi("openai-completions"), "chat-completions");
  assert.equal(protocolForApi("openai-responses"), "responses");
  assert.equal(protocolForApi("anthropic-messages"), "anthropic");
});

test("normalizeModel fills contextWindow and maxTokens", () => {
  const model = normalizeModel({ id: "m" });
  assert.equal(model.contextWindow, DEFAULT_CONTEXT_WINDOW);
  assert.equal(model.maxTokens, DEFAULT_MAX_TOKENS);
  assert.deepEqual(model.input, ["text"]);
  assert.equal(model.name, "m");
});

test("addOrUpdateModel keeps existing provider fields and adds a model", () => {
  const models: ModelsFile = {
    providers: {
      openkodo: {
        name: "OpenKodo",
        baseUrl: "https://api.openkodo.dev/v1",
        api: "openai-completions",
        apiKey: "old",
        compat: { supportsDeveloperRole: false },
        models: [{ id: "a", name: "A", thinkingLevelMap: { high: "high" } }],
      },
    },
  };
  const result = addOrUpdateModel(models, {
    protocol: "chat-completions",
    baseUrl: "https://api.openkodo.dev/v1/",
    apiKey: "new",
    modelId: "b",
  });
  assert.equal(result.providerId, "openkodo");
  assert.equal(result.provider.apiKey, "new");
  assert.deepEqual(result.provider.compat, { supportsDeveloperRole: false });
  assert.equal(result.provider.models.length, 2);
  assert.equal(result.provider.models[0]!.thinkingLevelMap?.high, "high");
  assert.equal(result.provider.models[1]!.contextWindow, DEFAULT_CONTEXT_WINDOW);
});

test("listModelEntries exposes every provider/model", () => {
  const entries = listModelEntries({
    providers: {
      a: { baseUrl: "x", api: "openai-completions", models: [{ id: "m1" }, { id: "m2" }] },
      b: { baseUrl: "y", api: "anthropic-messages", models: [{ id: "m3" }] },
    },
  });
  assert.deepEqual(entries.map((entry) => entry.key).sort(), ["a/m1", "a/m2", "b/m3"]);
});

test("reusing a provider keeps its key and rejects a different endpoint or API", () => {
  const input = {
    protocol: "chat-completions" as const, providerId: "office", baseUrl: "https://proxy.example/v1",
    apiKey: "first", modelId: "one",
  };
  const { models } = addOrUpdateModel({ providers: {} }, input);
  const next = { ...input, apiKey: "", modelId: "two" };
  assert.equal(addOrUpdateModel(models, next).provider.apiKey, "first");
  assert.throws(() => addOrUpdateModel(models, { ...next, baseUrl: "https://other.example" }));
  assert.throws(() => addOrUpdateModel(models, { ...next, protocol: "responses" }));
});
