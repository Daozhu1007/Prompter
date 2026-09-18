import { describe, expect, it, vi, beforeEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  GoalStore,
  summarizeOutcome,
} from "../../src/next/steward/store";
import {
  STEWARD_SYSTEM,
  StewardShapeError,
  mockStewardDecision,
  parseStewardDecision,
  sanitizeOutcome,
} from "../../src/next/steward/steward";
import {
  MAX_EPISODE_MOVES,
  type GoalMoveOutcome,
  type GoalPublicState,
  type StewardDecision,
} from "../../src/next/steward/types";
import type { ProviderSettings } from "../../src/next/types";

vi.mock("ai", () => ({
  generateText: vi.fn(),
}));
import { generateText } from "ai";

const settings: ProviderSettings = {
  enabled: true,
  provider: "openai-compatible",
  model: "test-model",
  apiKey: "synthetic-key",
  baseURL: "https://example.test/v1",
};
// The mock provider is a dev/demo brain; it never appears in the product
// settings type, so it is seeded exactly like the delegation tests and the
// smoke harness do.
const mockSettings = {
  enabled: true,
  provider: "mock",
  model: "mock-brain",
  apiKey: "mock-local-only",
} as unknown as ProviderSettings;

async function store(): Promise<GoalStore> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "gs0-goal-"));
  return new GoalStore(dir);
}

function stewardDecision(overrides: Partial<StewardDecision>): StewardDecision {
  return {
    workingUnderstanding: "把 FluentMai 做得更好",
    unknowns: [],
    move: "answer",
    response: "看完了，现在的状况是……",
    nextStep: "决定下一步方向",
    ...overrides,
  };
}

/** Drive decideSteward with a scripted model decision. */
function scriptModel(decision: unknown) {
  (generateText as ReturnType<typeof vi.fn>).mockResolvedValue({
    text: JSON.stringify(decision),
  });
}

const delegationDone: GoalMoveOutcome = {
  kind: "delegation",
  stage: "done",
  outcome: "checked",
  reviewSummary: "项目现状已经摸清，最硬的证据指向发布合规缺口。",
  counts: { strong: 4, weak: 2, speculative: 1 },
  missedAreas: ["依赖目录"],
  workerMisunderstood: false,
  error: null,
};

beforeEach(() => {
  (generateText as ReturnType<typeof vi.fn>).mockReset();
});

