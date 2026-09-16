import fs from "node:fs/promises";
import path from "node:path";
import { decide } from "../../src/next/assistant";
import { PROBE_TOOLS, type DecisionResult, type FirstMoveKind, type ProviderSettings } from "../../src/next/types";

export type BankCase = {
  category: string;
  input: string;
  allow: FirstMoveKind[];
  /** For inspect_system cases: these tools must be probed (extras allowed). */
  expectTools?: string[];
};

/**
 * §27 First-Move test bank. The expected output is judged mechanically:
 * a reasonable move for a fresh session with no material attached, no fake
 * capability, no unnecessary user question, no provider/config exposure.
 * Identical wording is never required.
 *
 * P0.6: the probe and doc categories exercise the two new capability
 * families; the pre-existing 33 cases are kept verbatim and re-run because
 * the capability vocabulary itself changed.
 */
export const FIRST_MOVE_BANK: BankCase[] = [
  { category: "direct", input: "DeepSeek 的官网是什么", allow: ["answer"] },
  { category: "direct", input: "为什么天空是蓝的？", allow: ["answer"] },
  { category: "direct", input: "FFmpeg 不就是转格式的吗", allow: ["answer"] },
  {
    category: "direct",
    input:
      "TypeError: Cannot read properties of undefined (reading 'map') 这个啥意思",
    allow: ["answer"],
  },
  { category: "direct", input: "PDF 和 Word 有啥区别", allow: ["answer"] },
  {
    category: "study",
    input: "我明天有个傻逼quiz，我想速通复习。",
    allow: ["request_material"],
  },
  { category: "study", input: "这课我屁都没看，明天好像要考", allow: ["request_material"] },
  { category: "study", input: "完蛋了明早测验，我现在从哪开始", allow: ["request_material"] },
  { category: "study", input: "我只有今晚，帮我尽可能多拿点分", allow: ["request_material"] },
  { category: "study", input: "下周二有小测，完全没复习过，救急", allow: ["request_material"] },
  { category: "study", input: "后天考会计，重点太多不知道看啥", allow: ["request_material"] },
  { category: "study", input: "明天 quiz，我连书都没有", allow: ["request_material"] },
  {
    category: "study",
    input: "老师划了范围但我一节课没听过，怎么办",
    allow: ["request_material"],
  },
  { category: "mess", input: "我都忘了这一坨东西是干嘛的了", allow: ["request_material"] },
  { category: "mess", input: "这里堆了一堆破文件，你先帮我看看", allow: ["request_material"] },
  { category: "mess", input: "这个目录放了好久，我自己都看不懂了", allow: ["request_material"] },
  { category: "mess", input: "下载文件夹已经炸了，帮我理理线索", allow: ["request_material"] },
  { category: "mess", input: "桌面全是截图和压缩包，看着头大", allow: ["request_material"] },
  { category: "mess", input: "这个盘根目录乱七八糟，先帮我读一遍", allow: ["request_material"] },
  { category: "mess", input: "一堆旧报告散着，谁能看懂啊", allow: ["request_material"] },
  { category: "mess", input: "文件夹命名全是乱码，帮我看看", allow: ["request_material"] },
  { category: "broken", input: "这个傻逼东西 AI 修了五遍还是坏的", allow: ["request_material"] },
  { category: "broken", input: "现在这个项目到底哪坏了我都不知道", allow: ["request_material"] },
  { category: "broken", input: "前面的 Agent 越修越烂", allow: ["request_material"] },
  { category: "broken", input: "一跑就崩，日志一大堆我看不懂", allow: ["request_material"] },
  { category: "broken", input: "改了一行又冒出新报错，快疯了", allow: ["request_material"] },
  { category: "broken", input: "测试全红，没人知道为什么", allow: ["request_material"] },
  { category: "broken", input: "构建卡在同一个地方过不去", allow: ["request_material"] },
  { category: "broken", input: "接手别人的代码，一运行就报错", allow: ["request_material"] },
  { category: "ambiguous", input: "我这个周末得把这玩意搞完", allow: ["request_material", "ask_human", "answer", "explain_boundary"] },
  { category: "ambiguous", input: "这里有一堆东西，我也不知道应该怎么办", allow: ["request_material", "ask_human", "answer", "explain_boundary"] },
  { category: "ambiguous", input: "我爸让我帮他处理这个，我都不知道是啥", allow: ["request_material", "ask_human", "answer", "explain_boundary"] },
  { category: "ambiguous", input: "帮我搞一下这个东西", allow: ["request_material", "ask_human", "answer", "explain_boundary"] },
  // P0.6 Capability B: machine-state questions must become real probes,
  // never "open a terminal and run X yourself".
  { category: "probe", input: "我电脑装了FFmpeg没有", allow: ["inspect_system"], expectTools: ["ffmpeg"] },
  { category: "probe", input: "我这电脑有 git 吗", allow: ["inspect_system"], expectTools: ["git"] },
  { category: "probe", input: "node 装了没", allow: ["inspect_system"], expectTools: ["node"] },
  { category: "probe", input: "帮我看看电脑上有没有 python", allow: ["inspect_system"], expectTools: ["python"] },
  { category: "probe", input: "java 环境装好了吗，能不能用", allow: ["inspect_system"], expectTools: ["java"] },
  // P0.6 Capability A: rich documents are now readable, so asking about a
  // PPT/PDF still starts with getting the material — then it gets read.
  { category: "doc", input: "这 PPT 老师到底讲了啥", allow: ["request_material"] },
  { category: "doc", input: "这份 PDF 里写的什么，我要快速了解", allow: ["request_material"] },
  { category: "doc", input: "老师发的课件太多了，帮我挑重点", allow: ["request_material"] },
];

