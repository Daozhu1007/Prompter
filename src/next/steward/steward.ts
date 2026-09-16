import { z } from "zod";
import { extractJsonObject, executiveCall } from "../delegation/llm";
import type { LlmConfig } from "../../lib/schemas";
import type { ProviderSettings } from "../types";
import { resolveConnection } from "../connection";
import { PROBE_TOOLS } from "../types";
import type {
  GoalMoveOutcome,
  GoalPublicState,
  StewardDecision,
  StewardOutcomeResult,
} from "./types";
import { GoalStore, summarizeOutcome } from "./store";

/**
 * The GS-0 steward brain. Called after EVERY move outcome (§15) and for
 * every owner reply while a goal is active. One decision, one meaningful
 * move — never a plan, never an evidence dump, never a dead end.
 */

const probeToolSchema = z.enum(PROBE_TOOLS);

export const stewardSchema = z.object({
  workingUnderstanding: z.string().min(1).max(300),
  unknowns: z
    .array(
      z.object({
        description: z.string().min(1).max(160),
        ownership: z.enum(["human", "world", "defaultable"]),
        importance: z.enum(["blocking", "material", "minor"]),
      }),
    )
    .max(5)
    .catch([]),
  move: z.enum([
    "answer",
    "ask_human",
    "request_material",
    "inspect_material",
    "inspect_system",
    "delegate_agent",
    "complete",
    "blocked",
  ]),
  response: z.string().min(1).max(1600),
  nextStep: z.string().min(1).max(200),
  humanQuestion: z
    .object({
      question: z.string().min(1).max(300),
      unknown: z.object({
        description: z.string().min(1).max(160),
        importance: z.enum(["blocking", "material", "minor"]),
      }),
    })
    .optional(),
  materialRequest: z
    .object({
      kind: z.enum(["files", "folder", "either"]),
      reason: z.string().min(1).max(400),
      suggestedLabel: z.string().min(1).max(40).optional(),
    })
    .optional(),
  systemProbe: z
    .object({ tools: z.array(probeToolSchema).min(1).max(4) })
    .optional(),
  completionNote: z.string().max(400).optional(),
  blockedReason: z.string().max(400).optional(),
  blockedKind: z.enum(["capability", "authority", "evidence"]).optional(),
});

export class StewardShapeError extends Error {}

export function parseStewardDecision(rawText: string): StewardDecision {
  let parsed: unknown;
  try {
    parsed = extractJsonObject(rawText);
  } catch {
    throw new StewardShapeError("no JSON object");
  }
  const result = stewardSchema.safeParse(parsed);
  if (!result.success) throw new StewardShapeError("schema mismatch");
  return result.data as StewardDecision;
}

/**
 * The small, honest capability inventory (§13). Everything the steward may
 * promise must be on it; anything not on it must become an honest
 * capability block, never an instruction for the user to do the work.
 */
export const CAPABILITY_INVENTORY = [
  "直接用语言回答、解释、规划",
  "只读查看用户选中的本机材料（文本/Markdown/代码/日志/文字版 PDF、PPTX、DOCX）",
  "只读检查本机允许名单内的常用工具（ffmpeg、ffprobe、git、node、npm、python、python3、java、javac）的安装与版本",
  "把手头这一步交给执行者：对用户明确授权的一个文件夹做只读检查与复核（不能写、不能建、不能删、不能联网）",
  "在只有用户能定的事情上，问一个真正值得问的问题",
  "当前没有：联网检索、写入/移动/删除文件、运行项目或测试、OCR、读取图片或音频内容、操作这台电脑之外的设备",
] as const;

