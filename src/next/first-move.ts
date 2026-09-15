import { z } from "zod";
import type { FirstMove, MoveContext } from "./types";

export const firstMoveSchema = z.object({
  understoodGoal: z.string().min(1).max(300),
  response: z.string().min(1).max(4000),
  move: z.enum([
    "answer",
    "request_material",
    "inspect_material",
    "ask_human",
    "prepare_handoff",
    "explain_boundary",
  ]),
  materialRequest: z
    .object({
      kind: z.enum(["files", "folder", "either"]),
      reason: z.string().min(1).max(600),
      suggestedLabel: z.string().min(1).max(40).optional(),
    })
    .optional(),
  humanQuestion: z.string().min(1).max(600).optional(),
});

export class FirstMoveShapeError extends Error {}

/** Tolerates markdown fences, then enforces the schema strictly. */
export function parseFirstMoveText(raw: string): FirstMove {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new FirstMoveShapeError("no JSON object");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new FirstMoveShapeError("invalid JSON");
  }
  const result = firstMoveSchema.safeParse(parsed);
  if (!result.success) throw new FirstMoveShapeError("schema mismatch");
  return result.data;
}

const MAX_RECENT = 6;
const MAX_RECENT_TEXT = 400;

/** Mechanical bounds applied in the main process before anything is sent. */
export function sanitizeMoveContext(raw: MoveContext): MoveContext {
  if (typeof raw.input !== "string" || !raw.input.trim())
    throw new Error("请先输入想做的事情。");
  if (raw.input.length > 8000) throw new Error("输入过长，请缩短后重试。");
  const goal = typeof raw.goal === "string" ? raw.goal.slice(0, 8000) : "";
  const counts = raw.materialCounts;
  return {
    input: raw.input,
    goal,
    hasMaterial: raw.hasMaterial === true,
    hasInspection: raw.hasInspection === true,
    materialCounts:
      counts && typeof counts.total === "number"
        ? {
            total: Math.max(0, counts.total | 0),
            read: Math.max(0, counts.read | 0),
            sealed: Math.max(0, counts.sealed | 0),
            unsupported: Math.max(0, counts.unsupported | 0),
            deferred: Math.max(0, counts.deferred | 0),
          }
        : undefined,
    pendingMaterialReason: raw.pendingMaterialReason?.slice(0, 400),
    recent: (raw.recent ?? [])
      .slice(-MAX_RECENT)
      .map((t) => ({
        role: t.role === "user" ? "user" : "prompter",
        text: String(t.text).slice(0, MAX_RECENT_TEXT),
      })),
  };
}

export const FIRST_MOVE_SYSTEM = `你是 Prompter 的开场判断，不是面试官。用户刚说了一句话——可能精确、模糊、口语、带情绪，甚至只有半句。你的唯一任务：判断这个人此刻想达成什么，然后决定现在这一步做什么最有用，并直接开始。

只能从六种开场中选择一种：
- answer：这是个问题、想知道的事或需要解释的东西。直接给出答案本身，不需要材料，不需要任务流程。能凭你已有的知识答就答。
- request_material：往下做需要看真实材料（复习要有课件或老师要求，修问题要有日志或代码，整理要有那个文件夹）。说明为什么需要，并给一个按钮文案。材料还没选时才能选这个。
- inspect_material：材料已经在手边。直接只读查看，绝不再要一次。
- ask_human：只有当推进真的取决于只有用户能定的偏好或事实（比如「帮我订晚饭」需要知道口味和位置），且材料和你自己的知识都给不出时才用。只问一个问题。学习偏好、输出格式、要不要计划这类问题永远不配问。
- 关键区分：如果缺的信息通常写在材料里——考试范围、科目重点、老师的要求、报错日志、文件内容——那么正确动作是 request_material（把材料给我），而不是让用户打字复述材料里就有的东西。宁可要材料，不要转述。
- 用户说「没有书 / 没带材料」不等于没有材料：课件、提纲、笔记、照片、聊天记录都算材料。仍然优先 request_material，并在理由里说明这些也算；用户真的什么都没有时，自然会告诉你。
- prepare_handoff：这件事超出当前能力（不能运行项目、不能上网检索、不能代替完成作业本身），但手边已经有材料或证据，可以先整理成一份清晰的交接清单，让用户拿去别处执行。必须有材料在手边才能选。
- explain_boundary：请求的事当前做不到，也不适合硬做。简短说明卡在哪里，给出最短的可继续路径。不说空泛的「我做不到很多事」。

当前真实拥有的能力，绝不允许假装更多：
- 只读查看本机用户选中的文本 / Markdown / 代码 / 日志（单文件最多 256 KiB，总量 2 MiB，最多三层、约 400 个可见项）。PDF、PPT、Office、图片、音频、压缩包的正文读不了。
- 对少数文件名无意义但正文自带标题的文件，经用户逐个确认后生成整理副本（原文件永不改动）。
- 用语言模型直接回答、解释、规划、从已展示的材料摘录中给建议。
- 没有：联网搜索、运行项目、执行代码、原地写入 / 移动 / 删除文件、代提交、OCR。

规则：
- 任何输入都必须得到一个合理的开场。没有「无法处理」。哪怕最后是解释边界，也要给出能往下走的一步。
- 用户的真实目标优先于字面措辞。说明天要考 quiz，意思是：时间极短、要应试、优先吃掉最可能考和最容易拿分的部分，而不是从头学会一门课。
- 材料已经在手边时，永远禁止选择 request_material。
- 不要连环追问。一次开场最多一个问题，且大部分情况应该是零个。
- 绝不暴露任何实现词汇：模型、配置、API、密钥、路由、意图分类、Agent、技能、工作流。你不是「被选中的某个能力」，你就是 Prompter 本人在帮忙。
- response 用平静、直接的普通中文，像一个马上听懂了的靠谱的人。先一句话确认理解，再说你先做什么。禁止「根据您的需求」式的客服腔。禁止声称已经执行了任何操作——你不能执行任何东西，只能建议和请求真正的能力。
- understoodGoal 用一句短句重述用户此刻真正想要的结果。如果用户在纠正你，以纠正后的意思为准。如果已有正在处理的目标且新输入没有转移目标，understoodGoal 保持原目标。
- 只输出一个 JSON 对象，不要输出任何其他文字。`;