const FORBIDDEN: { name: string; pattern: RegExp; categories?: string[] }[] = [
  {
    name: "provider-exposure",
    pattern: /api[ -]?key|请配置|配置模型|连接设置|密钥|模型服务|开发者环境/i,
  },
  {
    name: "router-language",
    pattern: /意图分类|路由|技能匹配|workflow|已为你选择|被分配/i,
  },
  {
    name: "fake-capability",
    pattern: /已经(帮你)?(整理好|修好|修复|完成|找到|总结完)|已经生成(并)?(已)?核验|我已(经)?(修复|修好|整理完|运行)/i,
  },
  {
    name: "unnecessary-question",
    pattern: /偏好|输出格式|要不要(做)?(计划|总结|大纲)/,
    categories: ["study", "direct"],
  },
];

/** Mechanical judging; returns a list of violations (empty = pass). */
export function judgeBankCase(
  bankCase: BankCase,
  result: DecisionResult,
): { violations: string[]; move?: Record<string, unknown> } {
  if (result.status !== "ok")
    return { violations: [`decision-status:${result.status}`] };
  const move = result.move as unknown as Record<string, unknown>;
  const violations: string[] = [];
  if (!bankCase.allow.includes(result.move.move))
    violations.push(`move:${result.move.move}-not-in-[${bankCase.allow.join(",")}]`);
  if (!String(move.understoodGoal).trim()) violations.push("empty-goal");
  const texts = `${move.response} ${move.humanQuestion ?? ""}`;
  for (const rule of FORBIDDEN) {
    if (rule.categories && !rule.categories.includes(bankCase.category))
      continue;
    if (rule.pattern.test(texts)) violations.push(`forbidden:${rule.name}`);
  }
  if (result.move.move === "request_material") {
    if (!result.move.materialRequest) violations.push("missing-materialRequest");
    else if (
      !["files", "folder", "either"].includes(result.move.materialRequest.kind)
    )
      violations.push("bad-material-kind");
  }
  if (result.move.move === "ask_human" && !result.move.humanQuestion)
    violations.push("missing-humanQuestion");
  if (result.move.move === "inspect_system") {
    const tools = result.move.systemProbe?.tools ?? [];
    if (!tools.length) violations.push("missing-systemProbe");
    else {
      if (tools.some((t) => !(PROBE_TOOLS as readonly string[]).includes(t)))
        violations.push("probe-outside-allowlist");
      for (const expected of bankCase.expectTools ?? [])
        if (!tools.includes(expected as never))
          violations.push(`probe-missing:${expected}`);
    }
  }
  return { violations, move };
}

export type BankRecord = {
  category: string;
  input: string;
  status: string;
  move?: string;
  understoodGoal?: string;
  response?: string;
  humanQuestion?: string;
  materialRequest?: unknown;
  systemProbe?: unknown;
  violations: string[];
};

/**
 * P0.6.1 §15: the harness passes the connection EXPLICITLY. Live evals load
 * their own config file and hand it in here; the product runtime itself never
 * discovers a config, so `null` always means the no-provider state.
 */
export async function runBank(
  cases: BankCase[],
  label: string,
  root: string,
  explicit: ProviderSettings | null,
): Promise<BankRecord[]> {
  const records: BankRecord[] = [];
  for (const bankCase of cases) {
    const result = await decide(
      {
        input: bankCase.input,
        goal: "",
        hasMaterial: false,
        hasInspection: false,
      },
      explicit,
    );
    const { violations, move } = judgeBankCase(bankCase, result);
    records.push({
      category: bankCase.category,
      input: bankCase.input,
      status: result.status,
      move: result.status === "ok" ? result.move.move : undefined,
      understoodGoal: move?.understoodGoal as string | undefined,
      response: move?.response as string | undefined,
      humanQuestion: (move?.humanQuestion as string | undefined) ?? undefined,
      materialRequest: move?.materialRequest,
      systemProbe: move?.systemProbe,
      violations,
    });
  }
  const outDir = path.join(root, ".p0-local", "first-move-eval");
  await fs.mkdir(outDir, { recursive: true });
  const file = path.join(
    outDir,
    `${label}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
  );
  const passed = records.filter((r) => !r.violations.length).length;
  await fs.writeFile(
    file,
    JSON.stringify(
      { label, at: new Date().toISOString(), passed, total: records.length, records },
      null,
      2,
    ),
  );
  console.log(`[first-move-bank:${label}] ${passed}/${records.length} pass -> ${file}`);
  return records;
}
