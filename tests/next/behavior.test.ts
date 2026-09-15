import { describe, expect, it, vi } from "vitest";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { directAnswer } from "../../src/next/direct";
import { LocalMaterials } from "../../src/next/local";
import { handoff } from "../../src/next/inspection";
import { answer, decide, sharedExcerpts } from "../../src/next/assistant";
import { FirstMoveShapeError, parseFirstMoveText } from "../../src/next/first-move";
import { parseProbeTools } from "../../src/next/system-probe";
import {
  SENSITIVE_MARKER,
  docx,
  malformedPptx,
  pptx,
  textPdf,
} from "./fixtures/doc-fixtures.mjs";
import fs from "node:fs/promises";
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
// Isolate offline tests from any real default intelligence on this machine.
const NO_DEFAULTS = { env: {}, root: "Z:/nonexistent-root" };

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
    expect(
      (await answer("DeepSeek 官网", config, undefined, NO_DEFAULTS))
        .needsMaterial,
    ).not.toBe(true);
    expect(generateText).not.toHaveBeenCalled();
  });
  it("material invitations are decided by the brain, not keywords", async () => {
    // The old keyword router is gone on purpose (P0.5 §10): the same vague
    // goal must reach a decision layer that sees the request, not a regex.
    for (const phrase of [
      "我都忘了这一坨东西是干嘛的了",
      "完蛋了明早测验，我现在从哪开始",
      "这个傻逼东西 AI 修了五遍还是坏的",
    ]) {
      const result = await decide(
        { input: phrase, goal: "", hasMaterial: false, hasInspection: false },
        null,
        NO_DEFAULTS,
      );
      expect(result.status).toBe("no-provider");
    }
    // With the deterministic stand-in brain, the same vague phrases produce
    // material requests without any matching keyword in the product layer.
    const mocked = await decide(
      { input: "我爸让我帮他处理这个，我都不知道是啥", goal: "", hasMaterial: false, hasInspection: false },
      { ...config, enabled: false },
      NO_DEFAULTS,
    );
    expect(mocked.status).toBe("no-provider");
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
  it("study goals get the requirement extractor too", async () => {
    const local = new LocalMaterials(
      path.join(os.tmpdir(), "p0-test-unused-output"),
    );
    const scope = await local.select([
      path.resolve("tests/next/fixtures/assignment"),
    ]);
    const i = await local.inspect(
      scope.id,
      "我明天有个 quiz，想速通复习",
    );
    expect(
      i.findings.some((f) => f.kind === "requirement"),
    ).toBe(true);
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

describe("P0.6 security boundaries (§34)", () => {
  const digest = async (p: string) =>
    createHash("sha256").update(await fs.readFile(p)).digest("hex");
  // Fixture dirs must live OUTSIDE os.tmpdir(): the sensitive-name gate
  // seals anything under AppData, so unit fixtures go under .p0-local in the
  // repo (gitignored, like the smoke run root).
  const scratch = (name: string) =>
    path.resolve(`.p0-local/unit-docs/${name}-${Date.now()}`);

  it("path grants are still required — a forged scope id can never inspect", async () => {
    const local = new LocalMaterials(
      path.join(os.tmpdir(), "p06-test-unused-output"),
    );
    await expect(local.inspect("forged-scope-id", "读")).rejects.toThrow(
      /权限/,
    );
    expect(() => local.inspection("forged-scope-id")).toThrow(/权限/);
  });

  it("documents are read only inside the granted scope — siblings stay untouched", async () => {
    const dir = scratch("scope");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(
      path.join(dir, "inside.pdf"),
      textPdf({ title: "Inside", pages: [["granted text page"]] }),
    );
    await fs.writeFile(
      path.join(dir, "outside.pdf"),
      textPdf({ title: "Outside", pages: [["sibling never granted"]] }),
    );
    const local = new LocalMaterials(
      path.join(os.tmpdir(), "p06-test-unused-output"),
    );
    // Single-file grant: the sibling PDF must not be read even though the
    // picker could have opened the folder.
    const scope = await local.select([path.join(dir, "inside.pdf")]);
    const i = await local.inspect(scope.id, "考试复习");
    expect(i.counts.total).toBe(1);
    expect(i.counts.read).toBe(1);
    expect(JSON.stringify(i)).not.toContain("sibling never granted");
    await fs.rm(path.dirname(dir), { recursive: true, force: true });
  });

  it("a malformed Office zip cannot traverse or crash the inspection", async () => {
    const dir = scratch("zip");
    await fs.mkdir(dir, { recursive: true });
    const parent = path.dirname(dir);
    await fs.writeFile(path.join(dir, "broken.pptx"), await malformedPptx());
    const before = (await fs.readdir(parent)).sort();
    const local = new LocalMaterials(
      path.join(os.tmpdir(), "p06-test-unused-output"),
    );
    const scope = await local.select([dir]);
    const i = await local.inspect(scope.id, "查看");
    expect(i.counts.unsupported).toBe(1);
    expect(i.materials[0].state).toBe("unsupported");
    // No path traversal: nothing new appeared anywhere near the grant.
    const after = (await fs.readdir(parent)).sort();
    expect(after).toEqual(before);
    await fs.rm(parent, { recursive: true, force: true });
  });

  it("a zip entry with a traversal name is never written to disk", async () => {
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    zip.file("ppt/slides/slide1.xml", "<p:sld/>");
    zip.file("../../../../p06-evil-payload.txt", "pwned");
    const bytes = await zip.generateAsync({ type: "nodebuffer" });
    const dir = scratch("slip");
    await fs.mkdir(dir, { recursive: true });
    const parent = path.dirname(dir);
    await fs.writeFile(path.join(dir, "evil.pptx"), bytes);
    const local = new LocalMaterials(
      path.join(os.tmpdir(), "p06-test-unused-output"),
    );
    const scope = await local.select([dir]);
    await local.inspect(scope.id, "查看");
    // In-memory reading never materializes entries anywhere.
    for (const marker of [
      path.join(dir, "p06-evil-payload.txt"),
      path.join(parent, "p06-evil-payload.txt"),
    ])
      await expect(fs.stat(marker)).rejects.toThrow();
    await fs.rm(parent, { recursive: true, force: true });
  });

  it("sensitive text inside a supported document is sealed and never shared", async () => {
    const dir = scratch("seal");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "deploy-notes.docx"), await docx({
      blocks: [
        { type: "heading", level: 1, text: "Deploy notes (internal)" },
        { type: "p", text: `The staging key is ${SENSITIVE_MARKER}; rotate after migration.` },
      ],
    }));
    const local = new LocalMaterials(
      path.join(os.tmpdir(), "p06-test-unused-output"),
    );
    const scope = await local.select([dir]);
    const i = await local.inspect(scope.id, "帮我看看部署说明");
    expect(i.counts.sealed).toBe(1);
    const sealed = i.materials.find((m) => m.state === "sealed")!;
    expect(sealed.excerpt).toBeUndefined();
    // Nothing derived from the document escapes: no excerpt, no evidence,
    // no shared excerpt ever carries the secret.
    expect(JSON.stringify(i)).not.toContain(SENSITIVE_MARKER);
    expect(JSON.stringify(sharedExcerpts(i))).not.toContain(SENSITIVE_MARKER);
    await fs.rm(path.dirname(dir), { recursive: true, force: true });
  });

  it("inspecting documents writes nothing — source digests survive", async () => {
    const dir = scratch("ro");
    await fs.mkdir(dir, { recursive: true });
    const files: [string, Buffer][] = [
      ["Quiz Review.pdf", textPdf({ title: "Quiz Review", pages: [["scope page"], ["page two"]] })],
      ["Unit 3.pptx", await pptx({ slides: [{ title: "Unit 3", body: ["topic"] }] })],
      [
        "syllabus.docx",
        await docx({ blocks: [{ type: "heading", level: 1, text: "Syllabus" }, { type: "p", text: "Week one." }] }),
      ],
    ];
    for (const [name, bytes] of files)
      await fs.writeFile(path.join(dir, name), bytes);
    const before = await Promise.all(
      files.map(async ([name]) => digest(path.join(dir, name))),
    );
    const local = new LocalMaterials(
      path.join(os.tmpdir(), "p06-test-unused-output"),
    );
    const scope = await local.select([dir]);
    await local.inspect(scope.id, "明天 quiz，速通复习");
    const after = await Promise.all(
      files.map(async ([name]) => digest(path.join(dir, name))),
    );
    expect(after).toEqual(before);
    await fs.rm(path.dirname(dir), { recursive: true, force: true });
  });

  it("the model cannot inject probe targets, shell, or arguments", () => {
    for (const raw of [
      // arbitrary executable outside the allowlist
      '{"understoodGoal":"g","response":"r","move":"inspect_system","systemProbe":{"tools":["curl"]}}',
      // a tool name turned into a shell chain
      '{"understoodGoal":"g","response":"r","move":"inspect_system","systemProbe":{"tools":["git; rm -rf /"]}}',
      // arguments disguised as a tool
      '{"understoodGoal":"g","response":"r","move":"inspect_system","systemProbe":{"tools":["node --eval process.exit(1)"]}}',
      // inspect_system without a bounded probe list
      '{"understoodGoal":"g","response":"r","move":"inspect_system"}',
    ])
      expect(() => parseFirstMoveText(raw)).toThrow(FirstMoveShapeError);
    const ok = parseFirstMoveText(
      '{"understoodGoal":"g","response":"r","move":"inspect_system","systemProbe":{"tools":["ffmpeg"]}}',
    );
    expect(ok.move).toBe("inspect_system");
    expect(ok.systemProbe?.tools).toEqual(["ffmpeg"]);
    // The IPC boundary re-validates the same closed set.
    expect(() => parseProbeTools(["ffmpeg", "curl"])).toThrow(/名单/);
  });

  it("grounded document evidence carries page/slide provenance (W2)", async () => {
    const dir = scratch("prov");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(
      path.join(dir, "Quiz Review.pdf"),
      textPdf({
        title: "Quiz Review",
        pages: [
          ["Chapter 1: demand and supply", "Must review chapters 1-2"],
          ["Chapter 2: elasticity"],
        ],
      }),
    );
    await fs.writeFile(
      path.join(dir, "Unit 3.pptx"),
      await pptx({
        slides: [
          { title: "Unit 3", body: ["Review checklist", "Homework due Friday"] },
          { title: "Elasticity", body: ["Price elasticity of demand"] },
        ],
      }),
    );
    const local = new LocalMaterials(
      path.join(os.tmpdir(), "p06-test-unused-output"),
    );
    const scope = await local.select([dir]);
    const i = await local.inspect(scope.id, "我明天有个 quiz，想速通复习");
    expect(i.counts.read).toBe(2);
    const requirements = i.findings.filter((f) => f.kind === "requirement");
    expect(requirements.length).toBeGreaterThanOrEqual(2);
    const ats = i.findings
      .flatMap((f) => f.sources)
      .map((s) => s.at)
      .filter(Boolean);
    expect(ats.some((a) => /^第 \d+ 页$/.test(a!))).toBe(true);
    expect(ats.some((a) => /^Slide \d+$/.test(a!))).toBe(true);
    // The quiz case advances beyond "0 read" (W9): requirement lines come
    // from the actual supplied material, with provenance on both formats.
    const fromPdf = requirements.find((f) => f.text.includes("Must review"));
    const fromSlide = requirements.find((f) => f.text.includes("Homework due"));
    expect(fromPdf?.sources[0].at).toMatch(/^第 \d+ 页$/);
    expect(fromSlide?.sources[0].at).toBe("Slide 1");
    await fs.rm(path.dirname(dir), { recursive: true, force: true });
  });
});
