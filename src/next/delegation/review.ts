import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { extractJsonObject } from "./llm";
import type { ExecutiveReview, RefCheck } from "./types";

/**
 * Executive review (§12): the worker's report is re-graded finding by
 * finding, its citations extracted into checkable references, and its
 * coverage compared against the contract. The executive does NOT redo the
 * worker's audit — it owns judgment, not execution. Ported from the proven
 * ED-0 review layer.
 */

const refSchema = z.object({
  kind: z.enum(["path", "symbol", "text"]),
  path: z.string().min(1),
  needle: z.string().optional(),
});

export const reviewSchema = z.object({
  findings: z
    .preprocess(
      (v) => (Array.isArray(v) ? v.slice(0, 10) : v),
      z.array(
        z.object({
          title: z.string().min(1).max(200),
          detail: z.string().min(1).max(600),
          evidenceStrength: z.enum(["strong", "weak", "speculative"]),
          kind: z.enum(["product", "implementation", "process"]),
          refs: z.array(refSchema).max(6).default([]).catch([]),
        }),
      ),
    )
    .refine((items) => items.length >= 1, "at least one finding"),
  workerMisunderstood: z.preprocess((v) => v ?? false, z.boolean().catch(false)),
  misunderstandingNote: z
    .preprocess((v) => v ?? "", z.string().max(500).catch(""))
    .default(""),
  coveredAreas: z
    .preprocess(
      (v) => (Array.isArray(v) ? v.slice(0, 16) : []),
      z.array(z.string().max(200)),
    )
    .default([]),
  missedAreas: z
    .preprocess(
      (v) => (Array.isArray(v) ? v.slice(0, 16) : []),
      z.array(z.string().max(200)),
    )
    .default([]),
  needsRedelegation: z.preprocess((v) => v ?? false, z.boolean().catch(false)),
  redelegationBrief: z
    .preprocess(
      (v) => (typeof v === "string" && v.trim() ? v : undefined),
      z.string().max(2000).optional(),
    )
    .optional(),
  ownerDecision: z
    .preprocess(
      (v) => (v === null || v === undefined ? null : v),
      z
        .object({
          question: z.string().min(1).max(300),
          optionA: z.object({
            label: z.string().min(1).max(80),
            improves: z.string().max(300).default(""),
          }),
          optionB: z.object({
            label: z.string().min(1).max(80),
            improves: z.string().max(300).default(""),
          }),
        })
        .nullable(),
    )
    .default(null),
  summaryForOwner: z.string().min(1).max(1200),
  uncertaintyForOwner: z
    .preprocess((v) => v ?? "", z.string().min(1).max(600).catch(""))
    .default(""),
});

export function parseReview(raw: string): ExecutiveReview {
  return reviewSchema.parse(extractJsonObject(raw)) as ExecutiveReview;
}

export const REVIEW_SYSTEM = `你是 Prompter 的执行复核层（executive review）。执行者刚交回一份只读审计报告，你代表 Owner 复核它，不替它背书。规则：
- 逐条审视 findings：证据强度由引用决定——有具体文件（和行号/原文）支撑的是 strong，只有推理的是 weak，纯猜测是 speculative。执行者自己的自信不构成证据。
- 每条 finding 给出 refs（最多 6 条）：{"kind":"path","path":"仓库相对路径"} 或 {"kind":"symbol","path":"...","needle":"应在该文件中出现的标识符"} 或 {"kind":"text","path":"...","needle":"引用的原文片段"}。之后会有机械校验逐条核对，核对结果会覆盖你的判断。
- 区分产品/UX 问题（kind=product，影响用户理解与体验）和实现缺陷（kind=implementation）。执行者常见错误是把一类混进另一类。
- 对照 contract.inspectionAreas（若为空则依据 contract.currentTask 里要求覆盖的方面）找执行者漏掉的方面（missedAreas）。
- workerMisunderstood：执行者是否把这个产品理解错了（misunderstandingNote 说明它理解成了什么、实际是什么）。
- needsRedelegation 只有在审计明显不完整或关键结论缺证据、且执行者自己能补上时才是 true，并给出 redelegationBrief（继续同一个会话追问的具体任务）。轻微不完美不算。
- ownerDecision：只有当证据指向两个都值得做、但 Owner 必须选先做哪个的产品级取舍（目标、方向、优先级属于 Owner 意图）时才给出，否则为 null。question 一句话；optionA/optionB 各是 {"label":"选项名","improves":"改善什么、依据什么证据"}。执行层面的选择（先看哪块代码、要不要跑测试、要不要继续查、要不要再派一轮）永远不算 Owner 决策，必须为 null。
- summaryForOwner：给 Owner 的中文总结——项目现在怎么样、什么问题证据最硬、什么还拿不准、下一步建议。直接、具体、不堆术语。
- 只输出一个 JSON 对象，字段结构如下（全部字段必须存在，没有内容的按类型给空值）：
{"findings":[{"title":"...","detail":"...","evidenceStrength":"strong|weak|speculative","kind":"product|implementation|process","refs":[{"kind":"path","path":"..."}]}],"workerMisunderstood":false,"misunderstandingNote":"","coveredAreas":["..."],"missedAreas":["..."],"needsRedelegation":false,"redelegationBrief":"","ownerDecision":null,"summaryForOwner":"...","uncertaintyForOwner":"..."}`;

/**
 * Mechanical verification of one citation against the workspace. The check
 * itself is read-only and strictly contained: a reference that escapes the
 * authorized workspace is "refuted" without being read.
 */
export function checkRef(
  workspace: string,
  ref: { kind: string; path: string; needle?: string },
): RefCheck["result"] {
  const abs = path.resolve(workspace, ref.path);
  const root = path.resolve(workspace);
  if (abs !== root && !abs.startsWith(root + path.sep)) return "refuted";
  if (!existsSync(abs)) return "refuted";
  if (ref.kind === "path" || !ref.needle) return "verified";
  try {
    const content = readFileSync(abs, "utf8");
    const needle = ref.needle.slice(0, 200);
    const normalize = (s: string) => s.replace(/\s+/g, " ");
    return normalize(content).includes(normalize(needle))
      ? "verified"
      : "refuted";
  } catch {
    return "unverifiable";
  }
}

export function verifyFindings(
  workspace: string,
  review: ExecutiveReview,
): RefCheck[] {
  return review.findings.flatMap((finding) =>
    finding.refs.map((ref) => ({
      finding: finding.title,
      ref,
      result: checkRef(workspace, ref),
    })),
  );
}