describe("GS-0 goal stewardship kernel", () => {
  it("§2/§16: a finished worker run does not complete the goal — stewardship reviews against the original goal and continues", async () => {
    const s = await store();
    s.begin("我想把 FluentMai 做得更好。");
    scriptModel(
      stewardDecision({
        move: "answer",
        response: "执行者摸清了现状；这只是调查这一步，目标还没到终点。",
        nextStep: "把最硬的发现变成下一步方向",
      }),
    );
    const res = await import("../../src/next/steward/steward").then((m) =>
      m.decideSteward(s, settings, delegationDone, {
        newEpisode: false,
        materialAttached: false,
      }),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.decision.move).toBe("answer");
    // The goal is NOT complete: parked with a visible next step (§3/§19).
    expect(res.state.status).toBe("progressing");
    expect(res.state.parked).toBe(true);
    expect(res.state.nextStep).toContain("下一步方向");
    expect(generateText).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(
      (generateText as ReturnType<typeof vi.fn>).mock.calls[0][0].prompt,
    );
    expect(payload.originalGoal).toBe("我想把 FluentMai 做得更好。");
    expect(payload.outcome.reviewSummary).toContain("发布合规缺口");
    // The raw worker report never crosses into stewardship.
    expect(JSON.stringify(payload)).not.toContain("## 现状概述");
  });

  it("§6: a steward that tries to ask about a WORLD-owned unknown is mechanically refused — the ask degrades to an answer", async () => {
    const s = await store();
    s.begin("帮我更新 DeepSeek Harness");
    scriptModel(
      stewardDecision({
        move: "ask_human",
        response: "它装在哪里？",
        nextStep: "拿到位置后继续",
        unknowns: [
          {
            description: "DeepSeek Harness 的安装位置与更新方式",
            ownership: "world",
            importance: "blocking",
          },
        ],
        humanQuestion: {
          question: "DeepSeek Harness 装在哪个目录？",
          unknown: {
            description: "DeepSeek Harness 的安装位置与更新方式",
            importance: "blocking",
          },
        },
      }),
    );
    const m = await import("../../src/next/steward/steward");
    const res = await m.decideSteward(s, settings, { kind: "continuation" }, {
      newEpisode: true,
      materialAttached: false,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.decision.move).toBe("answer");
    expect(res.state.status).not.toBe("needs_human");
    expect(res.state.pendingQuestion).toBeNull();
    const guardEntry = res.state.moveLog.find((e) => e.via === "guard");
    expect(guardEntry?.guardNote).toContain("世界可知");
  });

  it("§7: a genuinely human-owned blocking unknown MAY ask; the reply re-opens the loop", async () => {
    const s = await store();
    s.begin("帮我做一个舞萌的谱面播放器");
    scriptModel(
      stewardDecision({
        move: "ask_human",
        response: "这里有一个只有你能定的问题。",
        nextStep: "按你的选择继续",
        unknowns: [
          {
            description: "自动播放还是研究用查看器",
            ownership: "human",
            importance: "blocking",
          },
        ],
        humanQuestion: {
          question: "你脑子里的播放器更接近哪一种？",
          unknown: { description: "自动播放还是研究用查看器", importance: "blocking" },
        },
      }),
    );
    const m = await import("../../src/next/steward/steward");
    const res = await m.decideSteward(s, settings, { kind: "continuation" }, {
      newEpisode: true,
      materialAttached: false,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.decision.move).toBe("ask_human");
    expect(res.state.status).toBe("needs_human");
    expect(res.state.pendingQuestion).toContain("播放器");

    // The owner answers; the ask clears and the goal re-opens (new episode).
    scriptModel(
      stewardDecision({
        move: "answer",
        response: "按「先做最容易看到效果的一版」走。",
        nextStep: "准备第一版的方向",
      }),
    );
    const res2 = await m.decideSteward(
      s,
      settings,
      { kind: "human_reply", text: "C，你先做最容易看到效果的一版" },
      { newEpisode: true, materialAttached: false },
    );
    expect(res2.ok).toBe(true);
    if (!res2.ok) return;
    expect(res2.state.status).toBe("progressing");
    expect(res2.state.pendingQuestion).toBeNull();
    expect(res2.state.originalGoal).toBe("帮我做一个舞萌的谱面播放器");
  });

  it("§6: a MINOR (defaultable) unknown never reaches the owner as a question", async () => {
    const s = await store();
    s.begin("整理这批文件");
    scriptModel(
      stewardDecision({
        move: "ask_human",
        response: "内部文件夹想叫什么名字？",
        nextStep: "按名字继续",
        unknowns: [
          {
            description: "内部归档文件夹的命名",
            ownership: "defaultable",
            importance: "minor",
          },
        ],
        humanQuestion: {
          question: "归档文件夹想叫什么名字？",
          unknown: { description: "内部归档文件夹的命名", importance: "minor" },
        },
      }),
    );
    const m = await import("../../src/next/steward/steward");
    const res = await m.decideSteward(s, settings, { kind: "continuation" }, {
      newEpisode: true,
      materialAttached: false,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.decision.move).toBe("answer");
    expect(res.state.status).not.toBe("needs_human");
  });

  it("§15: an evidence outcome feeds back into the goal loop and leaves a bounded trail", async () => {
    const s = await store();
    s.begin("明天有门课要考，想速通复习");
    scriptModel(
      stewardDecision({
        move: "ask_human",
        response: "范围已经能看出来了，但优先级取决于你。",
        nextStep: "按你定的优先级出计划",
        unknowns: [
          {
            description: "先保大分还是先保易拿分",
            ownership: "human",
            importance: "material",
          },
        ],
        humanQuestion: {
          question: "先保大分还是先保易拿分的部分？",
          unknown: { description: "先保大分还是先保易拿分", importance: "material" },
        },
      }),
    );
    const m = await import("../../src/next/steward/steward");
    const outcome: GoalMoveOutcome = {
      kind: "inspect_material",
      counts: { total: 7, read: 3, sealed: 1, unsupported: 1, deferred: 2 },
      findings: ["Quiz 覆盖第 1-3 章", "周五截止"],
      limitations: ["扫描版没有读"],
    };
    const res = await m.decideSteward(s, settings, outcome, {
      newEpisode: true,
      materialAttached: true,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const payload = JSON.parse(
      (generateText as ReturnType<typeof vi.fn>).mock.calls[0][0].prompt,
    );
    expect(payload.outcome.findings).toEqual([
      "Quiz 覆盖第 1-3 章",
      "周五截止",
    ]);
    expect(payload.lastOutcome).toContain("读出 3 份");
    expect(res.state.status).toBe("needs_human");
    expect(res.state.episodeMoves).toBe(1);
  });

  it("§21: the episode budget parks the loop after MAX_EPISODE_MOVES steward transitions — never an unbounded autonomous loop", async () => {
    const s = await store();
    s.begin("继续推进这件事");
    const m = await import("../../src/next/steward/steward");
    for (let i = 0; i < MAX_EPISODE_MOVES; i++) {
      scriptModel(
        stewardDecision({
          move: "inspect_system",
          systemProbe: { tools: ["git"] },
          response: "我再查一下本机状态。",
          nextStep: "查完告诉你",
        }),
      );
      const res = await m.decideSteward(
        s,
        settings,
        { kind: "continuation" },
        { newEpisode: i === 0, materialAttached: false },
      );
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      if (i < MAX_EPISODE_MOVES - 1) expect(res.state.parked).toBe(false);
    }
    const parkedState = s.current()!;
    expect(parkedState.episodeMoves).toBe(MAX_EPISODE_MOVES);
    expect(parkedState.parked).toBe(true);
    // Explicit continuation resets the budget; the goal does not die (§21).
    scriptModel(
      stewardDecision({
        move: "complete",
        response: "能定的都定了。",
        nextStep: "完成",
        completionNote: "本机状态已确认，目标范围内没有遗留。",
      }),
    );
    const res = await m.decideSteward(s, settings, { kind: "continuation" }, {
      newEpisode: true,
      materialAttached: false,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.parked).toBe(false);
    expect(res.state.status).toBe("complete");
    expect(res.state.completionNote).toContain("没有遗留");
  });

  it("§22: the original wording is immutable across replies, corrections and steward restatements", async () => {
    const s = await store();
    s.begin("我想把 FluentMai 做得更好。");
    s.applyFirstMove({
      move: "delegate_agent",
      understoodGoal: "摸清 FluentMai 现状并找出改进方向",
      response: "我先派执行者只读看一遍。",
    });
    expect(s.current()!.originalGoal).toBe("我想把 FluentMai 做得更好。");
    const m = await import("../../src/next/steward/steward");
    scriptModel(
      stewardDecision({
        workingUnderstanding: "让 FluentMai 在发布前达到可交付状态",
        move: "answer",
        response: "方向明确了。",
        nextStep: "继续",
      }),
    );
    await m.decideSteward(
      s,
      settings,
      { kind: "human_reply", text: "不是，我想要的是先能发出去" },
      { newEpisode: true, materialAttached: false },
    );
    const after = s.current()!;
    expect(after.originalGoal).toBe("我想把 FluentMai 做得更好。");
    expect(after.workingUnderstanding).not.toBe(after.originalGoal);
    // And it survives a restart (§22).
    const dir = (s as unknown as { dir: string }).dir;
    const s2 = new GoalStore(dir);
    expect(s2.restore()!.originalGoal).toBe("我想把 FluentMai 做得更好。");
  });

  it("§19: restart restores an in-flight goal as parked and honest — never resumes", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "gs0-restart-"));
    const s = new GoalStore(dir);
    s.begin("把演示项目往前推进");
    s.applyFirstMove({
      move: "delegate_agent",
      understoodGoal: "推进演示项目",
      response: "交给执行者。",
    });
    expect(s.current()!.parked).toBe(false);
    const s2 = new GoalStore(dir);
    const restored = s2.restore()!;
    expect(restored.restarted).toBe(true);
    expect(restored.parked).toBe(true);
    expect(restored.status).toBe("progressing");
    // A pending human question survives restart honestly (it is still open).
    const s3 = new GoalStore(dir);
    s3.restore();
    s3.noteOutcome({ kind: "human_reply", text: "继续" });
    scriptModel(
      stewardDecision({
        move: "ask_human",
        response: "一个问题。",
        nextStep: "等你选",
        unknowns: [
          {
            description: "方向取舍",
            ownership: "human",
            importance: "blocking",
          },
        ],
        humanQuestion: {
          question: "A 还是 B？",
          unknown: { description: "方向取舍", importance: "blocking" },
        },
      }),
    );
    const m = await import("../../src/next/steward/steward");
    const res = await m.decideSteward(s3, settings, { kind: "continuation" }, {
      newEpisode: true,
      materialAttached: false,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const dir3 = (s3 as unknown as { dir: string }).dir;
    const s4 = new GoalStore(dir3);
    const restored2 = s4.restore()!;
    expect(restored2.status).toBe("needs_human");
    expect(restored2.pendingQuestion).toContain("A 还是 B");
  });

  it("§33: a settled answer never creates a goal; an unsettle one stays open", () => {
    return Promise.resolve().then(async () => {
      const s = await store();
      s.begin("FFmpeg 是什么");
      s.applyFirstMove({
        move: "answer",
        understoodGoal: "知道 FFmpeg 是什么",
        response: "它是一个多媒体工具集。",
      });
      expect(s.current()!.status).toBe("complete");
      expect(s.current()!.parked).toBe(false);

      const s2 = await store();
      s2.begin("帮我看看这套题怎么复习");
      s2.applyFirstMove({
        move: "answer",
        understoodGoal: "先定复习思路",
        response: "先说思路；材料给我后我来排。",
        settlesGoal: false,
      });
      expect(s2.current()!.status).toBe("progressing");
    });
  });

  it("§17/§18: outcomes crossing the IPC boundary are sanitized — raw dumps cannot pass", () => {
    const rawWorkerReport = "## 现状概述\n".repeat(400);
    const sanitized = sanitizeOutcome({
      kind: "delegation",
      stage: "done",
      outcome: "checked",
      reviewSummary: rawWorkerReport,
      counts: { strong: 1, weak: 0, speculative: 0 },
      missedAreas: [],
      workerMisunderstood: false,
      error: null,
    });
    expect(sanitized).not.toBeNull();
    if (sanitized?.kind !== "delegation") throw new Error("kind");
    expect(sanitized.reviewSummary!.length).toBeLessThanOrEqual(1200);
    expect(summarizeOutcome(sanitized).length).toBeLessThan(500);
    expect(sanitizeOutcome({ kind: "hax", evil: true })).toBeNull();
    expect(sanitizeOutcome(null)).toBeNull();
    const probe = sanitizeOutcome({
      kind: "inspect_system",
      results: [
        { tool: "git", status: "found", version: "2.40" },
        { tool: "curl", status: "found", evil: "x" },
      ],
    });
    if (probe?.kind !== "inspect_system") throw new Error("kind");
    expect(probe.results).toHaveLength(2);
    expect(probe.results[1].version).toBeUndefined();
  });

  it("schema: a steward output without nextStep, with an off-vocabulary move, or with a non-allowlisted probe tool is rejected", () => {
    expect(() =>
      parseStewardDecision(
        JSON.stringify({ ...stewardDecision({}), nextStep: "" }),
      ),
    ).toThrow(StewardShapeError);
    expect(() =>
      parseStewardDecision(
        JSON.stringify(stewardDecision({ move: "launch_missiles" as never })),
      ),
    ).toThrow(StewardShapeError);
    expect(() =>
      parseStewardDecision(
        JSON.stringify(
          stewardDecision({ systemProbe: { tools: ["curl" as never] } }),
        ),
      ),
    ).toThrow(StewardShapeError);
  });

  it("no connection: the steward declines honestly and the goal stays put", async () => {
    const s = await store();
    s.begin("某个目标");
    const m = await import("../../src/next/steward/steward");
    const res = await m.decideSteward(
      s,
      { ...settings, enabled: false },
      delegationDone,
      { newEpisode: false, materialAttached: false },
    );
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.reason).toBe("no-provider");
    expect(res.state!.originalGoal).toBe("某个目标");
    expect(res.state!.status).toBe("understanding");
  });

  it("mock brain: the whole loop stays deterministic — delegation done parks with an honest capability boundary, probes complete", () => {
    const s: GoalPublicState = {
      schema: "prompter-next/goal-state@1",
      originalGoal: "把演示项目做得更好",
      originalAt: new Date().toISOString(),
      workingUnderstanding: "把演示项目做得更好",
      unresolved: [],
      status: "progressing",
      currentMove: "delegate_agent",
      nextStep: null,
      pendingQuestion: null,
      pendingMaterial: null,
      episodeMoves: 1,
      lastDecisionMove: "delegate_agent",
      lastOutcome: null,
      moveLog: [],
      blockedReason: null,
      blockedKind: null,
      completionNote: null,
      restarted: false,
      updatedAt: new Date().toISOString(),
      parked: false,
    };
    const afterDelegation = mockStewardDecision(s, delegationDone, false);
    expect(afterDelegation.move).toBe("answer");
    expect(afterDelegation.response).toContain("开发演示");
    expect(afterDelegation.response).toContain("写入权限");
    const afterProbe = mockStewardDecision(s, {
      kind: "inspect_system",
      results: [{ tool: "git", status: "found", version: "2.40" }],
    }, false);
    expect(afterProbe.move).toBe("complete");
    expect(afterProbe.completionNote).toContain("git");
  });

  it("the steward prompt carries the kernel rules: ownership, greenfield, worker-done ≠ goal-done, no evidence dump, capability honesty", () => {
    expect(STEWARD_SYSTEM).toContain("归属规则");
    expect(STEWARD_SYSTEM).toContain("world");
    expect(STEWARD_SYSTEM).toContain("执行者做完不等于目标做完");
    expect(STEWARD_SYSTEM).toContain("全新开始");
    expect(STEWARD_SYSTEM).toContain("压缩");
    expect(STEWARD_SYSTEM).toContain("blocked");
    expect(STEWARD_SYSTEM).toContain("不要让用户替你诊断");
  });
});

describe("AR-0 stewardship of verified reality", () => {
  it("the outcome sanitizer bounds probes, authority and changed-file counts", () => {
    const raw = {
      kind: "delegation",
      stage: "done",
      outcome: "checked",
      authority: "workspace-write",
      reviewSummary: "x".repeat(5000),
      counts: { strong: 1, weak: 0, speculative: 0 },
      missedAreas: [],
      workerMisunderstood: false,
      probes: Array.from({ length: 20 }, (_, i) => ({
        name: `probe-${i}`,
        ok: i < 3,
      })),
      changedFiles: 7,
      error: null,
    };
    const clean = sanitizeOutcome(raw);
    expect(clean).not.toBeNull();
    if (clean?.kind === "delegation") {
      expect(clean.authority).toBe("workspace-write");
      expect(clean.probes).toHaveLength(6);
      expect(clean.probes!.filter((p) => p.ok)).toHaveLength(3);
      expect(clean.changedFiles).toBe(7);
      expect(clean.reviewSummary!.length).toBeLessThanOrEqual(1200);
    }
    // unknown authority strings are clamped away, not passed through
    const weird = sanitizeOutcome({
      ...raw,
      authority: "root-everything; rm -rf",
    });
    if (weird?.kind === "delegation")
      expect(weird.authority).not.toContain("rm -rf");
  });

  it("mock brain: verified build outcome parks for the OWNER — checked is not accepted; owner_acceptance completes; unverified never completes", () => {
    const dir = path.join(os.tmpdir(), "ar0-steward-guard");
    const s = new GoalStore(dir);
    s.begin("帮我做一个最小的示例页。");
    const verified = mockStewardDecision(
      s.current()!,
      {
        kind: "delegation",
        stage: "done",
        outcome: "checked",
        authority: "workspace-write",
        reviewSummary: "产物已写入并通过核验。",
        counts: { strong: 1, weak: 0, speculative: 0 },
        missedAreas: [],
        workerMisunderstood: false,
        probes: [{ name: "产物结构核验", ok: true }],
        changedFiles: 1,
        error: null,
      },
      false,
    );
    // §14: the mechanical verdict is the PRODUCT's, not the Owner's. The
    // steward parks and hands the artifact over — it does not complete.
    expect(verified.move).toBe("answer");
    expect(verified.response).toContain("接受");

    // The Owner's recorded acceptance IS the grounding a complete needs.
    const accepted = mockStewardDecision(
      s.current()!,
      { kind: "owner_acceptance" },
      false,
    );
    expect(accepted.move).toBe("complete");
    expect(accepted.completionNote).toContain("用户");
    expect(accepted.completionNote!.length).toBeGreaterThan(10);

    const s2 = new GoalStore(dir);
    s2.begin("帮我做一个最小的示例页。");
    const unverified = mockStewardDecision(
      s2.current()!,
      {
        kind: "delegation",
        stage: "done",
        outcome: "unverified",
        authority: "workspace-write",
        reviewSummary: "核验没有通过。",
        counts: null,
        missedAreas: [],
        workerMisunderstood: false,
        probes: [{ name: "构建", ok: false }],
        changedFiles: 3,
        error: null,
      },
      false,
    );
    expect(unverified.move).toBe("answer");
    expect(unverified.response).toContain("不会把这说成完成");
  });

  it("mock brain: a decided build direction continues as a build delegation", () => {
    const dir = path.join(os.tmpdir(), "ar0-steward-build2");
    const s = new GoalStore(dir);
    s.begin("帮我做一个贪吃蛇。");
    const d = mockStewardDecision(
      s.current()!,
      { kind: "human_reply", text: "做一个网页版就行" },
      false,
    );
    expect(d.move).toBe("delegate_agent");
    expect(d.delegateAuthority).toBe("build");
    // an ordinary steer keeps its proven shape
    const s2 = new GoalStore(dir);
    s2.begin("把 FluentMai 做得更好。");
    const plain = mockStewardDecision(
      s2.current()!,
      { kind: "human_reply", text: "先把登录页面做好" },
      false,
    );
    expect(plain.move).toBe("answer");
  });

  it("the outcome summary and capability inventory carry write authority + mechanical verification", () => {
    const summary = summarizeOutcome({
      kind: "delegation",
      stage: "done",
      outcome: "checked",
      authority: "workspace-write",
      reviewSummary: "产物已写入并通过核验。",
      counts: null,
      missedAreas: [],
      workerMisunderstood: false,
      probes: [{ name: "产物结构核验", ok: true }],
      changedFiles: 1,
      error: null,
    });
    expect(summary).toContain("写入");
    expect(summary).toContain("产物结构核验通过");
    // the kernel prompt teaches the build delegation and its honesty rule
    expect(STEWARD_SYSTEM).toContain("delegateAuthority");
    expect(STEWARD_SYSTEM).toContain("核验没过就如实说");
  });
});
