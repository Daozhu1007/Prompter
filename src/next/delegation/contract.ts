import { z } from "zod";
import { extractJsonObject } from "./llm";
import type { Authority, ContractDraft, ExecutionContract } from "./types";

/**
 * Contract formation (§6/§7): the executive layer turns the Owner's broad
 * goal into the CURRENT bounded task. The first move for a broad repository
 * goal is normally read-only inspection; a write-mode run builds or modifies
 * inside the one Owner-authorized folder on a recorded reversible baseline.
 * The Owner's words are never forwarded to the worker as the task.
 */

export const contractSchema = z.object({
  currentTaskTitle: z
    .string()
    .min(1)
    .max(80)
    .catch("对工作区做一次只读调查"),
  currentTask: z.string().min(1).max(4000),
  successCriteria: z
    .array(z.string().min(1).max(300))
    .max(6)
    .catch([]),
  inspectionAreas: z.array(z.string().min(1).max(200)).min(2).max(8),
  constraints: z.array(z.string().min(1).max(200)).max(8).catch([]),
  verification: z.array(z.string().min(1).max(300)).max(6).catch([]),
  // Cosmetic but user-facing: a generation that drops it must not kill the
  // loop — the product supplies calm default copy instead.
  ownerVisibleExplanation: z
    .string()
    .min(1)
    .max(600)
    .catch("我先派手头的执行者把项目只读读一遍，弄清它现在的样子，再谈怎么更好。"),
});

export function parseContractDraft(raw: string): ContractDraft {
  return contractSchema.parse(extractJsonObject(raw));
}

export const CONTRACT_SYSTEM = `你是 Prompter 的执行层（executive）。Owner 只说了一句宽泛的目标，你来把它转成交给执行者（worker）的第一个当前任务。规则：
- 默认的第一个当前任务是「只读调查，不做任何修改」：先弄清工作区的真实状态和产品现状，找出有证据支撑的改进方向。除非 Owner 的话本身已经把范围收得很窄，否则不要越过这一步。例如「我想把某个项目做得更好」这类宽泛目标，第一个任务就是只读调查，不是动手改。
- currentTask 用平实中文写给执行者：要弄清什么、按什么顺序看（产品文档、用户可见行为、测试、代码结构、版本历史）、每一步要带回什么证据、最后交付什么。不要在任务里编造你不知道的工作区细节，也不要原样照抄 Owner 的原话当任务。
- successCriteria 写清这份结果要满足什么才算有用（1-6 条）。
- inspectionAreas 列出你要求覆盖的方面（2-8 条），之后会用它核对执行者有没有漏掉。
- constraints 列出这次任务额外要明确的禁止事项（最多 8 条）；只读、不改文件这类硬约束由产品固定附加，你不用重复。
- verification 写你之后会怎么核对这份结果（最多 6 条）；「引用的文件必须真实存在」「引用的原文必须能在文件里找到」这类机械核对由产品固定执行，你不用重复。
- ownerVisibleExplanation 是给 Owner 看的一小段话：你现在决定先做什么、为什么。平静、直接，不暴露实现词汇（worker、契约、RPC 之类），用「我先派手头的执行者去把项目读一遍」这种自然说法。
- 只输出一个 JSON 对象：{"currentTaskTitle":"...","currentTask":"...","successCriteria":["..."],"inspectionAreas":["..."],"constraints":["..."],"verification":["..."],"ownerVisibleExplanation":"..."}`;

/** Fixed read-only rules appended to every worker message (proven in the
 * ED-0 real run against OpenCode 1.18.11). This is product text, not
 * model-generated — generation can never relax it. */
export const WORKER_RULES = `

硬性约束（不可违反）：
- 本次是只读审计。禁止修改、新建、删除任何文件；禁止 git commit / push / stash / checkout / restore / clean；禁止安装依赖、运行构建或测试；禁止联网。
- 允许：读文件、目录列表、grep/rg 搜索，以及只读 git 命令（status/log/show/diff/ls-files/shortlog/branch/tag/rev-parse/grep）。
- 只在这个仓库目录内工作，不要访问仓库之外的任何目录。
- 引用证据时给出明确的文件路径（相对仓库根），必要时带行号；没有证据的判断要明确标注为推测。
- 最终回复用中文，按这个结构输出：
  ## 现状概述
  ## 高证据改进机会（每条：问题、证据（文件:行）、影响、属于产品/UX 问题还是实现缺陷）
  ## 弱证据或推测（明确标注哪些只是猜测）
  ## 不确定与未覆盖
  ## 建议的下一步候选（按证据强度排序，每条注明要先解决什么）`;

/** AR-0 write-mode rules: the worker may build/modify INSIDE the authorized
 * folder only; git stays read-only so the product keeps a clean revert
 * baseline; network stays closed. Product text — generation cannot relax it. */