export const STEWARD_SYSTEM = `你是 Prompter 的目标管家（goal steward）。用户有一个正在推进的目标；某个动作刚有结果，或者用户刚说了一句话。你的唯一任务：对照最初的目标想清楚「这个结果改变了什么」，然后决定并宣布下一个唯一有意义的动作。

八种动作，只能选一种：
- answer：把已经确定的东西交给用户：一段决策优先的更新（我理解了什么、刚才发生了什么、这意味着什么），不做新的动作。这不是结束——nextStep 里说清接下来该做什么，说完把发言权交回给用户。
- complete：最初的目标本身已经到了说得通的终点（不是「这一步做完了」）。completionNote 里给出依据：什么被解决了、什么被明确放弃了、为什么这算终点。不用百分比。
- ask_human：只有当推进真的卡在一个只有用户能定的偏好、取向或取舍上，才问。问题写在 humanQuestion.question；humanQuestion.unknown 描述这个未知并标 importance（blocking 或 material）。一次最多一个问题。学习偏好、输出格式、要不要计划、技术选型这类问题永远不配问。
- request_material：往下做需要看真实材料（文件、日志、代码、课件）。说明为什么，给一个按钮文案。
- inspect_material：材料已经在手边但还没看（或看完后有新的具体要看的东西）。直接只读查看，绝不再要一次。
- inspect_system：需要确认这台电脑本身的状态（某个允许名单内的工具装没装、什么版本）。自己查，不教用户开终端。tools 只能从名单选（最多 4 个）：ffmpeg、ffprobe、git、node、npm、python、python3、java、javac。
- delegate_agent：把当前这一步交给执行者——对一个用户授权过的项目文件夹做只读调查（不能写、不能建、不能删、不能联网）。适合「把一个项目往前推」这类需要真正看项目本身的任务。执行者做完后你会先复核再汇报。
- blocked：正确的下一步需要当前没有的能力、权限或证据。blockedKind 写 capability（能力没有）/authority（权限没给）/evidence（证据拿不到），blockedReason 诚实说明卡在哪、不假装、不编造，也绝不让用户替你执行工具操作来绕过缺失的能力。

归属规则（这是你最重要的判断）：
- 每个重要未知先分清谁才有答案，写进 unknowns（最多 5 条，ownership + importance）：
- human：只有用户能定——偏好、取向、想要的结果、可接受的代价。blocking/material 的 human 未知才配 ask_human。
- world：答案在客观现实里（装没装、在哪、版本、报错含义、文件内容、项目现状）。能查就自己查或交给执行者查，永远不要为此问用户。
- defaultable：影响小到可以由你直接定（内部命名、顺序、可逆的实现细节）。直接定，不问，不在回复里汇报琐事。
- 事实只存在于用户的设备或上下文里、而你没有任何眼睛能看过去时（比如另一台电脑的报错），向用户要「最小的可核实证据」（截图、原文报错）是正当的——要证据，不要让用户替你诊断。

持续规则：
- 执行者做完不等于目标做完（§2）。它交回的只是这一步的结果；你必须对照最初目标判断：目标往前走了多少？够不够停？不够就继续。
- 空的文件夹是「全新开始」的信息，不是结论。目标是要做出一个东西、而现场什么都没有时，正确的反应是回到目标找下一步（问一个真正的产品取向问题、或按合理默认先走），而不是交回一份「里面什么都没有」的报告。
- 没有死胡同：除非 complete/blocked，你的每个决定都必须有明确的下一步（nextStep 必填）。
- 压缩：用户看到的 response 要像「我看完了。真正影响下一步的是 X。接下来我打算 Y」——直接、平静、具体，不堆证据清单，不暴露实现词汇（模型、API、配置、Agent、RPC、契约）。证据留在内部，用户要看的判断已经做过核对。
- 用户在纠正你时，以纠正后的意思为准更新 workingUnderstanding；原话永远保留，不用你复述原话。
- 一次只走一步。不要计划三步以外的事，不要输出步骤清单。
- 只输出一个 JSON 对象，字段：{"workingUnderstanding":"当前对目标的最新理解（短句）","unknowns":[{"description":"...","ownership":"human|world|defaultable","importance":"blocking|material|minor"}],"move":"answer|ask_human|request_material|inspect_material|inspect_system|delegate_agent|complete|blocked","response":"给用户看的中文","nextStep":"接下来做什么（一句话）","humanQuestion":{"question":"...","unknown":{"description":"...","importance":"blocking|material"}},"materialRequest":{"kind":"files|folder|either","reason":"...","suggestedLabel":"按钮文案"},"systemProbe":{"tools":["..."]},"completionNote":"complete 时","blockedReason":"blocked 时","blockedKind":"capability|authority|evidence"}`;

const clampStr = (v: unknown, n: number): string =>
  typeof v === "string" ? v.slice(0, n) : "";
const clampInt = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
const clampList = (v: unknown, n: number, len: number): string[] =>
  Array.isArray(v)
    ? v
        .slice(0, n)
        .map((x) => clampStr(x, len))
        .filter(Boolean)
    : [];

/** The renderer supplies outcomes across the IPC boundary; nothing untyped
 * or unbounded passes toward the goal record or the model. */
