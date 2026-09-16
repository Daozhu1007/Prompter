import { describe, expect, it, vi, beforeEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  FIRST_MOVE_SYSTEM,
  FirstMoveShapeError,
  buildUserPayload,
  mockFirstMove,
  parseFirstMoveText,
  sanitizeMoveContext,
} from "../../src/next/first-move";
import {
  providerState,
  resolveConnection,
} from "../../src/next/connection";
import { decide } from "../../src/next/assistant";
import type { MoveContext, ProviderSettings } from "../../src/next/types";

vi.mock("ai", () => ({
  generateText: vi.fn(),
}));
import { generateText } from "ai";

const validConfig: ProviderSettings = {
  enabled: true,
  provider: "openai-compatible",
  model: "test-model",
  apiKey: "synthetic-key",
  baseURL: "https://example.test/v1",
};

function context(overrides: Partial<MoveContext> = {}): MoveContext {
  return {
    input: "我明天有个quiz，想速通复习",
    goal: "",
    hasMaterial: false,
    hasInspection: false,
    ...overrides,
  };
}

describe("first move decision shape", () => {
  it("parses strict JSON, tolerates fences, rejects wrong shapes", () => {
    const move = {
      understoodGoal: "速通复习",
      response: "懂了。",
      move: "request_material",
      materialRequest: { kind: "either", reason: "需要课件" },
    };
    expect(parseFirstMoveText(JSON.stringify(move)).move).toBe(
      "request_material",
    );
    expect(
      parseFirstMoveText("```json\n" + JSON.stringify(move) + "\n```"),
    ).toMatchObject({ move: "request_material" });
    expect(() =>
      parseFirstMoveText(JSON.stringify({ ...move, move: "launch_missiles" })),
    ).toThrow(FirstMoveShapeError);
    expect(() => parseFirstMoveText("sorry, I cannot")).toThrow(
      FirstMoveShapeError,
    );
    expect(() =>
      parseFirstMoveText(
        JSON.stringify({ ...move, response: "x".repeat(4001) }),
      ),
    ).toThrow(FirstMoveShapeError);
  });
  it("bounds the context before anything is sent", () => {
    expect(() => sanitizeMoveContext({ ...context({ input: "  " }) })).toThrow();
    expect(() =>
      sanitizeMoveContext(context({ input: "x".repeat(8001) })),
    ).toThrow();
    const bounded = sanitizeMoveContext(
      context({
        goal: "g".repeat(9000),
        recent: Array.from({ length: 9 }, (_, i) => ({
          role: "user" as const,
          text: "t".repeat(500) + i,
        })),
        materialCounts: {
          total: -1,
          read: 5,
          sealed: 0,
          unsupported: 0,
          deferred: 0,
        },
      }),
    );
    expect(bounded.goal).toHaveLength(8000);
    expect(bounded.recent).toHaveLength(6);
    expect(bounded.recent![0].text.length).toBeLessThanOrEqual(400);
    expect(bounded.materialCounts).toMatchObject({ total: 0, read: 5 });
    expect(buildUserPayload(context())).toContain("outputFormat");
  });
  it("keeps the no-provider state honest and separate from failures", async () => {
    expect(await decide(context(), null)).toEqual({
      status: "no-provider",
    });
    vi.mocked(generateText).mockRejectedValueOnce(new Error("offline"));
    const failed = await decide(context(), validConfig);
    expect(failed.status).toBe("provider-failed");
    if (failed.status === "provider-failed")
      expect(failed.message).toContain("还在");
    expect(providerState(null)).toEqual({ status: "none" });
  });
  it("the mock stand-in brain stays deterministic for the six moves", async () => {
    expect(mockFirstMove(context()).move).toBe("request_material");
    expect(mockFirstMove(context()).materialRequest?.suggestedLabel).toBe(
      "选择课程资料",
    );
    expect(
      mockFirstMove(context({ input: "这一坨文件我都忘了是干嘛的了" }))
        .materialRequest?.kind,
    ).toBe("folder");
    expect(
      mockFirstMove(context({ input: "这傻逼东西 AI 修了五遍还是坏的" }))
        .materialRequest?.kind,
    ).toBe("files");
    expect(
      mockFirstMove(context({ hasMaterial: true })).move,
    ).toBe("inspect_material");
    const correction = mockFirstMove(
      context({
        input: "不是，我现在只想知道今晚怎么安排时间",
        goal: "速通复习",
      }),
    );
    expect(correction.move).toBe("answer");
    expect(correction.understoodGoal).toContain("今晚怎么安排时间");
    expect(mockFirstMove(context({ input: "为什么天空是蓝的？" })).move).toBe(
      "answer",
    );
    const viaBridge = await decide(context(), null);
    expect(viaBridge.status).toBe("no-provider");
  });
});

