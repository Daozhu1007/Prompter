import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { decide, answer } from "../../src/next/assistant";
import { providerState, resolveConnection } from "../../src/next/connection";
import type { MoveContext, ProviderSettings } from "../../src/next/types";

/**
 * P0.6.1 §14 — deterministic call proof.
 *
 * Claim 1: with no in-app configuration, the product-runtime model invocation
 * count is 0 — even when the legacy discovery sources (env config file,
 * a `.live-config.tmp.json` file) exist on disk and are valid.
 *
 * Claim 2: after an explicit in-app connection, every model call resolves
 * ONLY from that explicit configuration (same provider/model/baseURL/key,
 * thinking off) — never from any other source.
 *
 * The model boundary (`generateText`) and the provider factory are mocked,
 * so no network request and no authorization header is ever produced; the
 * API key below is synthetic. Claim 1 is anchored in two ways: behaviorally
 * (zero invocations with the legacy files present) and statically (the
 * connection module contains no filesystem I/O to discover anything with).
 */
vi.mock("ai", () => ({
  generateText: vi.fn(),
}));
import { generateText } from "ai";

const resolveModelCalls: Record<string, unknown>[] = [];
vi.mock("../../src/lib/llm/provider", () => ({
  resolveModel: (config: Record<string, unknown>) => {
    resolveModelCalls.push(config);
    return { mocked: true };
  },
}));

const OWNER_STYLE: ProviderSettings = {
  enabled: true,
  provider: "openai-compatible",
  model: "glm-5.3-flash",
  apiKey: "synthetic-key-never-real",
  baseURL: "https://open.bigmodel.cn/api/coding/paas/v4",
};

function context(): MoveContext {
  return {
    input: "我明天有个quiz，想速通复习",
    goal: "",
    hasMaterial: false,
    hasInspection: false,
  };
}

const MOVE_JSON = JSON.stringify({
  understoodGoal: "速通复习",
  response: "把课件给我。",
  move: "request_material",
  materialRequest: { kind: "either", reason: "需要课件" },
});

describe("P0.6.1 explicit-connection call proof", () => {
  let root: string;
  let prevEnv: string | undefined;

  beforeEach(async () => {
    vi.mocked(generateText).mockReset();
    resolveModelCalls.length = 0;
    // Both legacy discovery sources exist and are VALID on disk while these
    // tests run: if the product runtime still had any hidden discovery,
    // they would resolve and these tests would fail.
    root = await fs.mkdtemp(path.join(os.tmpdir(), "p061-proof-"));
    await fs.writeFile(
      path.join(root, ".live-config.tmp.json"),
      JSON.stringify(OWNER_STYLE),
    );
    prevEnv = process.env.PROMPTER_NEXT_LLM_CONFIG;
    process.env.PROMPTER_NEXT_LLM_CONFIG = path.join(root, "env-llm.json");
    await fs.writeFile(
      process.env.PROMPTER_NEXT_LLM_CONFIG,
      JSON.stringify(OWNER_STYLE),
    );
  });

  afterEach(async () => {
    if (prevEnv === undefined) delete process.env.PROMPTER_NEXT_LLM_CONFIG;
    else process.env.PROMPTER_NEXT_LLM_CONFIG = prevEnv;
    await fs.rm(root, { recursive: true, force: true });
  });

  it("the connection module performs no filesystem or environment discovery", async () => {
    const src = await fs.readFile(
      path.resolve(__dirname, "../../src/next/connection.ts"),
      "utf8",
    );
    expect(src).not.toMatch(/node:fs|require\("fs"\)|from "fs"|readFile|readdir/);
    expect(src).not.toMatch(/process\.env/);
  });

  it("with no in-app configuration, product-runtime model invocation count is 0", async () => {
    expect(resolveConnection(null)).toEqual({ status: "none" });
    expect(providerState(null)).toEqual({ status: "none" });

    const decision = await decide(context(), null);
    expect(decision).toEqual({ status: "no-provider" });

    const advice = await answer(
      "帮我写一首关于连接测试的诗",
      { ...OWNER_STYLE, enabled: false },
    );
    expect(advice.text).toContain("没有连接 AI 服务");

    expect(vi.mocked(generateText)).not.toHaveBeenCalled();
    expect(resolveModelCalls).toHaveLength(0);
  });

  it("an incomplete explicit connection fails to none instead of half-calling", async () => {
    for (const broken of [
      { ...OWNER_STYLE, enabled: false },
      { ...OWNER_STYLE, apiKey: "" },
      { ...OWNER_STYLE, model: "  " },
      { ...OWNER_STYLE, baseURL: "" },
    ]) {
      expect(resolveConnection(broken).status).toBe("none");
      expect(await decide(context(), broken)).toEqual({
        status: "no-provider",
      });
    }
    expect(vi.mocked(generateText)).not.toHaveBeenCalled();
    expect(resolveModelCalls).toHaveLength(0);
  });

  it("after explicit configuration, calls resolve only from that config", async () => {
    vi.mocked(generateText).mockResolvedValue({ text: MOVE_JSON } as never);
    const decision = await decide(context(), OWNER_STYLE);
    expect(decision.status).toBe("ok");

    const advice = await answer("这个材料下一步怎么整理", OWNER_STYLE);
    expect(advice.text.length).toBeGreaterThan(0);

    expect(vi.mocked(generateText)).toHaveBeenCalledTimes(2);
    // Every model request was built from exactly the explicit connection —
    // same provider, endpoint, model id, key; thinking explicitly off.
    expect(resolveModelCalls).toHaveLength(2);
    for (const call of resolveModelCalls) {
      expect(call).toMatchObject({
        provider: "openai-compatible",
        model: "glm-5.3-flash",
        baseURL: "https://open.bigmodel.cn/api/coding/paas/v4",
        apiKey: "synthetic-key-never-real",
        thinkingMode: "off",
      });
    }
    // The resolved state names the explicit source and leaks nothing.
    expect(providerState(OWNER_STYLE)).toEqual({
      status: "ready",
      source: "user",
    });
    expect(JSON.stringify(advice)).not.toContain("synthetic-key-never-real");
  });

  it("after clearing, model calls stop with no fallback to any discovery source", async () => {
    vi.mocked(generateText).mockResolvedValue({ text: MOVE_JSON } as never);
    await decide(context(), OWNER_STYLE);
    const callsWhileConnected = vi.mocked(generateText).mock.calls.length;
    expect(callsWhileConnected).toBeGreaterThan(0);

    // 清除连接: the renderer drops its settings; the same legacy files are
    // still on disk (beforeEach created them), yet nothing may fire.
    const after = await decide(context(), null);
    expect(after).toEqual({ status: "no-provider" });
    const advice = await answer("再回答一个问题", { ...OWNER_STYLE, enabled: false });
    expect(advice.text).toContain("没有连接 AI 服务");
    expect(vi.mocked(generateText)).toHaveBeenCalledTimes(callsWhileConnected);
    expect(resolveModelCalls).toHaveLength(callsWhileConnected);
  });
});
