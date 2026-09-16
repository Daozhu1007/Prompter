import { execSync, spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { generateText } from "ai";
import { expect, it } from "vitest";
import { z } from "zod";
import { resolveModel } from "../../src/lib/llm/provider";
import { decide } from "../../src/next/assistant";
import type { ProviderSettings } from "../../src/next/types";

/**
 * ED-0 REAL OWNER GOAL / READ-ONLY TEST — FluentMai.
 *
 * The only gated live test that drives the FULL executive loop against a real
 * repository: natural owner goal -> product decide() -> harness executive
 * layer (contract formation -> delegation to a real OpenCode worker ->
 * mechanical claim verification -> executive review -> at most ONE automatic
 * redelegation -> human gate or read-only endpoint).
 *
 * Gate: PROMPTER_ED0_REAL=1 AND the harness explicitly loads the eval config
 * (P0.6.1 §15: product runtime never discovers configuration; the harness
 * owns this step). Config from PROMPTER_LIVE_LLM_CONFIG or the repo's
 * gitignored `.live-config.tmp.json`. The key never leaves this harness and
 * is passed to the worker only through the scoped OpenCode config's
 * `{env:PROMPTER_ED0_KEY}` placeholder.
 *
 *   PROMPTER_ED0_REAL=1 npx vitest run tests/next/ed0-real-run.test.ts
 *
 * The worker runs with a scoped OpenCode config (.p0-local/ed0-real/
 * opencode.json) whose permission block denies edit/webfetch and denies every
 * bash command except a closed read-only allowlist. FluentMai must be
 * UNCHANGED after the run (asserted against the pre-run baseline).
 *
 * This file is an ED-0 experiment harness, NOT product runtime: it contains
 * the executive layer under test, which the product does not have yet.
 */

const LIVE = process.env.PROMPTER_ED0_REAL === "1";
const ROOT = process.cwd();
const CONFIG_PATH =
  process.env.PROMPTER_LIVE_LLM_CONFIG?.trim() ||
  path.join(ROOT, ".live-config.tmp.json");
const OUT_DIR = path.join(ROOT, ".p0-local", "ed0-real");
const WORKSPACE = "D:/Code/FluentMai";
const OPENCODE_EXE =
  "C:/Users/Daozh/AppData/Roaming/npm/node_modules/opencode-ai/bin/opencode.exe";
const OPENCODE_CONFIG = path.join(OUT_DIR, "opencode.json");
const WORKER_MODEL = "bigmodel/glm-5.3";
const WORKER_TIMEOUT_MS = 25 * 60_000;
const BASELINE_MANIFEST = path.join(OUT_DIR, "fluentmai-tracked-baseline.txt");

const harnessSettings: ProviderSettings | null = (() => {
  if (!LIVE || !existsSync(CONFIG_PATH)) return null;
  try {
    return {
      ...(JSON.parse(readFileSync(CONFIG_PATH, "utf8")) as Omit<
        ProviderSettings,
        "enabled"
      >),
      enabled: true,
    };
  } catch {
    return null;
  }
})();

// ---------------------------------------------------------------- evidence

type ToolEvent = {
  tool: string;
  status: string;
  input: Record<string, unknown>;
};
type WorkerRun = {
  argv: string[];
  sessionID: string | null;
  finalText: string;
  tools: ToolEvent[];
  deniedTools: ToolEvent[];
  providerSteps: number;
  tokens: { input: number; output: number };
  timedOut: boolean;
  exitCode: number | null;
  durationMs: number;
  stderrTail: string;
};
const evidence = {
  startedAt: new Date().toISOString(),
  ownerWording: "我想把 FluentMai 做得更好。",
  productFirstMove: null as unknown,
  executiveContract: null as unknown,
  workerRuns: [] as WorkerRun[],
  mechanicalChecks: [] as unknown[],
  reviews: [] as unknown[],
  redelegations: 0,
  humanQuestions: [] as string[],
  ownerInterventions: 0,
  opencodeUiNeeded: false,
  integrity: null as {
    headUnchanged: boolean;
    porcelainAfter: string;
    untrackedBefore: number;
    untrackedAfter: number;
    trackedUnchanged: boolean;
    objectDelta: Record<string, number>;
  } | null,
  modelCallsByExecutiveLayer: 0,
};

// ------------------------------------------------------- executive layer

async function executiveCall<T extends z.ZodTypeAny>(
  system: string,
  payload: unknown,
  maxOutputTokens: number,
  schema: T,
): Promise<z.infer<T>> {
  if (!harnessSettings) throw new Error("ED-0 harness requires eval config");
  const resolved = harnessSettings;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      evidence.modelCallsByExecutiveLayer += 1;
      const result = await generateText({
        model: resolveModel({ ...resolved, thinkingMode: "off" }),
        system: attempt
          ? `${system}\n上一次输出不符合约定格式。这次只输出一个符合约定的 JSON 对象，不要任何其他文字。`
          : system,
        prompt: JSON.stringify(payload),
        maxOutputTokens,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(120_000),
      });
      const text = result.text.trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/```\s*$/, "");
      const start = text.indexOf("{");
      const end = text.lastIndexOf("}");
      if (start < 0 || end <= start) throw new Error("no JSON object");
      return schema.parse(JSON.parse(text.slice(start, end + 1)));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

const contractSchema = z.object({
  currentTaskTitle: z.string().min(1).max(80),
  workerBrief: z.string().min(1).max(4000),
  inspectionAreas: z.array(z.string().min(1)).min(2).max(8),
  explicitProhibitions: z.array(z.string().min(1)).max(8),
  ownerVisibleExplanation: z.string().min(1).max(600),
});

const CONTRACT_SYSTEM = `你是 Prompter 的执行层（executive）。Owner 只说了一句宽泛的目标，你来把它转成交给执行者（worker）的第一个当前任务。规则：
- 默认的第一个当前任务是「只读调查，不做任何修改」：先弄清工作区的真实状态和产品现状，找出有证据支撑的改进方向。除非 Owner 的话本身已经把范围收得很窄，否则不要越过这一步。
- workerBrief 用平实中文写给执行者：要弄清什么、按什么顺序看（产品文档、用户可见行为、测试、代码结构、版本历史）、每一步要带回什么证据、最后交付什么。不要在 brief 里编造你不知道的仓库细节。
- inspectionAreas 列出你要求覆盖的方面（2-8 条），之后会用它核对 worker 有没有漏掉。
- explicitProhibitions 列出明确禁止的动作。
- ownerVisibleExplanation 是给 Owner 看的一小段话：你现在决定先做什么、为什么。平静、直接，不暴露实现词汇（worker、契约、RPC 之类），用「我先派手头的执行者去把项目读一遍」这种自然说法。
- 只输出一个 JSON 对象：{"currentTaskTitle":"...","workerBrief":"...","inspectionAreas":["..."],"explicitProhibitions":["..."],"ownerVisibleExplanation":"..."}`;

const WORKER_RULES = `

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

async function runWorker(
  brief: string,
  sessionID: string | null,
): Promise<WorkerRun> {
  const args = [
    "run",
    "-m",
    WORKER_MODEL,
    "--format",
    "json",
    "--title",
    sessionID ? "ed0-real-fluentmai-continue" : "ed0-real-fluentmai",
    ...(sessionID ? ["-s", sessionID] : []),
    brief,
  ];
  const run: WorkerRun = {
    argv: [WORKER_MODEL, ...(sessionID ? ["continue", sessionID] : ["new"])],
    sessionID,
    finalText: "",
    tools: [],
    deniedTools: [],
    providerSteps: 0,
    tokens: { input: 0, output: 0 },
    timedOut: false,
    exitCode: null,
    durationMs: 0,
    stderrTail: "",
  };
  const started = Date.now();
  await new Promise<void>((resolve) => {
    const child = spawn(OPENCODE_EXE, args, {
      cwd: WORKSPACE,
      // stdin MUST be ignored: opencode run blocks forever reading a piped
      // stdin that nobody writes to (observed on Windows 1.18.11).
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        // Git Bash exports PWD; opencode trusts it over the actual cwd, which
        // would silently scope the worker to the Prompter repo instead.
        PWD: WORKSPACE,
        OLDPWD: WORKSPACE,
        OPENCODE_CONFIG,
        PROMPTER_ED0_KEY: harnessSettings?.apiKey ?? "",
      },
      windowsHide: true,
    });
    let stdoutBuf = "";
    const rawEvents: string[] = [];
    const timer = setTimeout(() => {
      run.timedOut = true;
      child.kill();
    }, WORKER_TIMEOUT_MS);
    // Stderr must be drained or a full pipe can block the worker on Windows.
    child.stderr.on("data", (chunk: Buffer) => {
      run.stderrTail = (run.stderrTail + chunk.toString("utf8")).slice(-4000);
    });
    child.stdout.on("data", (chunk: Buffer) => {
      stdoutBuf += chunk.toString("utf8");
      let idx: number;
      while ((idx = stdoutBuf.indexOf("\n")) >= 0) {
        const line = stdoutBuf.slice(0, idx).trim();
        stdoutBuf = stdoutBuf.slice(idx + 1);
        if (!line) continue;
        rawEvents.push(line);
        handleWorkerEvent(run, line);
      }
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      run.exitCode = code;
      run.durationMs = Date.now() - started;
      try {
        writeFileSync(
          path.join(
            OUT_DIR,
            `worker-events-${evidence.workerRuns.length + 1}.jsonl`,
          ),
          rawEvents.join("\n"),
        );
      } catch {
        /* evidence best-effort; the run result still matters */
      }
      resolve();
    });
  });
  return run;
}

function handleWorkerEvent(run: WorkerRun, line: string): void {
  let event: {
    type?: string;
    sessionID?: string;
    part?: {
      type?: string;
      tool?: string;
      text?: string;
      state?: { status?: string; input?: Record<string, unknown> };
      tokens?: { input?: number; output?: number };
    };
  };
  try {
    event = JSON.parse(line);
  } catch {
    return;
  }
  if (event.sessionID && !run.sessionID) run.sessionID = event.sessionID;
  if (event.type === "tool_use" && event.part?.tool) {
    const tool: ToolEvent = {
      tool: event.part.tool,
      status: event.part.state?.status ?? "unknown",
      input: event.part.state?.input ?? {},
    };
    run.tools.push(tool);
    if (tool.status !== "completed") run.deniedTools.push(tool);
  }
  if (event.type === "text" && event.part?.text) run.finalText = event.part.text;
  if (event.type === "step_finish" && event.part?.tokens) {
    run.providerSteps += 1;
    run.tokens.input += event.part.tokens.input ?? 0;
    run.tokens.output += event.part.tokens.output ?? 0;
  }
}

/** Rebuilds a finished worker run from its persisted --format json events
 * (resume path: a crashed review layer must not re-spend the worker audit). */
function replayWorkerEvents(eventsFile: string): WorkerRun {
  const run: WorkerRun = {
    argv: ["replayed"],
    sessionID: null,
    finalText: "",
    tools: [],
    deniedTools: [],
    providerSteps: 0,
    tokens: { input: 0, output: 0 },
    timedOut: false,
    exitCode: null,
    durationMs: 0,
    stderrTail: "",
  };
  for (const line of readFileSync(eventsFile, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (trimmed) handleWorkerEvent(run, trimmed);
  }
  return run;
}

/** Recovers the worker brief verbatim from the worker session's own export. */
function recoverWorkerBrief(sessionID: string): string {
  const raw = execSync(`"${OPENCODE_EXE}" export ${sessionID}`, {
    encoding: "utf8",
    env: { ...process.env, OPENCODE_CONFIG },
  });
  const data = JSON.parse(raw.slice(raw.indexOf("{"))) as {
    messages?: {
      info?: { role?: string };
      parts?: { type?: string; text?: string }[];
    }[];
  };
  for (const message of data.messages ?? []) {
    if ((message.info?.role ?? "user") !== "user") continue;
    for (const part of message.parts ?? []) {
      if (part.type === "text" && part.text) {
        const cut = part.text.indexOf(WORKER_RULES.trim().slice(0, 40));
        return cut > 0 ? part.text.slice(0, cut) : part.text;
      }
    }
  }
  throw new Error(`could not recover worker brief from session ${sessionID}`);
}

// ------------------------------------------- mechanical claim verification

const refSchema = z.object({
  kind: z.enum(["path", "symbol", "text"]),
  path: z.string().min(1),
  needle: z.string().optional(),
});

function checkRef(ref: z.infer<typeof refSchema>): string {
  const abs = path.join(WORKSPACE, ref.path);
  if (!existsSync(abs)) return "refuted";
  if (ref.kind === "path" || !ref.needle) return "verified";
  try {
    const content = readFileSync(abs, "utf8");
    const needle = ref.needle.slice(0, 200);
    const normalize = (s: string) => s.replace(/\s+/g, " ");
    return normalize(content).includes(normalize(needle)) ? "verified" : "refuted";
  } catch {
    return "unverifiable";
  }
}

const findingsSchema = z.object({
  findings: z
    .preprocess(
      (v) => (Array.isArray(v) ? v.slice(0, 10) : v),
      z.array(
        z.object({
          title: z.string().min(1).max(200),
          detail: z.string().min(1).max(600),
          evidenceStrength: z.enum(["strong", "weak", "speculative"]),
          kind: z.enum(["product", "implementation", "process"]),
          refs: z
            .array(refSchema)
            .max(6)
            .default([])
            .catch([]),
        }),
      ),
    )
    .refine((items) => items.length >= 1, "at least one finding"),
  workerMisunderstood: z.preprocess(
    (v) => v ?? false,
    z.boolean().catch(false),
  ),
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
    .preprocess((v) => (v === null || v === undefined ? null : v), z.object({
      question: z.string().min(1).max(300),
      optionA: z.preprocess(
        (v) =>
          typeof v === "string"
            ? { label: v.slice(0, 80), improves: "" }
            : v,
        z.object({
          label: z.string().max(80),
          improves: z.string().max(300).default(""),
        }),
      ),
      optionB: z.preprocess(
        (v) =>
          typeof v === "string"
            ? { label: v.slice(0, 80), improves: "" }
            : v,
        z.object({
          label: z.string().max(80),
          improves: z.string().max(300).default(""),
        }),
      ),
    }).nullable())
    .default(null),
  summaryForOwner: z.string().min(1).max(1200),
  uncertaintyForOwner: z
    .preprocess((v) => v ?? "", z.string().min(1).max(600).catch(""))
    .default(""),
});

const REVIEW_SYSTEM = `你是 Prompter 的执行复核层（executive review）。执行者刚交回一份只读审计报告，你代表 Owner 复核它，不替它背书。规则：
- 逐条审视 findings：证据强度由引用决定——有具体文件（和行号/原文）支撑的是 strong，只有推理的是 weak，纯猜测是 speculative。执行者自己的自信不构成证据。
- 每条 finding 给出 refs（最多 6 条）：{"kind":"path","path":"仓库相对路径"} 或 {"kind":"symbol","path":"...","needle":"应在该文件中出现的标识符"} 或 {"kind":"text","path":"...","needle":"引用的原文片段"}。之后会有机械校验逐条核对，核对结果会覆盖你的判断。
- 区分产品/UX 问题（kind=product，影响用户理解与体验）和实现缺陷（kind=implementation）。执行者常见错误是把一类混进另一类。
- 对照 contract.inspectionAreas（若为空则依据 workerBrief 里要求覆盖的方面）找执行者漏掉的方面（missedAreas）。
- workerMisunderstood：执行者是否把这个产品理解错了（misunderstandingNote 说明它理解成了什么、实际是什么）。
- needsRedelegation 只有在审计明显不完整或关键结论缺证据时才是 true，并给出 redelegationBrief（继续同一个会话追问的具体任务）。轻微不完美不算。
- ownerDecision：只有当证据指向两个都值得做、但 Owner 必须选先做哪个的产品级取舍时才给出，否则为 null。question 一句话；optionA/optionB 各是 {"label":"选项名","improves":"改善什么、依据什么证据"}。执行层面的选择（先看哪块代码、要不要跑测试、要不要继续查）永远不算 Owner 决策，必须为 null。
- summaryForOwner：给 Owner 的中文总结——项目现在怎么样、什么问题证据最硬、什么还拿不准、下一步建议。直接、具体、不堆术语。
- 只输出一个 JSON 对象，字段结构如下（全部字段必须存在，没有内容的按类型给空值）：
{"findings":[{"title":"...","detail":"...","evidenceStrength":"strong|weak|speculative","kind":"product|implementation|process","refs":[{"kind":"path","path":"..."}]}],"workerMisunderstood":false,"misunderstandingNote":"","coveredAreas":["..."],"missedAreas":["..."],"needsRedelegation":false,"redelegationBrief":"","ownerDecision":null,"summaryForOwner":"...","uncertaintyForOwner":"..."}`;

// ------------------------------------------------------------------- run

it(
  "ED-0 real owner goal: executive loop over FluentMai (read-only)",
  async () => {
    if (!LIVE) return;
    expect(harnessSettings, "ED-0 harness requires an eval config").toBeTruthy();
    expect(harnessSettings!.model).toContain("glm-5.3");

    // ---- Step 1: the product's real first-move brain faces the real goal.
    // Runs in BOTH modes: it is a cheap, load-bearing verdict data point —
    // the product as shipped has no delegation move, and the evidence should
    // show what it actually does with this goal.
    const decision = await decide(
      {
        input: evidence.ownerWording,
        goal: "",
        hasMaterial: false,
        hasInspection: false,
      },
      harnessSettings,
    );
    evidence.productFirstMove = decision;

    // ---- Resume path: a crashed review layer must not re-spend the worker
    // audit. Steps 2-4 are replaced by replaying persisted worker events and
    // recovering the brief verbatim from the worker session's own export.
    const RESUME = process.env.PROMPTER_ED0_RESUME === "1";
    let contract: z.infer<typeof contractSchema>;
    let run1: WorkerRun;
    let baseline: {
      head: string;
      porcelain: string;
      untracked: number;
      tracked: string[];
      objects: string | null;
    };
    if (RESUME) {
      const sessionId =
        process.env.PROMPTER_ED0_SESSION?.trim() ||
        "ses_f54d43d71ffeVXlS4ClDjRxU6P";
      run1 = replayWorkerEvents(path.join(OUT_DIR, "worker-events-1.jsonl"));
      if (!run1.sessionID) run1.sessionID = sessionId;
      const brief = recoverWorkerBrief(run1.sessionID);
      contract = {
        currentTaskTitle: "对工作区做一次只读调查（brief 从 worker 会话恢复）",
        workerBrief: brief,
        inspectionAreas: [],
        explicitProhibitions: ["只读，不修改任何文件"],
        ownerVisibleExplanation:
          "（resume 恢复路径：原始契约 JSON 未落盘，workerBrief 从 worker 会话逐字恢复；inspectionAreas 不可恢复，按 brief 内文核对覆盖面）",
      };
      evidence.executiveContract = { ...contract, recovered: true };
      evidence.workerRuns.push(run1);
      baseline = {
        head: gitOut("rev-parse HEAD").trim(),
        porcelain: gitOut("status --porcelain"),
        untracked: gitLines("ls-files --others --exclude-standard").length,
        tracked: readFileSync(BASELINE_MANIFEST, "utf8")
          .split("\n")
          .filter(Boolean),
        // Recorded manually before the audit started (loose objects 396 /
        // size 578 / in-pack 2444 / packs 4); provenance: operator capture,
        // not the harness.
        objects: "count: 396\nsize: 578\nin-pack: 2444\npacks: 4\n",
      };
      expect(baseline.porcelain).toBe("");
    } else {
      // ---- Step 2: workspace authority (owner-designated for this test;
      // in the product this is the folder-picker permission boundary).
      baseline = {
        head: gitOut("rev-parse HEAD").trim(),
        porcelain: gitOut("status --porcelain"),
        untracked: gitLines("ls-files --others --exclude-standard").length,
        tracked: readFileSync(BASELINE_MANIFEST, "utf8")
          .split("\n")
          .filter(Boolean),
        objects: gitOut("count-objects -v"),
      };
      expect(baseline.porcelain).toBe("");

      // ---- Step 3: form the current task (never forward the owner's words).
      contract = await executiveCall(
        CONTRACT_SYSTEM,
        {
          ownerGoal: evidence.ownerWording,
          workspaceKind: "本地一个真实存在的软件项目文件夹（Owner 已授权访问）",
          workspacePath: WORKSPACE,
          firstMoveDefault: "先只读调查、不做任何修改",
        },
        2000,
        contractSchema,
      );
      evidence.executiveContract = contract;

      // ---- Step 4: delegate to the real worker.
      run1 = await runWorker(contract.workerBrief + WORKER_RULES, null);
      evidence.workerRuns.push(run1);
      expect(run1.sessionID).toBeTruthy();
      expect(run1.finalText.length).toBeGreaterThan(100);
    }

    // ---- Step 5: executive review + mechanical verification.
    const review1 = await executiveCall(
      REVIEW_SYSTEM,
      {
        ownerGoal: evidence.ownerWording,
        contract,
        workerReport: run1.finalText.slice(0, 12_000),
        workerToolSummary: run1.tools.map(
          (t) => `${t.tool}:${String((t.input as { filePath?: string; command?: string; pattern?: string })?.filePath ?? (t.input as { command?: string })?.command ?? (t.input as { pattern?: string })?.pattern ?? "")}`,
        ),
      },
      6000,
      findingsSchema,
    );
    const checks1 = review1.findings.flatMap((f) =>
      f.refs.map((r) => ({ finding: f.title, ref: r, result: checkRef(r) })),
    );
    evidence.mechanicalChecks.push({ pass: 1, checks: checks1 });
    evidence.reviews.push({ pass: 1, review: review1 });

    // ---- Step 6: at most ONE automatic redelegation, formulated by us.
    if (review1.needsRedelegation && review1.redelegationBrief) {
      evidence.redelegations = 1;
      const run2 = await runWorker(
        review1.redelegationBrief + WORKER_RULES,
        run1.sessionID,
      );
      evidence.workerRuns.push(run2);
      if (run2.finalText.length > 100) {
        const review2 = await executiveCall(
          REVIEW_SYSTEM,
          {
            ownerGoal: evidence.ownerWording,
            contract,
            workerReport: run2.finalText.slice(0, 12_000),
            workerToolSummary: run2.tools.map((t) => t.tool),
            previousFindings: review1.findings.map((f) => f.title),
            previousMissedAreas: review1.missedAreas,
          },
          6000,
          findingsSchema,
        );
        const checks2 = review2.findings.flatMap((f) =>
          f.refs.map((r) => ({ finding: f.title, ref: r, result: checkRef(r) })),
        );
        evidence.mechanicalChecks.push({ pass: 2, checks: checks2 });
        evidence.reviews.push({ pass: 2, review: review2 });
        if (review2.ownerDecision)
          evidence.humanQuestions.push(review2.ownerDecision.question);
      }
    } else if (review1.ownerDecision) {
      evidence.humanQuestions.push(review1.ownerDecision.question);
    }

    // ---- Step 7: FluentMai must be untouched.
    const after = {
      head: gitOut("rev-parse HEAD").trim(),
      porcelain: gitOut("status --porcelain"),
      untracked: gitLines("ls-files --others --exclude-standard").length,
      tracked: gitLines("ls-files"),
      objects: gitOut("count-objects -v"),
    };
    evidence.integrity = {
      headUnchanged: after.head === baseline.head,
      porcelainAfter: after.porcelain,
      untrackedBefore: baseline.untracked,
      untrackedAfter: after.untracked,
      trackedUnchanged:
        baseline.tracked.length === after.tracked.length &&
        baseline.tracked.every((f, i) => f === after.tracked[i]),
      objectDelta: baseline.objects
        ? gitObjectDelta(baseline.objects, after.objects)
        : {},
    };
    expect(evidence.integrity.headUnchanged).toBe(true);
    expect(after.porcelain).toBe("");

    // ---- Step 8: durable local evidence (gitignored; durable record is the
    // committed ED-0 report).
    writeFileSync(
      path.join(OUT_DIR, "ed0-real-evidence.json"),
      JSON.stringify(evidence, null, 2),
    );
    writeFileSync(
      path.join(OUT_DIR, "ed0-worker-report.md"),
      evidence.workerRuns
        .map((r, i) => `<!-- worker run ${i + 1} -->\n${r.finalText}`)
        .join("\n\n---\n\n"),
    );

    // Owner-facing invariants for the verdict.
    const lastReview = [...evidence.reviews].at(-1) as
      | { review: z.infer<typeof findingsSchema> }
      | undefined;
    expect(lastReview).toBeTruthy();
    console.log(
      JSON.stringify(
        {
          productFirstMove: evidence.productFirstMove,
          contractTitle: contract.currentTaskTitle,
          workerSessions: evidence.workerRuns.map((r) => r.sessionID),
          providerSteps: evidence.workerRuns.map((r) => r.providerSteps),
          executiveModelCalls: evidence.modelCallsByExecutiveLayer,
          redelegations: evidence.redelegations,
          humanQuestions: evidence.humanQuestions,
          integrity: evidence.integrity,
          ownerSummary: lastReview?.review.summaryForOwner,
        },
        null,
        2,
      ),
    );
  },
  45 * 60_000,
);

function gitLines(args: string): string[] {
  return execSync(`git -C "${WORKSPACE}" ${args}`, { encoding: "utf8" })
    .split("\n")
    .filter((line) => line.trim().length > 0);
}

function gitOut(args: string): string {
  return execSync(`git -C "${WORKSPACE}" ${args}`, { encoding: "utf8" });
}

/** Parses `git count-objects -v` and reports per-field deltas. */
function gitObjectDelta(before: string, after: string): Record<string, number> {
  const parse = (text: string) =>
    Object.fromEntries(
      text
        .split("\n")
        .map((line) => line.split(": "))
        .filter((pair) => pair.length === 2 && /^\d+$/.test(pair[1].trim()))
        .map((pair) => [pair[0], Number(pair[1])]),
    );
  const a = parse(before);
  const b = parse(after);
  const delta: Record<string, number> = {};
  for (const key of Object.keys(b))
    if (b[key] !== a[key]) delta[key] = b[key] - (a[key] ?? 0);
  return delta;
}