describe("explicit connection is the only model source (P0.6.1)", () => {
  it("resolves ready only from an enabled, complete explicit connection", async () => {
    expect(resolveConnection(validConfig)).toEqual({
      status: "ready",
      config: expect.objectContaining({ model: "test-model" }),
      source: "user",
    });
    // Disabled, incomplete, or absent connections never resolve.
    expect(resolveConnection(null).status).toBe("none");
    expect(resolveConnection(undefined).status).toBe("none");
    expect(resolveConnection({ ...validConfig, enabled: false }).status).toBe(
      "none",
    );
    expect(resolveConnection({ ...validConfig, apiKey: "" }).status).toBe(
      "none",
    );
    expect(
      resolveConnection({ ...validConfig, baseURL: "  " }).status,
    ).toBe("none");
  });
  it("never discovers configuration from env files or repo dev-files", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "p061-connection-"));
    // Both legacy discovery sources exist and are valid — the product runtime
    // must ignore them completely (owner decision, P0.6.1 §0-§2).
    await fs.writeFile(
      path.join(root, ".live-config.tmp.json"),
      JSON.stringify(validConfig),
    );
    const envFile = path.join(root, "custom-llm.json");
    await fs.writeFile(envFile, JSON.stringify(validConfig));
    const prevEnv = process.env.PROMPTER_NEXT_LLM_CONFIG;
    process.env.PROMPTER_NEXT_LLM_CONFIG = envFile;
    try {
      expect(resolveConnection(null)).toEqual({ status: "none" });
      expect(providerState(null)).toEqual({ status: "none" });
      // The kill-switch is gone because there is nothing left to discover:
      // a disabled explicit connection also means no model, regardless of env.
      process.env.PROMPTER_NEXT_DISABLE_DEFAULT_LLM = undefined;
      expect(resolveConnection({ ...validConfig, enabled: false })).toEqual({
        status: "none",
      });
    } finally {
      if (prevEnv === undefined)
        delete process.env.PROMPTER_NEXT_LLM_CONFIG;
      else process.env.PROMPTER_NEXT_LLM_CONFIG = prevEnv;
      await fs.rm(root, { recursive: true, force: true });
    }
  });
  it("provider state names only the explicit source and never leaks values", () => {
    expect(providerState(validConfig)).toEqual({
      status: "ready",
      source: "user",
    });
    expect(JSON.stringify(providerState(validConfig))).not.toContain(
      "synthetic-key",
    );
  });
});