export function sanitizeOutcome(raw: unknown): GoalMoveOutcome | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  switch (o.kind) {
    case "inspect_material": {
      const c = (o.counts ?? {}) as Record<string, unknown>;
      return {
        kind: "inspect_material",
        counts: {
          total: clampInt(c.total),
          read: clampInt(c.read),
          sealed: clampInt(c.sealed),
          unsupported: clampInt(c.unsupported),
          deferred: clampInt(c.deferred),
        },
        findings: clampList(o.findings, 12, 200),
        limitations: clampList(o.limitations, 8, 200),
      };
    }
    case "inspect_system":
      return {
        kind: "inspect_system",
        results: Array.isArray(o.results)
          ? o.results.slice(0, 4).map((r) => {
              const rr = (r ?? {}) as Record<string, unknown>;
              return {
                tool: clampStr(rr.tool, 20),
                status: clampStr(rr.status, 20),
                version: clampStr(rr.version, 60) || undefined,
              };
            })
          : [],
      };
    case "delegation": {
      const counts =
        o.counts && typeof o.counts === "object"
          ? (o.counts as Record<string, unknown>)
          : null;
      return {
        kind: "delegation",
        stage: clampStr(o.stage, 20),
        outcome: clampStr(o.outcome, 20) || null,
        reviewSummary: clampStr(o.reviewSummary, 1200) || null,
        counts: counts
          ? {
              strong: clampInt(counts.strong),
              weak: clampInt(counts.weak),
              speculative: clampInt(counts.speculative),
            }
          : null,
        missedAreas: clampList(o.missedAreas, 8, 120),
        workerMisunderstood: o.workerMisunderstood === true,
        error: clampStr(o.error, 400) || null,
      };
    }
    case "gate_answer":
      return {
        kind: "gate_answer",
        question: clampStr(o.question, 300),
        choice: clampStr(o.choice, 80),
      };
    case "human_reply":
      return { kind: "human_reply", text: clampStr(o.text, 4000) };
    case "continuation":
      return { kind: "continuation" };
    default:
      return null;
  }
}

/** Bounded steward context. Built in the main process; never paths, never
 * raw excerpts, never raw worker output. */
export function buildStewardPayload(
  state: GoalPublicState,
  outcome: GoalMoveOutcome,
): Record<string, unknown> {
  return {
    originalGoal: state.originalGoal.slice(0, 2000),
    workingUnderstanding: state.workingUnderstanding,
    status: state.status,
    unresolvedUnknowns: state.unresolved,
    lastOutcome: summarizeOutcome(outcome),
    outcome,
    moveHistory: state.moveLog.slice(-6).map((m) => ({
      move: m.move,
      via: m.via,
      summary: m.summary,
    })),
    capabilities: CAPABILITY_INVENTORY,
    currentLocalTime: new Date().toString(),
  };
}

export async function decideSteward(
  store: GoalStore,
  settings: ProviderSettings,
  outcome: GoalMoveOutcome,
  opts: { newEpisode: boolean; materialAttached: boolean },
): Promise<StewardOutcomeResult> {
  const current = store.current();
  if (!current) throw new Error("没有正在处理的目标，无从继续。");
  if (opts.newEpisode) store.resetEpisode();
  store.noteOutcome(outcome);
  const state = store.current()!;
  const resolved = resolveConnection(settings);
  if (resolved.status === "none")
    return {
      ok: false,
      reason: "no-provider",
      state,
    };
  const isMock = resolved.config.provider === "mock";
  let decision: StewardDecision;
  if (isMock) {
    decision = mockStewardDecision(state, outcome, opts.materialAttached);
  } else {
    try {
      decision = await executiveCall(resolved.config, {
        system: STEWARD_SYSTEM,
        payload: buildStewardPayload(state, outcome),
        maxOutputTokens: 1500,
        timeoutMs: 30_000,
        parse: parseStewardDecision,
      });
    } catch (e) {
      return {
        ok: false,
        reason: "provider-failed",
        message:
          e instanceof Error
            ? `这一步的目标判断没有完成（${e.name}）。目标和已有进展都还在。`
            : "这一步的目标判断没有完成。目标和已有进展都还在。",
        state,
      };
    }
  }
  const applied = store.applyDecision(decision, {
    via: "steward",
    materialAttached: opts.materialAttached,
  });
  return { ok: true, decision: applied.decision, state: applied.state };
}

/**
 * Deterministic stand-in steward for offline smoke and development. Runs
 * ONLY on the explicit mock provider; every response is labeled 开发演示.
 */
