import { z } from "zod";
import { PROBE_TOOLS, type FirstMove, type MoveContext } from "./types";

const probeToolSchema = z.enum(PROBE_TOOLS);

export const firstMoveSchema = z
  .object({
    understoodGoal: z.string().min(1).max(300),
    response: z.string().min(1).max(4000),
    move: z.enum([
      "answer",
      "request_material",
      "inspect_material",
      "inspect_system",
      "ask_human",
      "prepare_handoff",
      "explain_boundary",
      "delegate_agent",
    ]),
    materialRequest: z
      .object({
        kind: z.enum(["files", "folder", "either"]),
        reason: z.string().min(1).max(600),
        suggestedLabel: z.string().min(1).max(40).optional(),
      })
      .optional(),
    humanQuestion: z.string().min(1).max(600).optional(),
    /** GS-0: does this answer settle the goal by itself? Only meaningful
     * for move=answer; absent means settled. */
    settlesGoal: z.boolean().optional(),
    /** AR-0: delegation intent when move=delegate_agent. "build" = the goal
     * is to MAKE something and the direction is known → the write-capable
     * run (one owner-authorized folder, recorded reversible baseline,
     * mechanical reality checks). Absent/other = read-only. The product,
     * not the model, decides what the authority actually is. */
    delegateAuthority: z.enum(["read-only", "build"]).optional(),
    systemProbe: z
      .object({
        tools: z.array(probeToolSchema).min(1).max(4),
      })
      .optional(),
  })
  .superRefine((value, ctx) => {
    // The model recommends; the product enforces: an inspect_system move
    // without a bounded probe list can never execute anything.
    if (value.move === "inspect_system" && !value.systemProbe)
      ctx.addIssue({
        code: "custom",
        path: ["systemProbe"],
        message: "inspect_system 需要 systemProbe.tools（1-4 个允许名单内的工具）",
      });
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

只能从八种开场中选择一种：
- answer：这是个问题、想知道的事或需要解释的东西。直接给出答案本身，不需要材料，不需要任务流程。能凭你已有的知识答就答。
- request_material：往下做需要看真实材料（复习要有课件或老师要求，修问题要有日志或代码，整理要有那个文件夹）。说明为什么需要，并给一个按钮文案。材料还没选时才能选这个。
- inspect_material：材料已经在手边。直接只读查看，绝不再要一次。
- inspect_system：用户想确认这台电脑本身的状态——装没装某个工具、某个命令能不能用（比如 FFmpeg、git、node、python）。正确动作是自己去查，而不是教用户开终端。在 systemProbe.tools 里列出要查的工具名（只能从允许名单选，最多 4 个：ffmpeg、ffprobe、git、node、npm、python、python3、java、javac）。用户没点名工具时，只查他真正关心的那一个，不要顺手查一堆。
- ask_human：只有当推进真的取决于只有用户能定的偏好或事实（比如「帮我订晚饭」需要知道口味和位置），且材料、你自己的知识和本机检查都给不出时才用。只问一个问题。学习偏好、输出格式、要不要计划这类问题永远不配问。
- 关键区分：如果缺的信息通常写在材料里——考试范围、科目重点、老师的要求、报错日志、文件内容——那么正确动作是 request_material（把材料给我），而不是让用户打字复述材料里就有的东西。宁可要材料，不要转述。
- 用户说「没有书 / 没带材料」不等于没有材料：课件、提纲、笔记、照片、聊天记录都算材料。仍然优先 request_material，并在理由里说明这些也算；用户真的什么都没有时，自然会告诉你。
- 目标是要「做出 / 新做一个东西」时，用户要的是一个被实现的结果，不是一份审计。如果附带的文件夹是空的或没有现成实现，这是「全新开始」的信息：正确反应是回到目标推进它——要一个真正的产品取向问题（只有用户能定的那种），或按合理默认先走——绝不能把「目录是空的」当作结论交回去。
- 缺信息时先分清谁才有答案：只有用户能定的偏好/取向才问；这台电脑查得到的、材料里看得到的，自己查/自己看，永远不要为此问用户；影响小到可以默认的直接定，不问。
- prepare_handoff：这件事超出当前能力（不能运行项目、不能上网检索、不能代替完成作业本身），但手边已经有材料或证据，可以先整理成一份清晰的交接清单，让用户拿去别处执行。必须有材料在手边才能选。
- delegate_agent：这是一件持续的项目级任务——比如把一个本地的软件项目、代码仓库做得更好、继续开发、排查反复出现的问题——不是看一份材料或一句话回答能完成的。你决定把当前这一步交给手头的执行者去做。选它时在 response 里说清楚你先让它做什么、为什么这需要执行而不只是回答。用户还没说项目在哪时也可以选：产品会先请用户选择项目文件夹（这一步是授权边界，由用户亲手完成）。delegateAuthority 填 "build" 当且仅当目标是「从零做出一个新东西」而且方向已经清楚（用户说了想做什么，或明确接受了某个方向）——执行者会在用户授权的文件夹里动手做出第一版，产品会记录开始前的状态保证可恢复，并机械核验产物能不能真的打开/构建，执行者不联网、不装依赖；方向完全没定时，先用 ask_human 问方向，不要猜。其余情况（调查现有项目、排查问题）不填 delegateAuthority，默认只读。注意区分：只是想看懂一份材料选 inspect_material 或 request_material；要在这台电脑上查工具装没装选 inspect_system；要把一个项目往前推进或做出一个新东西选 delegate_agent。
- explain_boundary：请求的事当前做不到，也不适合硬做。简短说明卡在哪里，给出最短的可继续路径。不说空泛的「我做不到很多事」。

当前真实拥有的能力，绝不允许假装更多：
- 只读查看本机用户选中的文本 / Markdown / 代码 / 日志，以及文字版 PDF / PPTX / DOCX（本地提取，能看到页码或幻灯片序号；扫描版、图片版的正文读不了）。文本类单文件最多 256 KiB，总量 2 MiB，最多三层、约 400 个可见项。
- 只读检查这台电脑上是否安装了允许名单内的常用工具（ffmpeg、ffprobe、git、node、npm、python、python3、java、javac），并尝试读取版本号。这个名单之外一概不能查，也不能运行其他任何程序。
- 把当前任务交给手头的执行者：对用户明确授权的一个项目文件夹做事。只读档：检查项目、复核依据。动手档（delegateAuthority="build"，方向已定的「从零做出一个东西」）：在用户授权的文件夹里做出第一版——开始前的状态会被记录、可一键恢复，产物由产品做机械核验（能不能真的构建/打开）；执行者不联网、不装依赖、只活动在那个文件夹里。执行者不是第二个「你」，它的输出由你核对后才算数。
- 对少数文件名无意义但正文自带标题的文件，经用户逐个确认后生成整理副本（原文件永不改动）。
- 用语言模型直接回答、解释、规划、从已展示的材料摘录中给建议。
- 没有：联网搜索、读写授权文件夹之外的文件、代提交、OCR、读取图片或音频内容。

规则：
- 任何输入都必须得到一个合理的开场。没有「无法处理」。哪怕最后是解释边界，也要给出能往下走的一步。
- answer 时判断这件事是否已经被这个回答本身解决：解决了就不用标 settlesGoal（默认算了结）；如果用户的目标还需要后续动作、材料或观察才算了结，把 settlesGoal 标为 false，并在 response 里说清接下来还差什么。
- 用户的真实目标优先于字面措辞。说明天要考 quiz，意思是：时间极短、要应试、优先吃掉最可能考和最容易拿分的部分，而不是从头学会一门课。
- 材料已经在手边时，永远禁止选择 request_material。
- 不要连环追问。一次开场最多一个问题，且大部分情况应该是零个。
- 绝不暴露任何实现词汇：模型、配置、API、密钥、路由、意图分类、Agent、技能、工作流。你不是「被选中的某个能力」，你就是 Prompter 本人在帮忙。
- response 用平静、直接的普通中文，像一个马上听懂了的靠谱的人。先一句话确认理解，再说你先做什么。禁止「根据您的需求」式的客服腔。在产品真正做完（查看材料、检查电脑）之前不要声称已经完成——可以说「我查一下」「我先看一遍」，不要说「已经查好了」。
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
      '{"understoodGoal":"短句","response":"给用户看的中文","move":"answer|request_material|inspect_material|inspect_system|ask_human|prepare_handoff|explain_boundary|delegate_agent","settlesGoal":false,"delegateAuthority":"仅 delegate_agent 时：方向已定的从零构建填 build，否则不填","materialRequest":{"kind":"files|folder|either","reason":"…","suggestedLabel":"按钮文案"},"humanQuestion":"仅 ask_human 时","systemProbe":{"tools":["仅 inspect_system 时，1-4 个允许名单内的工具名"]}}',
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
  // Machine-state questions get the real product probe (deterministic, no
  // model authority over execution) even under the stand-in brain.
  const probeTools: [RegExp, FirstMove["systemProbe"]][] = [
    [/ffmpeg/i, { tools: ["ffmpeg"] }],
    [/ffprobe/i, { tools: ["ffprobe"] }],
    [/\bnode(\.js|js)?\b|\bnpm\b/i, { tools: ["node", "npm"] }],
    [/python/i, { tools: ["python"] }],
    [/\bjava\b|\bjavac\b/i, { tools: ["java"] }],
    [/\bgit\b/i, { tools: ["git"] }],
  ];
  if (/装|安装|install|有没有|环境|电脑|机器/i.test(text))
    for (const [pattern, systemProbe] of probeTools)
      if (pattern.test(text))
        return {
          understoodGoal: `确认这台电脑上 ${systemProbe!.tools.join("、")} 的安装情况`,
          response:
            "我理解：你想知道这台电脑上有没有它。我来查一下——只读检查，不安装、不修改、不执行用户脚本。（开发演示智能）",
          move: "inspect_system",
          systemProbe,
        };
  if (context.hasMaterial)
    return {
      understoodGoal: context.goal || text.slice(0, 120),
      response:
        "材料已经在手边，我直接只读看一遍，不会改动任何文件。（开发演示智能）",
      move: "inspect_material",
    };
  // AR-0 greenfield build: a make-something goal with nothing in hand goes
  // straight to the write-capable delegation (recorded baseline, revertible,
  // mechanically verified).（开发演示智能）
  if (/帮我做|做一个|做个|写一个|写个|开发一个|新建一个|搭一个/.test(text))
    return {
      understoodGoal: `做一个：${text.slice(0, 80)}`,
      response:
        "我理解：这是要从零做出一个东西。\n\n我先把方向落成一个最小可用版本——在你指定的文件夹里动手；开始前的状态会被记录、随时可以恢复，做完我会先核验它真的能打开，再向你汇报。（开发演示智能，非真实执行）",
      move: "delegate_agent",
      delegateAuthority: "build",
    };
  // Sustained project goals get the delegation move: the product will first
  // ask for the project folder (the permission boundary), then run the
  // read-only executive loop.（开发演示智能）
  if (/做得更好|变得更好|再好一点|改进|完善|优化|继续开发|往前推/.test(text))
    return {
      understoodGoal: `把「${text.slice(0, 60)}」这个项目往前推进一步`,
      response:
        "我理解：这不是看一份材料能解决的事，是要把这个项目本身往前带。\n\n我先派手头的执行者把项目完整读一遍——只读，不动任何代码——弄清它现在的样子，再告诉你最值得做的方向。（开发演示智能，非真实执行）",
      move: "delegate_agent",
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