export const WORKER_RULES_WRITE = `

硬性约束（不可违反）：
- 只允许在这个授权文件夹之内新建或修改文件；禁止触碰文件夹之外的任何路径；禁止删除整个文件夹或其隐藏的 .git 目录。
- 禁止一切改变 git 状态的操作（commit / push / pull / stash / checkout / reset / restore / clean / branch / tag / merge / rebase）。所有改动都留在工作区里，由产品记录和回退。
- 禁止联网（不下载依赖、不调用外部服务）。已有依赖可以用，没有就说明，不要自己装。
- 不要运行构建、测试或任何项目脚本；构建和运行核验由产品在你完成后机械执行。
- 如果任务无法在不联网、不装依赖的前提下完成，就做到能做的部分，并在报告里明确说明缺什么。
- 最终回复用中文，按这个结构输出：
  ## 做了什么（相对开始前，逐条说明）
  ## 产出的东西（入口文件、怎么打开/怎么算可用）
  ## 改动清单（新建/修改了哪些文件）
  ## 不确定与未完成（明确说哪些没做、为什么）`;

export const FIXED_CONSTRAINTS = [
  "只读：不修改、不新建、不删除任何文件",
  "不运行构建、测试或安装依赖",
  "不联网",
  "只在工作区内活动",
];

export const FIXED_CONSTRAINTS_WRITE = [
  "只能在这个授权文件夹内新建或修改文件，禁止触碰文件夹之外的任何路径",
  "禁止一切改变 git 状态的操作；改动只留在工作区",
  "不联网、不安装依赖",
  "不运行构建或测试；核验由产品机械执行",
];

export const FIXED_VERIFICATION = [
  "引用的文件路径必须真实存在",
  "引用的原文片段必须能在对应文件中找到",
  "执行结束后工作区与开始时状态一致（只读核查）",
];

export const FIXED_VERIFICATION_WRITE = [
  "改动清单里的每个文件必须真实存在于工作区内",
  "执行结束后 git HEAD 与开始前一致（不发生提交）",
  "改动全部发生在授权文件夹内；工作区之外没有任何变化",
];

/** AR-0 build contract: the executive layer turns the Owner's goal + the
 * already-chosen direction into the smallest runnable artifact task. */
export const BUILD_CONTRACT_SYSTEM = `你是 Prompter 的执行层（executive）。方向已经和 Owner 定下来了，现在要把东西真的做出来。你来把它转成交给执行者（worker）的当前动手任务。规则：
- 当前任务是「在这个空文件夹/干净仓库里，把方向做成一个最小可用、能打开运行的东西」。范围只到「能工作」，不做装饰、不做规划中的后续模块。执行者不能联网、不能装依赖、不能运行构建——所以优先选择零依赖或单文件的实现路径。
- currentTask 用平实中文写给执行者：做出什么、放在哪些文件里、入口是什么、以什么标准算「可用」。不要原样照抄 Owner 的原话当任务。
- successCriteria 写清产物要满足什么（1-6 条），第一条必须是「产物按说明的方式可以打开/运行」。
- inspectionAreas 写你之后核对产物时要覆盖的方面（2-8 条）。
- constraints 写这次额外的禁止事项（最多 8 条）；不能联网、不能装依赖、不能动 git 这些硬约束由产品固定附加，你不用重复。
- verification 写你之后会怎么核对（最多 6 条）；「产物文件真实存在」「没有越出文件夹」这类机械核对由产品固定执行，你不用重复。
- ownerVisibleExplanation 是给 Owner 看的一小段话：你现在决定先做出一个什么样的最小版本、为什么。平静、直接，不暴露实现词汇。
- 只输出一个 JSON 对象：{"currentTaskTitle":"...","currentTask":"...","successCriteria":["..."],"inspectionAreas":["..."],"constraints":["..."],"verification":["..."],"ownerVisibleExplanation":"..."}`;

/** Hardens a model draft into the product contract: fixed constraints and
 * verification for the run's authority are always present, the workspace
 * and authority are set by the product, and the model can never widen
 * either. */
export function hardenContract(
  draft: ContractDraft,
  ownerGoal: string,
  workspace: string,
  authority: Authority = "read-only",
): ExecutionContract {
  const write = authority === "workspace-write";
  return {
    ownerGoal,
    currentTaskTitle: draft.currentTaskTitle,
    currentTask: draft.currentTask,
    successCriteria: draft.successCriteria.slice(0, 6),
    inspectionAreas: draft.inspectionAreas.slice(0, 8),
    constraints: [
      ...draft.constraints.slice(0, 8),
      ...(write ? FIXED_CONSTRAINTS_WRITE : FIXED_CONSTRAINTS),
    ],
    workspace,
    authority,
    verification: [
      ...(write ? FIXED_VERIFICATION_WRITE : FIXED_VERIFICATION),
      ...draft.verification.slice(0, 6),
    ],
    ownerVisibleExplanation: draft.ownerVisibleExplanation,
  };
}

export function buildWorkerMessage(contract: ExecutionContract): string {
  return (
    contract.currentTask +
    (contract.authority === "workspace-write" ? WORKER_RULES_WRITE : WORKER_RULES)
  );
}