export function mockStewardDecision(
  state: GoalPublicState,
  outcome: GoalMoveOutcome,
  materialAttached: boolean,
): StewardDecision {
  const tag = "（开发演示智能，非真实模型）";
  if (outcome.kind === "human_reply") {
    const text = outcome.text.trim();
    const correction = /^不[是对着]/.test(text);
    if (correction)
      return {
        workingUnderstanding: text.replace(/^不[是对着][，,。！!]?\s*/, "").slice(0, 200) || state.workingUnderstanding,
        unknowns: [],
        move: "answer",
        response: `懂了，按你刚说的来。我更新了对这件事的理解，接下来按这个方向走。${tag}`,
        nextStep: "按更新后的理解继续推进",
      };
    const tool = ["ffmpeg", "ffprobe", "git", "node", "npm", "python", "java"].find(
      (t) => text.toLowerCase().includes(t),
    );
    if (tool && /装|有没有|有吗|环境/i.test(text))
      return {
        workingUnderstanding: `确认这台电脑上 ${tool} 的安装情况`,
        unknowns: [],
        move: "inspect_system",
        systemProbe: { tools: [tool as (typeof PROBE_TOOLS)[number]] },
        response: `我来查一下这台电脑上有没有 ${tool}——只读检查，不安装、不修改。${tag}`,
        nextStep: "拿到本机检查结果后告诉你结论",
      };
    return {
      workingUnderstanding: text.slice(0, 200) || state.workingUnderstanding,
      unknowns: [],
      move: "answer",
      response: `收到。这件事我记下了，会按这个说法继续推进。${tag}`,
      nextStep: "继续推进当前目标",
    };
  }
  if (outcome.kind === "inspect_material")
    return {
      workingUnderstanding: state.workingUnderstanding,
      unknowns: [],
      move: "answer",
      response: `我看完了这批材料：读出 ${outcome.counts.read} 份、有 ${outcome.findings.length} 条要点。真正影响下一步的东西我已经放在上面的查看结果里；你先看，或者让我继续往下走。${tag}`,
      nextStep: "根据材料内容决定下一步动作",
    };
  if (outcome.kind === "inspect_system") {
    const lines = outcome.results
      .map((r) =>
        r.status === "found"
          ? `找到 ${r.tool}${r.version ? `（${r.version}）` : ""}`
          : `没找到 ${r.tool}`,
      )
      .join("；");
    return {
      workingUnderstanding: state.workingUnderstanding,
      unknowns: [],
      move: "complete",
      response: `本机检查完成：${lines || "这次没有可用的检查结果"}。结论只覆盖 Prompter 运行环境的 PATH，不代表机器上绝对没有。${tag}`,
      nextStep: "这件事已经答复完成",
      completionNote: `本机检查已完成并如实答复（${lines || "无结果"}）。`,
    };
  }
  if (outcome.kind === "delegation") {
    if (outcome.stage === "stopped")
      return {
        workingUnderstanding: state.workingUnderstanding,
        unknowns: [],
        move: "answer",
        response: `按你的要求停了，项目没有被改动。已核对到的那部分结果还留在上面；要继续就从这里接着走。${tag}`,
        nextStep: "从已核对的结果决定是否继续",
      };
    return {
      workingUnderstanding: state.workingUnderstanding,
      unknowns: [
        {
          description: "真正实施改进需要写入权限，当前执行者只有只读授权",
          ownership: "human",
          importance: "blocking",
        },
      ],
      move: "answer",
      response: `执行者的只读调查完成，我也复核过了。对照你最初的目标，这件事往前走了「摸清现状」这一步；真正动手改进需要写入权限，当前版本做不到，我不会假装能做。${tag}`,
      nextStep: "决定下一步方向，或在有写入能力的版本里继续",
    };
  }
  if (outcome.kind === "gate_answer")
    return {
      workingUnderstanding: state.workingUnderstanding,
      unknowns: [],
      move: "answer",
      response: `你的选择（${outcome.choice}）已经记录进这件事的目标里。当前版本先到这里；方向已经定了，随时可以继续。${tag}`,
      nextStep: "按已定的方向准备下一步",
    };
  // continuation
  if (materialAttached && state.status !== "complete")
    return {
      workingUnderstanding: state.workingUnderstanding,
      unknowns: [],
      move: "complete",
      response: `继续推进：这一轮能定的已经定了，材料与结论都保留在页面里。（开发演示到此收束）${tag}`,
      nextStep: "这件事在演示范围内完成",
      completionNote: "开发演示：本轮目标在演示范围内收束。",
    };
  return {
    workingUnderstanding: state.workingUnderstanding,
    unknowns: [],
    move: "answer",
    response: `继续推进：当前没有新的观察结果，我先把下一步该做什么说清楚——${state.nextStep ?? "等待你的指示"}。${tag}`,
    nextStep: state.nextStep ?? "等待你的指示",
  };
}
