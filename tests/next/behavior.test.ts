import { describe, expect, it, vi } from "vitest";
import path from "node:path";
import os from "node:os";
import { directAnswer, materialInvitation } from "../../src/next/direct";
import { LocalMaterials } from "../../src/next/local";
import { handoff } from "../../src/next/inspection";
import { answer, sharedExcerpts } from "../../src/next/assistant";
vi.mock("ai", () => ({
  generateText: vi.fn().mockResolvedValue({ text: "A bounded suggestion" }),
}));
import { generateText } from "ai";
const config = {
  enabled: false,
  provider: "openai-compatible" as const,
  model: "test",
  apiKey: "synthetic-test-key",
  baseURL: "https://example.test/v1",
};

describe("one shell, different behavior", () => {
  it("D answers instantly with no model call, scope, question or artifact", async () => {
    expect(directAnswer("DeepSeek 官网")?.link?.url).toBe(
      "https://www.deepseek.com/",
    );
    expect(directAnswer("PDF 和 Word 有什么区别？")?.text).toContain(
      "Word 适合写作",
    );
    expect(directAnswer("这个报错是什么意思？")).toBeNull();
    expect(
      directAnswer("Cannot read properties of undefined (reading 'map')")?.text,
    ).toContain("根因");
    expect((await answer("DeepSeek 官网", config)).needsMaterial).not.toBe(
      true,
    );
    expect(generateText).not.toHaveBeenCalled();
  });
  it("B/C invite material without a workflow or claiming execution", () => {
    expect(materialInvitation("AI 做的东西坏了")?.text).toContain("不能运行");
    expect(
      materialInvitation("周五要交，老师的东西都在这里")?.needsMaterial,
    ).toBe(true);
  });
  it("B reads the actual error, preserves hypothesis status and makes an honest handoff", async () => {
    const local = new LocalMaterials(
      path.join(os.tmpdir(), "p0-test-unused-output"),
    );
    const scope = await local.select([
      path.resolve("tests/next/fixtures/project"),
    ]);
    const i = await local.inspect(scope.id, "AI 做的东西坏了，帮我修复");
    expect(
      i.findings.some(
        (f) => f.state === "observed" && f.text.includes("TypeError"),
      ),
    ).toBe(true);
    expect(
      i.findings.some(
        (f) => f.state === "unknown" && f.text.includes("没有运行"),
      ),
    ).toBe(true);
    expect(i.proposals).toHaveLength(0);
    expect(handoff(i, "修复项目")).toContain(
      "没有运行项目、修改源码或完成提交",
    );
  });
  it("C cites requirements, retains real AI permission, and does not invent a deadline", async () => {
    const local = new LocalMaterials(
      path.join(os.tmpdir(), "p0-test-unused-output"),
    );
    const scope = await local.select([
      path.resolve("tests/next/fixtures/assignment"),
    ]);
    const i = await local.inspect(scope.id, "这个周五要交，老师的东西都在这里");
    expect(
      i.findings.some(
        (f) => f.state === "observed" && f.text.includes("2026-09-18 17:00"),
      ),
    ).toBe(true);
    expect(
      i.findings.find((f) => f.text.includes("2026-09-18"))?.sources[0].line,
    ).toBe(3);
    expect(
      i.findings.some(
        (f) => f.state === "observed" && f.text.includes("允许使用 AI"),
      ),
    ).toBe(true);
    expect(i.proposals).toHaveLength(0);
    expect(handoff(i, "作业")).toContain("以原文规则和用户授权为准");
  });
  it("external processing excludes sealed, unsupported and absolute paths; model cannot issue actions", async () => {
    const local = new LocalMaterials(
      path.join(os.tmpdir(), "p0-test-unused-output"),
    );
    const scope = await local.select([
      path.resolve("tests/next/fixtures/mess"),
    ]);
    const i = await local.inspect(scope.id, "查看");
    const excerpts = sharedExcerpts(i);
    expect(excerpts).toHaveLength(5);
    expect(JSON.stringify(excerpts)).not.toContain("recovery-notes");
    expect(JSON.stringify(excerpts)).not.toContain("unknown.bin");
    expect(JSON.stringify(excerpts)).not.toContain(scope.roots[0]);
    await answer("继续", { ...config, enabled: true }, i);
    const call = vi.mocked(generateText).mock.calls.at(-1)![0];
    expect(call).toMatchObject({ maxRetries: 0, maxOutputTokens: 1200 });
    expect(call).not.toHaveProperty("tools");
    expect(call.system).toContain("不得声称已执行");
    expect(call.prompt).not.toContain("recovery-notes");
  });
});