describe("decide() against the real model path", () => {
  beforeEach(() => vi.mocked(generateText).mockClear());
  it("retries once on a malformed shape, then succeeds", async () => {
    const mocked = vi.mocked(generateText);
    mocked.mockImplementationOnce(async () => ({
      text: "I think the user wants to study",
    }) as never);
    mocked.mockImplementationOnce(async () => ({
      text: JSON.stringify({
        understoodGoal: "速通复习",
        response: "把课件给我。",
        move: "request_material",
        materialRequest: { kind: "either", reason: "需要范围" },
      }),
    }) as never);
    const result = await decide(context(), validConfig);
    expect(result.status).toBe("ok");
    expect(mocked).toHaveBeenCalledTimes(2);
    const call = mocked.mock.calls.at(-1)![0];
    expect(call.maxRetries).toBe(0);
    expect(call.system).toContain(FIRST_MOVE_SYSTEM.slice(0, 40));
    expect(call.system).toContain("只输出一个符合约定的 JSON");
  });
  it("transport failures surface honestly with the goal preserved message", async () => {
    vi.mocked(generateText).mockRejectedValueOnce(new Error("ECONNREFUSED"));
    const result = await decide(context(), validConfig);
    expect(result.status).toBe("provider-failed");
    if (result.status === "provider-failed")
      expect(result.message).toContain("没有完成");
    expect(vi.mocked(generateText)).toHaveBeenCalledTimes(1);
  });
  it("never sends excerpts, paths or inventory in a first-move request", async () => {
    vi.mocked(generateText).mockResolvedValueOnce({
      text: JSON.stringify({
        understoodGoal: "g",
        response: "r",
        move: "answer",
      }),
    } as never);
    await decide(
      context({
        hasMaterial: true,
        hasInspection: true,
        materialCounts: {
          total: 7,
          read: 5,
          sealed: 1,
          unsupported: 1,
          deferred: 0,
        },
      }),
      validConfig,
    );
    const payload = vi.mocked(generateText).mock.calls.at(-1)![0]
      .prompt as string;
    expect(payload).not.toMatch(/[A-Z]:\\\\|excerpt|sealed-item-name/);
    expect(payload).toContain('"total":7');
    expect(payload).not.toContain("sk-");
  });
});

describe("P0.6 inspect_system move", () => {
  it("mock brain maps machine-state questions to bounded probes", () => {
    const ffmpeg = mockFirstMove({
      ...context(),
      input: "我电脑装了FFmpeg没有",
    });
    expect(ffmpeg.move).toBe("inspect_system");
    expect(ffmpeg.systemProbe?.tools).toEqual(["ffmpeg"]);
    const git = mockFirstMove({ ...context(), input: "我这电脑有 git 吗" });
    expect(git.move).toBe("inspect_system");
    expect(git.systemProbe?.tools).toEqual(["git"]);
    // Non-probe phrasing of the same tool stays a plain answer.
    expect(
      mockFirstMove({ ...context(), input: "FFmpeg 不就是转格式的吗" }).move,
    ).toBe("answer");
  });

  it("system prompt declares the new eyes and the closed probe list", () => {
    expect(FIRST_MOVE_SYSTEM).toContain("PDF / PPTX / DOCX");
    expect(FIRST_MOVE_SYSTEM).toContain("inspect_system");
    expect(FIRST_MOVE_SYSTEM).toContain("ffmpeg、ffprobe、git");
    expect(FIRST_MOVE_SYSTEM).not.toContain("六种开场");
  });

  it("shape-retry message path still enforces systemProbe presence", async () => {
    // First call returns inspect_system without systemProbe → shape error;
    // second (repair) call adds it and must parse.
    vi.mocked(generateText)
      .mockImplementationOnce(async () => ({
        text: JSON.stringify({
          understoodGoal: "确认 ffmpeg",
          response: "我查一下。",
          move: "inspect_system",
        }),
      }) as never)
      .mockImplementationOnce(async () => ({
        text: JSON.stringify({
          understoodGoal: "确认 ffmpeg",
          response: "我查一下。",
          move: "inspect_system",
          systemProbe: { tools: ["ffmpeg"] },
        }),
      }) as never);
    const result = await decide(context({ input: "我电脑装了FFmpeg没有" }), validConfig);
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.move.move).toBe("inspect_system");
    expect(result.move.systemProbe?.tools).toEqual(["ffmpeg"]);
    expect(vi.mocked(generateText).mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});