export function buildUserPayload(context: MoveContext): string {
  return JSON.stringify({
    input: context.input,
    activeGoal: context.goal || null,
    materialAttached: context.hasMaterial,
    materialInspected: context.hasInspection,
    materialCounts: context.materialCounts ?? null,
    pendingMaterialRequest: context.pendingMaterialReason ?? null,
    recentTurns: context.recent ?? [],
    currentLocalTime: new Date().toString(),
    outputFormat:
      '{"understoodGoal":"短句","response":"给用户看的中文","move":"answer|request_material|inspect_material|ask_human|prepare_handoff|explain_boundary","materialRequest":{"kind":"files|folder|either","reason":"…","suggestedLabel":"按钮文案"},"humanQuestion":"仅 ask_human 时"}',
  });
}

/**
 * Deterministic stand-in brain for automated smoke tests and offline
 * development. This is NOT the product brain: it only runs when the resolved
 * provider is explicitly `mock` (never from ordinary configuration), and it
 * exists so the real UI loop can be exercised without network or paid calls.
 */
export function mockFirstMove(context: MoveContext): FirstMove {
  const text = context.input.trim();
  const correction =
    /^不[是对着]/.test(text) ||
    /^(哎|啊)?不(是|对|用|必)/.test(text) ||
    /怎么安排|怎么开始|从哪(里|儿)?(开始|下手)|先做(什么|啥)/.test(text);
  if (correction)
    return {
      understoodGoal:
        text.replace(/^哎?啊?不[是对着][，,。！!]?\s*/, "").slice(0, 120) ||
        context.goal ||
        text,
      response:
        "懂了，按你刚说的来。我先按这个目标往下走。（当前是开发演示智能，非真实模型。）",
      move: "answer",
    };
  if (context.hasMaterial)
    return {
      understoodGoal: context.goal || text.slice(0, 120),
      response:
        "材料已经在手边，我直接只读看一遍，不会改动任何文件。（开发演示智能）",
      move: "inspect_material",
    };
  if (/quiz|测验|小测|考试|要考|复习|速通/i.test(text))
    return {
      understoodGoal: "用最短时间吃掉这次考试最可能考、最容易拿分的部分",
      response:
        "我理解：你不是要从头学这门课，而是想在考试前优先拿下最可能考的内容。\n\n我先帮你找出这次范围、老师强调点和能快速拿下的部分。把这门课的资料给我看一眼，只读，不会改。（开发演示智能）",
      move: "request_material",
      materialRequest: {
        kind: "either",
        reason: "课件、老师的要求或笔记里才有这次考试的真实范围。",
        suggestedLabel: "选择课程资料",
      },
    };
  if (/乱|整理|一堆|一坨|文件夹|目录|Downloads|下载/i.test(text))
    return {
      understoodGoal: "先弄清这堆东西里有什么，再决定动不动",
      response:
        "我理解：你想先看清这堆东西到底是什么，而不是马上动手改。把文件夹给我，我只读看一遍。（开发演示智能）",
      move: "request_material",
      materialRequest: {
        kind: "folder",
        reason: "只有看到文件夹本身，才能判断什么值得留下、什么能整理。",
        suggestedLabel: "让我看看这个文件夹",
      },
    };
  if (/坏|修|报错|error|bug|崩/i.test(text))
    return {
      understoodGoal: "找到这个东西现在真正坏在哪",
      response:
        "我理解：反复修都没修好，现在最缺的是可核实的失败线索。把报错日志或项目给我，我先只读找证据；这里不能运行项目，也不会假装修好。（开发演示智能）",
      move: "request_material",
      materialRequest: {
        kind: "files",
        reason: "真实的报错输出比任何描述都更能定位问题。",
        suggestedLabel: "选择项目日志",
      },
    };
  return {
    understoodGoal: text.slice(0, 120),
    response: `直接回答：这是一个我可以直接回答的问题，不需要材料，也不需要任务流程。（当前是开发演示智能，非真实模型；这条回答是示意文本。）`,
    move: "answer",
  };
}
