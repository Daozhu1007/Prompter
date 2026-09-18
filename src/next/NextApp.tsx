"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Markdown } from "../components/Markdown";
import { directAnswer } from "./direct";
import { handoff } from "./inspection";
import type { DelegationPublicState } from "./delegation/types";
import type {
  GoalMoveOutcome,
  GoalPublicState,
  StewardDecision,
} from "./steward/types";
import type {
  DecisionResult,
  Evidence,
  FirstMove,
  Inspection,
  MoveContext,
  IntelligenceStatus,
  Preview,
  ProbeResult,
  ProviderSettings,
  Receipt,
  Scope,
} from "./types";
import s from "./next.module.css";

const SETTINGS = "prompter-next.p0.connection";
// P0.6.1 owner-test convenience: the non-secret recommended values may be
// prefilled, but the API Key must stay blank until the Owner types it.
const PILOT_FIELDS = {
  provider: "openai-compatible" as const,
  baseURL: "https://open.bigmodel.cn/api/coding/paas/v4",
  model: "glm-5.3-flash",
};
const initialSettings: ProviderSettings = {
  enabled: false,
  provider: "openai-compatible",
  model: "",
  apiKey: "",
  baseURL: "",
};
type Turn =
  | { id: number; role: "user"; text: string }
  | {
      id: number;
      role: "prompter";
      kind: "answer";
      text: string;
      link?: { label: string; url: string };
    }
  | { id: number; role: "prompter"; kind: "move"; move: FirstMove }
  | {
      id: number;
      role: "prompter";
      kind: "probe";
      results: ProbeResult[];
    }
  | {
      id: number;
      role: "prompter";
      kind: "note";
      text: string;
      retryInput?: string;
    };
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never;
type TurnDraft = DistributiveOmit<Turn, "id">;

function Icon({
  name,
  size = 20,
}: {
  name:
    | "plus"
    | "folder"
    | "arrow"
    | "shield"
    | "check"
    | "close"
    | "sun"
    | "settings"
    | "history";
  size?: number;
}) {
  const paths = {
    plus: "M12 5v14M5 12h14",
    folder: "M3 7V5h6l2 2h10v13H3V7Z",
    arrow: "M5 12h14m-6-6 6 6-6 6",
    shield: "M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Zm-4 9 3 3 5-6",
    check: "m5 12 4 4L19 6",
    close: "m6 6 12 12M6 18 18 6",
    sun: "M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
    settings: "M4 7h16M4 17h16M8 4v6m8 4v6",
    history: "M3 8V3m0 5h5M3 8a9 9 0 1 1-.5 4M12 7v5l3 3",
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
function Fact({ item }: { item: Evidence }) {
  return (
    <li className={s.fact}>
      <p>{item.text}</p>
      {item.sources.length > 0 && (
        <details>
          <summary>
            查看依据 ·{" "}
            {item.sources
              .map((x) => `${x.name}${x.at ? ` · ${x.at}` : x.line ? `:${x.line}` : ""}`)
              .join("、")}
          </summary>
          {item.sources.map((x, i) => (
            <div className={s.source} key={i}>
              <span>
                {x.name}
                {x.at
                  ? ` · ${x.at}`
                  : x.line
                    ? ` · 第 ${x.line} 行`
                    : " · 文件内容校验"}
              </span>
              {x.quote && <blockquote>{x.quote}</blockquote>}
            </div>
          ))}
        </details>
      )}
    </li>
  );
}

/** Deterministic rendering of a finished probe batch: the product observed
 * this, not the model — observed/inferred/unknown stay separated (§19). */
function ProbeCard({ results }: { results: ProbeResult[] }) {
  const anyFound = results.some((r) => r.status === "found");
  return (
    <section className={s.probeCard} data-probe aria-label="本机检查结果">
      <div className={s.eyebrow}>
        <Icon name="shield" size={17} />
        只读检查这台电脑 · 不安装、不修改、不执行用户脚本
      </div>
      <ul className={s.facts}>
        {results.map((r) => {
          if (r.status === "not-found")
            return (
              <li className={s.fact} key={r.tool}>
                <p>
                  没有在当前 PATH 中找到 <code>{r.tool}</code>。
                </p>
                <p className={s.muted}>
                  这只能说明 Prompter 的运行环境找不到它，不代表这台机器上绝对没有未加入
                  PATH 的安装。
                </p>
              </li>
            );
          if (r.status === "probe-failed")
            return (
              <li className={s.fact} key={r.tool}>
                <p>
                  <code>{r.tool}</code> 的检查没有完成：{r.reason}
                </p>
                <p className={s.muted}>
                  这是检查本身出了问题，不等于「没安装」。
                </p>
              </li>
            );
          return (
            <li className={s.fact} key={r.tool}>
              <p>
                找到 <code>{r.tool}</code>：<code>{r.path}</code>
              </p>
              {r.versionStatus === "ok" && r.version && (
                <p className={s.muted}>版本：{r.version}</p>
              )}
              {r.versionStatus === "failed" && (
                <p className={s.muted}>
                  可执行文件在，但版本号没有读出来（{r.versionDetail}）。
                </p>
              )}
              {r.versionStatus === "skipped" && (
                <p className={s.muted}>{r.versionDetail}</p>
              )}
            </li>
          );
        })}
      </ul>
      <div className={s.qualifications}>
        <section>
          <h3>我根据结果推测的</h3>
          <p>
            {anyFound
              ? "上面找到的安装对日常使用大概率可用；具体某个项目是否用它、用哪个版本，仍以项目自身要求为准。"
              : "这次没有找到可用的安装；如果你确定装过，它可能不在当前 PATH 里。"}
          </p>
        </section>
        <section>
          <h3>我还不能确定的</h3>
          <p>
            检查范围是 Prompter 运行环境的 PATH；其他用户、其他应用自带的副本，以及未加入
            PATH 的安装都查不到。没有运行这些工具做更多验证。
          </p>
        </section>
      </div>
      <p className={s.muted}>
        以上是本机实际检查的直接结果（共 {results.length} 项）；不是模型的猜测，也不会写入或改动任何东西。
      </p>
    </section>
  );
}
function ReceiptView({
  receipt,
  open,
}: {
  receipt: Receipt;
  open: () => void;
}) {
  return (
    <section className={s.receipt} aria-label="操作收据">
      <div className={s.eyebrow}>
        <Icon name={receipt.status === "verified" ? "check" : "shield"} />
        {receipt.status === "verified" ? "已执行 · 已核验" : "尚未核验完成"}
      </div>
      <h2>
        {receipt.status === "verified"
          ? "一份整理副本，已放好。"
          : "这一步没有确认完成。"}
      </h2>
      <p>
        本次可见范围内，其余 {receipt.residue} 项未由我操作。
        {receipt.status === "verified"
          ? "这份原文件的内容也已复核一致。"
          : "未完成部分保留现场，等待复查。"}
      </p>
      <div className={s.rename}>
        <span>{receipt.from}</span>
        <Icon name="arrow" />
        <strong>{receipt.to}</strong>
      </div>
      <p className={s.muted}>{receipt.note}</p>
      <details>
        <summary>核验凭据</summary>
        <p>
          提出 {receipt.proposed} · 写入 {receipt.executed} · 核验{" "}
          {receipt.verified}
        </p>
        <p>记录时间：{new Date(receipt.at).toLocaleString("zh-CN")}</p>
        <p>
          SHA-256：<code>{receipt.digest}</code>
        </p>
        <p>副本位置：{receipt.output}</p>
        <p>
          完整记录保存在同目录的 receipt.json /
          result.json。核验描述的是记录时状态；收据不是整个文件夹的完整性证明。
        </p>
      </details>
      <button className={s.secondary} onClick={open}>
        打开副本与收据 <Icon name="arrow" size={16} />
      </button>
    </section>
  );
}

/** The delegated executive loop, rendered as one Prompter doing the job
 * (§15): human stage lines, one useful question at most, raw backend events
 * confined to Developer Details. */
const ACTIVE_DELEGATION = new Set([
  "awaiting-authority",
  "contracting",
  "working",
  "reviewing",
  "verifying",
  "redelegating",
  "human-gate",
]);
const KIND_LABEL = {
  product: "产品",
  implementation: "实现",
  process: "流程",
} as const;
const STRENGTH_LABEL = {
  strong: "证据充分",
  weak: "证据偏弱",
  speculative: "推测",
} as const;

function DelegationCard({
  state,
  onStop,
  onAnswer,
  onDismiss,
  onRevert,
  onOpen,
  onAccept,
}: {
  state: DelegationPublicState;
  onStop: () => void;
  onAnswer: (choice: "A" | "B") => void;
  onDismiss: () => void;
  onRevert: () => void;
  onOpen: (target: "folder" | "artifact") => void;
  onAccept: () => void;
}) {
  const active = ACTIVE_DELEGATION.has(state.stage);
  const terminal =
    state.stage === "done" ||
    state.stage === "stopped" ||
    state.stage === "failed" ||
    state.stage === "blocked";
  const write = state.authority === "workspace-write";
  // AR-1b: the Owner's accept action — only a finished write run whose
  // changes still exist (not reverted) can be accepted; the manager
  // enforces the same rule.
  const acceptAvailable =
    state.stage === "done" &&
    write &&
    !state.ownerAccepted &&
    !state.revertedAt;
  return (
    <section className={s.delegationCard} data-stage={state.stage} aria-label="执行进度">
      <div className={s.eyebrow}>
        <Icon name="shield" size={17} />
        {active
          ? write
            ? "执行中 · 写入（可恢复）"
            : "执行中 · 只读"
          : write
            ? "已结束 · 写入"
            : "已结束 · 只读"}
      </div>
      <h2>{state.goal}</h2>
      {state.workspaceName && (
        <p className={s.muted}>
          已授权文件夹：{state.workspaceName}
          {write
            ? "（写入授权；开始前的状态已记录，可恢复）"
            : "（只读，未改动）"}
        </p>
      )}
      {state.ownerVisibleExplanation &&
        (state.stage === "contracting" || state.stage === "working") && (
          <div className={s.formatted}>
            <Markdown source={state.ownerVisibleExplanation} />
          </div>
        )}
      {state.stageLine && <p className={s.delegationStage}>{state.stageLine}</p>}
      {state.activityLine && <p className={s.muted}>{state.activityLine}</p>}
      {state.restartedAfterAppRestart && (
        <p className={s.muted}>
          这是上一次打开应用时留下的目标；执行不会在重启后自动恢复。
        </p>
      )}
      {state.stage === "working" && (
        <p className={s.muted}>已进行 {Math.round(state.elapsedMs / 1000)} 秒。</p>
      )}

      {state.stage === "human-gate" && state.gate && (
        <div className={s.gateBlock}>
          <p className={s.question}>{state.gate.question}</p>
          <div className={s.gateOptions}>
            <button
              className={s.primary}
              onClick={() => onAnswer("A")}
            >
              {state.gate.optionA.label}
            </button>
            <button
              className={s.secondary}
              onClick={() => onAnswer("B")}
            >
              {state.gate.optionB.label}
            </button>
          </div>
          <details>
            <summary>两个选项分别改善什么</summary>
            <p>A · {state.gate.optionA.label}：{state.gate.optionA.improves}</p>
            <p>B · {state.gate.optionB.label}：{state.gate.optionB.improves}</p>
          </details>
        </div>
      )}
      {state.stage === "human-gate" && state.gate === null && (
        <p className={s.muted}>正在整理需要你决定的问题…</p>
      )}

      {state.gateAnswer && (
        <p className={s.gateAnswerLine}>
          你的选择已记录：{state.gateAnswer}。这件事先到这里，
          {write
            ? "改动保留在工作区，可随时恢复"
            : "项目没有被改动"}
          ；下一次从这里继续。
        </p>
      )}

      {write && (state.probes.length > 0 || state.stage === "verifying") && (
        <div className={s.delegationReview}>
          <p className={s.muted}>现实核验（产物能不能真的构建/打开）：</p>
          {state.probes.length > 0 ? (
            <ul className={s.facts}>
              {state.probes.map((p, i) => (
                <li className={s.fact} key={i}>
                  <p>
                    {p.ok ? "✓" : "✗"} {p.name}
                    {p.timedOut ? "（超时）" : ""}
                    {" "}
                    <code>{p.command}</code>
                  </p>
                  {!p.ok && p.outputTail && (
                    <p className={s.muted}>输出末尾：{p.outputTail.slice(-400)}</p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className={s.muted}>正在计划核验…</p>
          )}
        </div>
      )}

      {write && state.changes && state.changes.files.length > 0 && (
        <p className={s.muted}>
          改动 {state.changes.files.length} 个文件
          {state.changes.diffstat ? `：${state.changes.diffstat.split("\n").at(-1)}` : ""}
          <details>
            <summary>改动清单</summary>
            {state.changes.files.map((f) => (
              <p key={f} className={s.muted}>
                {f}
              </p>
            ))}
          </details>
        </p>
      )}

      {state.outcome === "unverified" && (
        <div role="alert" className={s.delegationError}>
          核验没有通过（或这次没有适用的机械核验）。按照我的原则，这件事不会被记成「完成」——产物和核验结果都在上面；你可以让我再试一次，或先恢复到开始前的状态。
        </div>
      )}

      {state.ownerAccepted && (
        <p className={s.acceptedLine}>
          你已接受这个结果（{new Date(state.ownerAcceptedAt ?? Date.now()).toLocaleString()}）——以你接受的这一版为准。
        </p>
      )}
      {state.stage === "done" && write && !state.ownerAccepted && !state.revertedAt && (
        <p className={s.muted}>
          核验通过只是我的检查；它是不是你要的，得你亲眼看过才算。
        </p>
      )}

      {state.revertedAt && (
        <p className={s.muted}>
          已恢复到执行开始前的状态（{new Date(state.revertedAt).toLocaleString()}）。
        </p>
      )}
      {!state.revertedAt && state.revertNote && (
        <p className={s.muted}>{state.revertNote}</p>
      )}

      {state.review && (state.stage === "done" || state.stage === "stopped") && (
        <div className={s.delegationReview}>
          <div className={s.formatted}>
            <Markdown source={state.review.summaryForOwner} />
          </div>
          <p className={s.muted}>
            {state.review.counts.strong} 个发现证据充分 ·{" "}
            {state.review.counts.weak} 个偏弱 · {state.review.counts.speculative}{" "}
            个只是推测
            {state.review.findings.some((f) => f.totalRefs > 0) &&
              ` · 引用依据已逐条在本机核对`}
          </p>
          {state.review.findings.length > 0 && (
            <ul className={s.facts}>
              {state.review.findings.map((f, i) => (
                <li className={s.fact} key={i}>
                  <p>
                    <span className={`${s.strengthTag} ${s[`strength_${f.strength}`]}`}>
                      {STRENGTH_LABEL[f.strength]}
                    </span>
                    <span className={s.kindTag}>{KIND_LABEL[f.kind]}</span>
                    {f.title}
                  </p>
                  <p className={s.muted}>{f.detail}</p>
                  {f.totalRefs > 0 && (
                    <p className={s.muted}>
                      依据核对：{f.verifiedRefs}/{f.totalRefs} 条引用在本机得到确认。
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
          {state.review.missedAreas.length > 0 && (
            <p className={s.muted}>
              还有没覆盖到的方面：{state.review.missedAreas.join("、")}。
            </p>
          )}
          {state.review.uncertaintyForOwner && (
            <p className={s.muted}>仍不确定的：{state.review.uncertaintyForOwner}</p>
          )}
        </div>
      )}

      {(state.stage === "failed" || state.stage === "blocked") && state.error && (
        <div role="alert" className={s.delegationError}>
          {state.error}
        </div>
      )}
      {terminal && !state.modelVerified && state.runId && (
        <p className={s.muted}>
          注意：这次执行者会话未能在本机独立核对，结果标记为未核实。
        </p>
      )}

      <div className={s.delegationActions}>
        {terminal && !state.revertedAt && state.openAvailable && state.artifactName && (
          <button className={s.primary} onClick={() => onOpen("artifact")}>
            打开产物（{state.artifactName}） <Icon name="arrow" size={16} />
          </button>
        )}
        {terminal && !state.revertedAt && state.openAvailable && (
          <button className={s.secondary} onClick={() => onOpen("folder")}>
            打开文件夹 <Icon name="arrow" size={16} />
          </button>
        )}
        {acceptAvailable && (
          <button className={s.primary} onClick={onAccept}>
            我看过产物，就用这个 <Icon name="check" size={16} />
          </button>
        )}
        {active && state.stage !== "awaiting-authority" && (
          <button className={s.secondary} onClick={onStop}>
            停止 <Icon name="close" size={16} />
          </button>
        )}
        {terminal && state.revertAvailable && (
          <button className={s.secondary} onClick={onRevert}>
            恢复到开始前的状态 <Icon name="history" size={16} />
          </button>
        )}
        {terminal && (
          <button className={s.textButton} onClick={onDismiss}>
            收起这份记录
          </button>
        )}
      </div>

      {state.dev && (
        <details className={s.devInfo}>
          <summary>开发信息 · 这次执行</summary>
          <p>后端：opencode {state.dev.backendVersion ?? "（版本未知）"}</p>
          <p>
            模型：请求 <code>{state.dev.requestedModel ?? "?"}</code>
            {state.dev.actualModel && (
              <>
                {" "}
                · 实际 <code>{state.dev.actualProvider}/{state.dev.actualModel}</code>
              </>
            )}
          </p>
          <p>连接来源：应用内显式连接{state.dev.endpoint ? ` · ${state.dev.endpoint}` : ""}</p>
          {state.dev.sessions.length > 0 && (
            <p>执行者会话：{state.dev.sessions.join("、")}</p>
          )}
          <p>
            工具调用：
            {Object.entries(state.dev.toolCalls).map(([tool, n]) => `${tool} ${n}`).join(" · ") ||
              "0"}
          </p>
          <p>
            模型步数 {state.dev.providerSteps} · tokens {state.dev.tokens.input}/
            {state.dev.tokens.output}
          </p>
          {state.dev.integrity?.isRepo && (
            <p>
              只读核查：HEAD {state.dev.integrity.headUnchanged ? "未变化" : "发生变化"} ·
              工作区状态{state.dev.integrity.porcelainAfter.trim() ? "有变化" : "干净"}
              {state.dev.integrity.untrackedBefore !== null &&
                ` · 未跟踪文件 ${state.dev.integrity.untrackedBefore} → ${state.dev.integrity.untrackedAfter}`}
            </p>
          )}
          {state.dev.integrity && !state.dev.integrity.isRepo && (
            <p>只读核查：该文件夹不是 git 仓库，按文件系统只读处理。</p>
          )}
          {state.dev.redelegations > 0 && <p>自动补充检查：{state.dev.redelegations} 次</p>}
          {state.dev.provenancePath && (
            <p>执行记录：{state.dev.provenancePath}</p>
          )}
          <p className={s.muted}>API Key 永不显示、永不写入记录。</p>
        </details>
      )}
    </section>
  );
}

/** GS-0 goal stewardship panel (§17/§19): what Prompter understood, where
 * the goal stands, what happens next — with the continuation indicator
 * always visible and the evidence trail collapsed. */
const STATUS_LABEL = {
  understanding: "理解中",
  progressing: "推进中",
  needs_human: "等你决定",
  blocked: "被卡住",
  complete: "已完成",
} as const;
const VIA_LABEL = {
  "first-move": "开场",
  steward: "管家",
  guard: "护栏",
} as const;
const UNKNOWN_OWNER_LABEL = {
  human: "只有你能定",
  world: "我自己查",
  defaultable: "我直接定",
} as const;

function GoalPanel({
  g,
  busy,
  onContinue,
  onReset,
}: {
  g: GoalPublicState;
  busy: string;
  onContinue: () => void;
  onReset: () => void;
}) {
  const indicator =
    g.status === "needs_human"
      ? "我需要你决定这一件事，才能继续往下走。"
      : g.status === "blocked"
        ? "我被这个真实问题卡住了；卡在哪、为什么，都写在下面。"
        : g.status === "complete"
          ? "这件事已经完成到说得通的终点。"
          : g.parked
            ? "这一轮我先到这里；事情还没结束，下一步是明确的。"
            : "我正在继续。";
  const terminal = g.status === "complete" || g.status === "blocked";
  return (
    <section className={s.goal} data-goal-status={g.status}>
      <div className={s.eyebrow}>正在处理的这件事</div>
      <h1>{g.workingUnderstanding}</h1>
      {g.originalGoal !== g.workingUnderstanding && (
        <p className={s.originalGoal}>你最初说：{g.originalGoal}</p>
      )}
      <p className={s.goalStatus}>
        <span className={`${s.statusChip} ${s[`status_${g.status}`]}`}>
          {STATUS_LABEL[g.status]}
        </span>
        {indicator}
      </p>
      {g.nextStep && g.status !== "complete" && g.status !== "blocked" && (
        <p className={s.goalNext}>
          下一步：{g.nextStep}
          {g.parked ? "（这一轮先到这里）" : ""}
        </p>
      )}
      {g.restarted && (
        <p className={s.muted}>
          应用重启过：目标和已确认的进展都还在，执行不会自动恢复；要继续就说一声或点「继续」。
        </p>
      )}
      {g.status === "needs_human" && g.pendingQuestion && (
        <p className={s.question}>{g.pendingQuestion}</p>
      )}
      {g.status === "blocked" && g.blockedReason && (
        <p className={s.muted}>
          卡点（
          {g.blockedKind === "capability"
            ? "能力还没有"
            : g.blockedKind === "authority"
              ? "权限没有给"
              : "证据拿不到"}
          ）：{g.blockedReason}
        </p>
      )}
      {g.status === "complete" && g.completionNote && (
        <p className={s.muted}>完成的依据：{g.completionNote}</p>
      )}
      {g.parked && !terminal && (
        <button
          className={s.secondary}
          disabled={!!busy}
          onClick={onContinue}
        >
          继续 <Icon name="arrow" size={16} />
        </button>
      )}
      <details className={s.goalLog}>
        <summary>进展记录 · 未决之事 {g.unresolved.length}</summary>
        {g.unresolved.length > 0 && (
          <ul>
            {g.unresolved.map((u, i) => (
              <li key={i}>
                {u.description}
                <span className={s.kindTag}>{UNKNOWN_OWNER_LABEL[u.ownership]}</span>
              </li>
            ))}
          </ul>
        )}
        <ul>
          {g.moveLog.map((m, i) => (
            <li key={i}>
              <span className={s.muted}>
                {new Date(m.at).toLocaleTimeString("zh-CN")} · {VIA_LABEL[m.via]}
              </span>{" "}
              {m.summary || m.move}
              {m.guardNote && (
                <p className={s.muted}>护栏：{m.guardNote}</p>
              )}
            </li>
          ))}
        </ul>
      </details>
      <button
        className={s.textButton}
        onClick={onReset}
        disabled={!!busy}
      >
        开始另一件事
      </button>
    </section>
  );
}

export function NextApp() {
  const [desktop, setDesktop] = useState(false);
  const [theme, setTheme] = useState("light");
  const [input, setInput] = useState("");
  const [goal, setGoal] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [scope, setScope] = useState<Scope | null>(null);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [history, setHistory] = useState<Receipt[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [settings, setSettings] = useState<ProviderSettings>(initialSettings);
  const [remember, setRemember] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [share, setShare] = useState(false);
  const [suggestion, setSuggestion] = useState("");
  const [artifact, setArtifact] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingRequest, setPendingRequest] = useState<string | null>(null);
  const [noProvider, setNoProvider] = useState(false);
  const [devInfo, setDevInfo] = useState<IntelligenceStatus | null>(null);
  const [delegation, setDelegation] = useState<DelegationPublicState | null>(null);
  const [goalInfo, setGoalInfo] = useState<GoalPublicState | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const previewDialog = useRef<HTMLDialogElement>(null);
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const turnId = useRef(0);
  const awaitingDelegation = useRef(false);
  const prevDelegationStage = useRef<string | null>(null);
  const busyRef = useRef("");
  const stateRef = useRef({ goal, scope, inspection, turns, pendingRequest, goalInfo });
  stateRef.current = { goal, scope, inspection, turns, pendingRequest, goalInfo };
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const active = Boolean(goal);

  useEffect(() => {
    setDesktop(Boolean(window.prompterNext));
    document.documentElement.lang = "zh-CN";
    setTheme(
      window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light",
    );
    let loaded = initialSettings;
    let persisted = false;
    try {
      const raw = localStorage.getItem(SETTINGS);
      if (raw) {
        loaded = { ...initialSettings, ...JSON.parse(raw) };
        persisted = true;
      }
    } catch {
      /* session settings still work */
    }
    setSettings(loaded);
    setRemember(persisted);
    // P0.6.1: the connection state reflects ONLY the explicit in-app
    // settings — there is no default intelligence to fall back to.
    if (window.prompterNext)
      window.prompterNext
        .providerState(loaded)
        .then((state) => setNoProvider(state.status === "none"))
        .catch(() => {});
    // GS-0: the goal survives restarts (§19/§22) — restored honestly, never
    // resumed; continuation is explicit.
    window.prompterNext
      ?.goalState()
      .then((restored) => {
        if (!restored) return;
        setGoalInfo(restored);
        setGoal(restored.workingUnderstanding);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (preview) previewDialog.current?.showModal();
    else previewDialog.current?.close();
  }, [preview]);
  // ED-1: the delegated executive loop runs in the main process; the UI
  // polls its public state. Polling also surfaces the restart story (§19).
  // GS-0: a terminal stage while the goal awaits this delegation feeds the
  // outcome back into stewardship (§15/§16) — worker done ≠ goal done.
  useEffect(() => {
    if (!window.prompterNext) return;
    let stopped = false;
    const tick = () => {
      window.prompterNext!
        .delegateState()
        .then((next) => {
          if (stopped) return;
          setDelegation((prev) =>
            JSON.stringify(prev) === JSON.stringify(next) ? prev : next,
          );
          const terminal =
            next.stage === "done" ||
            next.stage === "stopped" ||
            next.stage === "failed" ||
            next.stage === "blocked";
          // Feed a finished delegation back into stewardship exactly once.
          // A busy UI does NOT consume the trigger — the next poll retries,
          // so the goal can never silently lose its outcome (§15).
          if (
            terminal &&
            awaitingDelegation.current &&
            !next.restartedAfterAppRestart
          ) {
            if (busyRef.current) return;
            prevDelegationStage.current = next.stage;
            awaitingDelegation.current = false;
            void run("继续这件事", () =>
              stewardChain(
                {
                  kind: "delegation",
                  stage: next.stage,
                  outcome: next.outcome,
                  authority: next.authority,
                  reviewSummary: next.review?.summaryForOwner ?? null,
                  counts: next.review?.counts ?? null,
                  missedAreas: next.review?.missedAreas ?? [],
                  workerMisunderstood: next.review?.workerMisunderstood ?? false,
                  probes: next.probes.map((p) => ({ name: p.name, ok: p.ok })),
                  changedFiles: next.changes?.files.length ?? null,
                  error: next.error,
                },
                { newEpisode: false },
              ),
            );
            return;
          }
          const prevStage = prevDelegationStage.current;
          prevDelegationStage.current = next.stage;
          if (!prevStage || prevStage === next.stage) return;
        })
        .catch(() => {});
    };
    tick();
    const timer = setInterval(tick, 1500);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (settingsOpen) {
      settingsDialog.current?.showModal();
      // Dev-facing transparency (P0.6 §27): resolved runtime intelligence,
      // read from the main process, credentials never included.
      window.prompterNext
        ?.intelligenceStatus(settings)
        .then(setDevInfo)
        .catch(() => setDevInfo(null));
    } else settingsDialog.current?.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsOpen]);

  function appendTurn(turn: TurnDraft) {
    turnId.current += 1;
    setTurns((prev) => [...prev, { ...turn, id: turnId.current } as Turn]);
  }
  async function run(label: string, work: () => Promise<unknown>) {
    if (busyRef.current) return;
    setError("");
    setNotice("");
    busyRef.current = label;
    setBusy(label);
    try {
      await work();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message.replace(
              /^Error invoking remote method '[^']+': Error: /,
              "",
            )
          : "这一步没有完成。请重试。",
      );
    } finally {
      busyRef.current = "";
      setBusy("");
    }
  }
  async function selectWithBridge(kind: "files" | "folder") {
    if (!window.prompterNext) {
      setNotice(
        "文件与文件夹需要本机入口。在仓库运行 npm run next:desktop 即可打开。",
      );
      return null;
    }
    const chosen = await window.prompterNext.select(kind);
    if (!chosen) return null;
    const current = stateRef.current.scope;
    if (current) await window.prompterNext.revoke(current.id);
    setScope(chosen);
    setInspection(null);
    setReceipt(null);
    setSuggestion("");
    setShare(false);
    setArtifact("");
    return chosen;
  }
  async function pickMaterial(kind: "files" | "folder") {
    if (!window.prompterNext) {
      setNotice(
        "文件与文件夹需要本机入口。在仓库运行 npm run next:desktop 即可打开。",
      );
      return;
    }
    await run("正在选择材料", async () => {
      const chosen = await selectWithBridge(kind);
      inputRef.current?.focus();
      if (chosen && stateRef.current.goal) {
        setBusy("只读查看中 · 尚未修改任何文件");
        const insp = await inspectChosen(chosen, stateRef.current.goal);
        // GS-0 §15: a material attachment is a goal event — stewardship
        // sees the observation and decides what is next.
        if (stateRef.current.goalInfo)
          await stewardChain(materialOutcome(insp), { newEpisode: true });
      }
    });
  }
  async function inspectChosen(target: Scope, goalText: string) {
    setInspection(null);
    const result = await window.prompterNext!.inspect(
      target.id,
      goalText.slice(0, 8000),
    );
    setInspection(result);
    return result;
  }
  /** §17: the observation crosses into stewardship bounded — texts and
   * counts, never excerpts, never paths. */
  function materialOutcome(insp: Inspection): GoalMoveOutcome {
    return {
      kind: "inspect_material",
      counts: insp.counts,
      findings: insp.findings
        .filter((f) => f.state !== "unknown")
        .slice(0, 12)
        .map((f) => f.text),
      limitations: insp.limitations.slice(0, 8),
    };
  }
  function buildContext(text: string): MoveContext {
    const { goal: g, scope: sc, inspection: insp, pendingRequest: pend } =
      stateRef.current;
    const recent = stateRef.current.turns
      .slice(-6)
      .map((t) => ({
        role: t.role,
        text: t.role === "user" ? t.text : firstLine(t),
      }));
    return {
      input: text,
      goal: g,
      hasMaterial: Boolean(sc),
      hasInspection: Boolean(insp),
      materialCounts: insp?.counts,
      pendingMaterialReason: pend ?? undefined,
      recent,
    };
  }
  function firstLine(t: Turn): string {
    if (t.role === "user") return t.text;
    if (t.kind === "move") return t.move.humanQuestion ?? t.move.response ?? "";
    if (t.kind === "probe") return "本机检查结果";
    return t.text;
  }
  /** Notes for the two failure shapes; an ok decision is applied below. */
  function decisionNote(res: DecisionResult, text: string) {
    if (res.status === "no-provider") {
      setNoProvider(true);
      appendTurn({
        role: "prompter",
        kind: "note",
        text: "当前未连接 AI 服务，这一步需要语言模型的判断没有执行；你说的话我还留在这里。本地查看材料和安全检查不受影响。要继续，可以在「连接设置」里显式连接一个服务，然后重试这一步。",
      });
      return;
    }
    if (res.status !== "provider-failed") return;
    appendTurn({
      role: "prompter",
      kind: "note",
      text: `${res.message}可以重试。`,
      retryInput: text,
    });
  }  /** The decision layer recommends; the product enforces what is possible.
   * GS-0: returns the move's observation outcome (if any) so stewardship can
   * take the result from here (§15). */
  async function applyMove(move: FirstMove): Promise<GoalMoveOutcome | null> {
    if (move.move !== "answer" || stateRef.current.goal)
      setGoal(move.understoodGoal);
    switch (move.move) {
      case "answer":
      case "explain_boundary":
        appendTurn({ role: "prompter", kind: "answer", text: move.response });
        return null;
      case "ask_human":
      case "request_material":
        if (move.move === "request_material")
          setPendingRequest(
            move.materialRequest?.reason ?? "往下做需要看材料",
          );
        appendTurn({ role: "prompter", kind: "move", move });
        return null;
      case "inspect_material": {
        const target = stateRef.current.scope;
        appendTurn({
          role: "prompter",
          kind: "note",
          text: `${move.response}\n我先只读看一遍这批材料。`,
        });
        if (!target) return null;
        setBusy("只读查看中 · 尚未修改任何文件");
        const insp = await inspectChosen(
          target,
          move.understoodGoal || stateRef.current.goal,
        );
        return materialOutcome(insp);
      }
      case "inspect_system": {
        appendTurn({
          role: "prompter",
          kind: "note",
          text: `${move.response}\n我开始只读检查这台电脑（不安装、不修改、不执行用户脚本）。`,
        });
        const results = await window.prompterNext!.probe(
          move.systemProbe!.tools,
        );
        appendTurn({ role: "prompter", kind: "probe", results });
        return {
          kind: "inspect_system",
          results: results.map((r) => ({
            tool: r.tool,
            status: r.status,
            version: r.status === "found" ? r.version : undefined,
          })),
        };
      }
      case "delegate_agent": {
        appendTurn({ role: "prompter", kind: "move", move });
        if (!window.prompterNext) {
          appendTurn({
            role: "prompter",
            kind: "note",
            text: "这个执行步骤需要本机入口。在仓库运行 npm run next:desktop 即可打开完整产品。",
          });
          return null;
        }
        const delegateGoal =
          move.understoodGoal || stateRef.current.goal || "";
        if (delegateGoal) setGoal(delegateGoal);
        // §22: with a goal record, the Owner's verbatim original wording is
        // the provenance source; otherwise the last user turn is.
        const goalInfo = stateRef.current.goalInfo;
        const userTurns = stateRef.current.turns.filter(
          (t) => t.role === "user",
        );
        const ownerWording =
          goalInfo?.originalGoal ??
          (userTurns.length
            ? userTurns[userTurns.length - 1].text
            : delegateGoal);
        const state = await window.prompterNext.delegateStart(
          delegateGoal,
          settingsRef.current,
          ownerWording,
          move.delegateAuthority === "build" ? "workspace-write" : "read-only",
        );
        awaitingDelegation.current = ![
          "done",
          "stopped",
          "failed",
          "blocked",
          "idle",
        ].includes(state.stage);
        if (state.stage === "idle" && state.error) {
          setNotice(state.error);
          setDelegation(null);
          return null;
        }
        setDelegation(state);
        return null;
      }
      case "prepare_handoff": {
        const insp = stateRef.current.inspection;
        setArtifact(
          handoff(insp!, stateRef.current.goal || move.understoodGoal),
        );
        appendTurn({
          role: "prompter",
          kind: "answer",
          text: `${move.response}\n交接清单已经备好在下方：里面是从材料里能核实的内容和明确的未完成项。这里没有运行、修改或提交任何东西。`,
        });
        return null;
      }
    }
  }
  /** The decision layer recommends; the product enforces what is possible. */
  function repairMove(move: FirstMove): FirstMove {
    const hasMaterial = Boolean(stateRef.current.scope);
    if (move.move === "request_material" && hasMaterial)
      return {
        ...move,
        move: "inspect_material",
        response: `${move.response}\n材料已经在手边，我直接看，不再要一次。`,
      };
    if (
      (move.move === "inspect_material" && !hasMaterial) ||
      (move.move === "prepare_handoff" && !stateRef.current.inspection)
    )
      return {
        ...move,
        move: "request_material",
        materialRequest: move.materialRequest ?? {
          kind: "either",
          reason: "这一步需要先看到真实材料才能做。",
        },
      };
    // Product-side guard: a probe recommendation without a bounded tool list
    // never reaches the probe boundary; degrade to an honest answer.
    if (move.move === "inspect_system" && !move.systemProbe)
      return {
        ...move,
        move: "answer",
        response: `${move.response}\n这一步我还没法替你检查——需要指一个具体的常用工具名。`,
      };
    return move;
  }
  /** GS-0 §22: the goal record starts with the Owner's verbatim words; the
   * brain's restatement becomes the working understanding. Settled answers
   * never create a goal (simple Q&A stays lightweight, §33). */
  async function beginGoalIfNeeded(text: string, move: FirstMove) {
    const startsGoal = move.move !== "answer" || move.settlesGoal === false;
    if (!startsGoal || !window.prompterNext) return;
    const g = await window.prompterNext.goalBegin(text, {
      move: move.move,
      understoodGoal: move.understoodGoal,
      response: move.response,
      settlesGoal: move.settlesGoal,
      humanQuestion: move.humanQuestion,
      materialRequest: move.materialRequest,
    });
    setGoalInfo(g);
    setGoal(g.workingUnderstanding);
  }
  /** GS-0 §15: one steward decision per round; the chain continues only
   * through observation moves (inspection, probes) while the episode budget
   * (main-enforced, §21) allows. Everything else — a spoken update, a
   * question, delegation, a terminal state — ends the chain here.
   * Returns whether a decision was reached (callers may redeliver the same
   * outcome once — §15: a trigger is never silently dropped). */
  async function stewardChain(
    outcome: GoalMoveOutcome,
    opts: { newEpisode: boolean; silentFailure?: boolean },
  ): Promise<boolean> {
    const bridge = window.prompterNext;
    if (!bridge) return false;
    let nextOutcome: GoalMoveOutcome | null = outcome;
    let newEpisode = opts.newEpisode;
    let reached = false;
    for (let guard = 0; guard < 4 && nextOutcome; guard++) {
      const res = await bridge.stewardOutcome(
        settingsRef.current,
        nextOutcome,
        {
          newEpisode,
          materialAttached: Boolean(stateRef.current.scope),
        },
      );
      newEpisode = false;
      nextOutcome = null;
      if (res.state) {
        setGoalInfo(res.state);
        setGoal(res.state.workingUnderstanding);
      }
      if (!res.ok) {
        if (!opts.silentFailure)
          appendTurn({
            role: "prompter",
            kind: "note",
            text:
              res.reason === "no-provider"
                ? "当前未连接 AI 服务，这一步的目标判断没有执行；目标和已有进展都还在，本地查看和安全检查不受影响。要继续，可以在「连接设置」里显式连接一个服务，然后点「继续」。"
                : `${res.message ?? "这一步的目标判断没有完成。"}目标还在，可以点「继续」再试一次。`,
          });
        return reached;
      }
      reached = true;
      const parked = res.state.parked;
      nextOutcome = await executeStewardDecision(res.decision, res.state);
      if (parked) nextOutcome = null;
    }
    return reached;
  }
  /** Executes one steward decision. Returns the observation outcome only for
   * moves whose result should feed the next steward round. */
  async function executeStewardDecision(
    d: StewardDecision,
    g: GoalPublicState,
  ): Promise<GoalMoveOutcome | null> {
    const bridge = window.prompterNext;
    if (!bridge) return null;
    switch (d.move) {
      case "answer":
      case "complete":
        appendTurn({ role: "prompter", kind: "answer", text: d.response });
        return null;
      case "blocked":
        appendTurn({ role: "prompter", kind: "note", text: d.response });
        return null;
      case "ask_human":
        appendTurn({
          role: "prompter",
          kind: "move",
          move: {
            understoodGoal: g.workingUnderstanding,
            response: d.response,
            move: "ask_human",
            humanQuestion: d.humanQuestion?.question,
          },
        });
        return null;
      case "request_material":
        setPendingRequest(
          d.materialRequest?.reason ?? "往下做需要看材料",
        );
        appendTurn({
          role: "prompter",
          kind: "move",
          move: {
            understoodGoal: g.workingUnderstanding,
            response: d.response,
            move: "request_material",
            materialRequest: d.materialRequest,
          },
        });
        return null;
      case "inspect_material": {
        const target = stateRef.current.scope;
        appendTurn({
          role: "prompter",
          kind: "note",
          text: `${d.response}\n我直接只读看一遍。`,
        });
        if (!target) return null;
        setBusy("只读查看中 · 尚未修改任何文件");
        const insp = await inspectChosen(
          target,
          g.workingUnderstanding || stateRef.current.goal,
        );
        return materialOutcome(insp);
      }
      case "inspect_system": {
        appendTurn({
          role: "prompter",
          kind: "note",
          text: `${d.response}\n我开始只读检查这台电脑（不安装、不修改、不执行用户脚本）。`,
        });
        const results = await bridge.probe(d.systemProbe!.tools);
        appendTurn({ role: "prompter", kind: "probe", results });
        return {
          kind: "inspect_system",
          results: results.map((r) => ({
            tool: r.tool,
            status: r.status,
            version: r.status === "found" ? r.version : undefined,
          })),
        };
      }
      case "delegate_agent": {
        appendTurn({
          role: "prompter",
          kind: "move",
          move: {
            understoodGoal: g.workingUnderstanding,
            response: d.response,
            move: "delegate_agent",
          },
        });
        const delegateGoal =
          g.workingUnderstanding || stateRef.current.goal || "";
        setGoal(delegateGoal);
        // AR-0: the steward picks the authority intent ("build" = the
        // recorded, revertible write run); the product enforces what it is.
        const state = await bridge.delegateStart(
          delegateGoal,
          settingsRef.current,
          g.originalGoal || delegateGoal,
          d.delegateAuthority === "build" ? "workspace-write" : "read-only",
        );
        awaitingDelegation.current = ![
          "done",
          "stopped",
          "failed",
          "blocked",
          "idle",
        ].includes(state.stage);
        if (state.stage === "idle" && state.error) {
          setNotice(state.error);
          setDelegation(null);
          return null;
        }
        setDelegation(state);
        return null;
      }
    }
  }
  async function submitText(text: string) {
    if (!text || busyRef.current) return;
    setError("");
    setNotice("");
    appendTurn({ role: "user", text });
    setInput("");
    const direct = directAnswer(text);
    if (direct) {
      appendTurn({
        role: "prompter",
        kind: "answer",
        text: direct.text,
        link: direct.link,
      });
      return;
    }
    await run("Prompter 正在想第一步怎么走", async () => {
      if (!window.prompterNext) {
        appendTurn({
          role: "prompter",
          kind: "note",
          text: "智能判断需要本机入口。在仓库运行 npm run next:desktop 即可打开完整产品；这里只保留直接回答。",
        });
        return;
      }
      // GS-0: while a goal is active, everything the Owner says is steering
      // that goal — it goes to the steward with the full goal state (§23),
      // never to a fresh unrelated decision.
      const g = stateRef.current.goalInfo;
      const goalActive =
        g !== null &&
        g.status !== "complete" &&
        g.status !== "blocked";
      if (goalActive) {
        await stewardChain({ kind: "human_reply", text }, { newEpisode: true });
        return;
      }
      const res = await window.prompterNext.firstMove(
        buildContext(text),
        settingsRef.current,
      );
      if (res.status !== "ok") {
        decisionNote(res, text);
        return;
      }
      const move = repairMove(res.move);
      await beginGoalIfNeeded(text, move);
      const outcome = await applyMove(move);
      if (!outcome) {
        // GS-0: an answer that did NOT settle the goal hands straight back
        // to stewardship — what was said changes the goal state (§15).
        if (move.move === "answer" && move.settlesGoal === false && stateRef.current.goalInfo)
          await stewardChain({ kind: "continuation" }, { newEpisode: true });
        return;
      }
      await stewardChain(outcome, { newEpisode: true });
    });
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    await submitText(input.trim());
  }
  async function delegateStop() {
    setDelegation(await window.prompterNext!.delegateStop());
  }
  async function delegateAnswer(choice: "A" | "B") {
    const st = await window.prompterNext!.delegateAnswer(choice);
    setDelegation(st);
    awaitingDelegation.current = false;
    // GS-0: the gate answer is a goal fact, not the end of the goal —
    // stewardship decides what the choice changes (§15).
    if (stateRef.current.goalInfo) {
      await run("继续这件事", () =>
        stewardChain(
          {
            kind: "gate_answer",
            question: st.gate?.question ?? "",
            choice: st.gateAnswer ?? (choice === "A" ? "A" : "B"),
          },
          { newEpisode: false },
        ),
      );
    }
  }
  async function delegateDismiss() {
    setDelegation(await window.prompterNext!.delegateDismiss());
  }
  async function delegateRevert() {
    setDelegation(await window.prompterNext!.delegateRevert());
  }
  async function delegateOpen(target: "folder" | "artifact") {
    if (!window.prompterNext) return;
    await run(target === "artifact" ? "正在打开产物" : "正在打开文件夹", async () => {
      await window.prompterNext!.delegateOpen(target);
    });
  }
  /** AR-1b §14: the Owner's acceptance is a goal fact. The product records
   * it mechanically, then stewardship closes the loop around it. A transient
   * steward failure never silently drops the acceptance: the same outcome is
   * redelivered once (§15) before the honest failure note appears. */
  async function delegateAccept() {
    if (!window.prompterNext) return;
    await run("记录你的接受", async () => {
      const st = await window.prompterNext!.delegateAccept();
      setDelegation(st);
      if (!stateRef.current.goalInfo) return;
      const ok = await stewardChain(
        { kind: "owner_acceptance" },
        { newEpisode: true, silentFailure: true },
      );
      if (!ok)
        await stewardChain(
          { kind: "owner_acceptance" },
          { newEpisode: true },
        );
    });
  }
  async function inspectButton() {
    if (!scope || !goal) return;
    setSuggestion("");
    setArtifact("");
    setShare(false);
    await run("只读查看中 · 尚未修改任何文件", async () => {
      await inspectChosen(scope, goal);
    });
  }
  async function reset() {
    if (busyRef.current) return;
    if (scope) await window.prompterNext?.revoke(scope.id);
    setGoal("");
    setTurns([]);
    setInput("");
    setScope(null);
    setInspection(null);
    setReceipt(null);
    setPreview(null);
    setError("");
    setNotice("");
    setSuggestion("");
    setArtifact("");
    setShare(false);
    setPendingRequest(null);
    setGoalInfo(null);
    awaitingDelegation.current = false;
    prevDelegationStage.current = null;
    void window.prompterNext?.goalClear().catch(() => {});
    inputRef.current?.focus();
  }
  /** GS-0 §21: the explicit continuation mechanism — a parked goal resumes
   * only through this button or the next thing the Owner says. */
  async function continueGoal() {
    if (busyRef.current) return;
    await run("继续这件事", () =>
      stewardChain({ kind: "continuation" }, { newEpisode: true }),
    );
  }
  /** P0.6.1: the in-app connection is the only authority. Saving applies it
   * immediately; an incomplete explicit connection fails loudly instead of
   * half-saving. */
  async function saveConnection() {
    if (settings.enabled) {
      const missing: string[] = [];
      if (!settings.model.trim()) missing.push("模型名称");
      if (!settings.apiKey.trim()) missing.push("API Key");
      if (
        settings.provider === "openai-compatible" &&
        !settings.baseURL?.trim()
      )
        missing.push("服务地址");
      if (missing.length) {
        setNotice(`${missing.join("、")}还没有填写；显式连接需要这些信息。`);
        return;
      }
    }
    try {
      if (remember)
        localStorage.setItem(SETTINGS, JSON.stringify(settings));
      else localStorage.removeItem(SETTINGS);
    } catch {
      /* persistence unavailable — connection stays session-only */
    }
    setSettingsOpen(false);
    if (window.prompterNext) {
      void window.prompterNext
        .providerState(settings)
        .then((state) => setNoProvider(state.status === "none"))
        .catch(() => {});
      void window.prompterNext
        .intelligenceStatus(settings)
        .then(setDevInfo)
        .catch(() => setDevInfo(null));
    }
    setNotice(
      settings.enabled
        ? remember
          ? "连接已保存到本机（含 API Key，明文存储，未加密）。"
          : "连接只在本次打开期间生效，未写入本机存储。"
        : "已保存：当前未启用连接，不会发起模型调用。",
    );
  }
  /** 清除连接: the model configuration is removed everywhere; local
   * deterministic capabilities keep working and nothing falls back. */
  function clearConnection() {
    try {
      localStorage.removeItem(SETTINGS);
    } catch {
      /* nothing persisted anyway */
    }
    setSettings({ ...initialSettings });
    setRemember(false);
    setDevInfo({ available: false });
    setSettingsOpen(false);
    setNoProvider(true);
    setNotice(
      "已清除连接：模型回答和开场判断立即停止；本地查看和安全检查不受影响。",
    );
  }
  const observed =
    inspection?.findings.filter((f) => f.state === "observed") ?? [];
  const inferred =
    inspection?.findings.filter((f) => f.state === "inferred") ?? [];
  const unknown =
    inspection?.findings.filter((f) => f.state === "unknown") ?? [];
  const inspirations = [
    "明天有门课要考，想速通复习",
    "这一坨文件我都忘了是干嘛的了",
    "AI 修了好几遍还是坏的",
    "我电脑装了 FFmpeg 没有",
  ];

  function renderTurn(t: Turn) {
    if (t.role === "user")
      return (
        <p className={s.userTurn} key={t.id}>
          {t.text}
        </p>
      );
    if (t.kind === "answer")
      return (
        <div className={s.answerTurn} key={t.id}>
          <div className={s.formatted}>
            <Markdown source={t.text} />
          </div>
          {t.link && (
            <a
              className={s.answerLink}
              href={t.link.url}
              target="_blank"
              rel="noreferrer"
            >
              {t.link.label}
              <Icon name="arrow" size={18} />
            </a>
          )}
        </div>
      );
    if (t.kind === "probe")
      return <ProbeCard key={t.id} results={t.results} />;
    if (t.kind === "note")
      return (
        <div className={s.noteTurn} key={t.id}>
          <div className={s.formatted}>
            <Markdown source={t.text} />
          </div>
          {t.retryInput && (
            <button
              className={s.secondary}
              disabled={!!busy}
              onClick={() => void submitText(t.retryInput!)}
            >
              重试这一步 <Icon name="arrow" size={16} />
            </button>
          )}
        </div>
      );
    const move = t.move;
    return (
      <div className={s.moveCard} data-move={move.move} key={t.id}>
        <div className={s.formatted}>
          <Markdown source={move.response} />
        </div>
        {move.move === "ask_human" && move.humanQuestion && (
          <p className={s.question}>{move.humanQuestion}</p>
        )}
        {move.move === "request_material" && move.materialRequest && (
          <div className={s.moveActions}>
            {stateRef.current.scope ? (
              <span className={s.muted}>材料已就位，下面直接继续。</span>
            ) : (
              <>
                <button
                  className={s.primary}
                  disabled={!!busy}
                  onClick={() =>
                    void pickMaterial(
                      move.materialRequest!.kind === "folder"
                        ? "folder"
                        : "files",
                    )
                  }
                >
                  {move.materialRequest.suggestedLabel ??
                    (move.materialRequest.kind === "folder"
                      ? "选择文件夹"
                      : "选择文件")}{" "}
                  <Icon name={move.materialRequest.kind === "folder" ? "folder" : "plus"} size={17} />
                </button>
                {move.materialRequest.kind === "either" && (
                  <button
                    className={s.secondary}
                    disabled={!!busy}
                    onClick={() => void pickMaterial("folder")}
                  >
                    或选整个文件夹
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={s.app} data-next-theme={theme} lang="zh-CN">
      <header className={s.header}>
        <button
          className={s.brand}
          onClick={() => void reset()}
          disabled={!!busy}
          aria-label="Prompter · 开始另一件事"
        >
          <span className={s.mark}>p</span>prompter{" "}
          <span className={s.version}>NEXT · GS-0</span>
        </button>
        <nav aria-label="应用">
          <button
            className={s.textButton}
            onClick={() =>
              void run("读取本地收据", async () => {
                setHistory((await window.prompterNext?.receipts()) ?? []);
                setShowHistory(!showHistory);
              })
            }
            disabled={!!busy}
          >
            本地收据
          </button>
          <button
            className={s.iconButton}
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
            aria-label="切换明暗主题"
          >
            <Icon name="sun" />
          </button>
          <button
            className={s.iconButton}
            onClick={() => setSettingsOpen(true)}
            aria-label="连接设置"
          >
            <Icon name="settings" />
          </button>
        </nav>
      </header>

      {showHistory && (
        <aside className={s.history}>
          <div className={s.row}>
            <h2>留在这台电脑上的收据</h2>
            <button
              className={s.iconButton}
              onClick={() => setShowHistory(false)}
              aria-label="关闭收据"
            >
              <Icon name="close" />
            </button>
          </div>
          {history.length === 0 ? (
            <p>还没有执行记录。查看材料本身不会产生操作收据。</p>
          ) : (
            history.map((r) => (
              <div className={s.historyItem} key={r.id}>
                <strong>{r.to}</strong>
                <span>
                  {r.status === "verified"
                    ? "当时核验通过 · 当前副本一致"
                    : "未完成 / 待核对"}{" "}
                  · {r.at ? new Date(r.at).toLocaleString("zh-CN") : "时间未知"}
                </span>
                <button
                  className={s.textButton}
                  onClick={() =>
                    void run("打开收据", async () =>
                      window.prompterNext?.openReceipt(r.id),
                    )
                  }
                >
                  打开记录
                </button>
              </div>
            ))
          )}
        </aside>
      )}

      <main className={`${s.main} ${active ? s.active : ""}`}>
        {!active && turns.length === 0 ? (
          <section className={s.hero}>
            <div className={s.eyebrow}>把事情往前带一步</div>
            <h1>
              直接告诉我你想要什么，
              <br />
              哪怕你还不知道该怎么做。
            </h1>
            <p>我来判断怎么开始，先走第一步；方向偏了，你随时纠正。</p>
          </section>
        ) : goalInfo ? (
          <GoalPanel
            g={goalInfo}
            busy={busy}
            onContinue={() => void continueGoal()}
            onReset={() => void reset()}
          />
        ) : active ? (
          <section className={s.goal}>
            <div className={s.eyebrow}>正在处理的这件事</div>
            <h1>{goal}</h1>
            <p className={s.goalHint}>
              理解有偏差？直接打字纠正就行，比如「不是，我只是想知道……」。
            </p>
            <button
              className={s.textButton}
              onClick={() => void reset()}
              disabled={!!busy}
            >
              开始另一件事
            </button>
          </section>
        ) : null}

        {turns.length > 0 && (
          <section className={s.transcript} aria-label="对话">
            {turns.map(renderTurn)}
          </section>
        )}

        {delegation && delegation.stage !== "idle" && (
          <DelegationCard
            state={delegation}
            onStop={() => void run("正在停止执行", delegateStop)}
            onAnswer={(choice) =>
              void run("记录你的选择", () => delegateAnswer(choice))
            }
            onDismiss={() => void run("收起记录", delegateDismiss)}
            onRevert={() => void run("正在恢复到开始前的状态", delegateRevert)}
            onOpen={(target) => void delegateOpen(target)}
            onAccept={() => void delegateAccept()}
          />
        )}

        {scope && (
          <section className={s.scope} aria-label="材料范围">
            <div className={s.row}>
              <span>
                <Icon name="shield" size={17} /> 只读查看 · {scope.label}
              </span>
              <button
                className={s.iconButton}
                aria-label="移除材料并撤销权限"
                disabled={!!busy}
                onClick={() =>
                  void run("移除材料", async () => {
                    await window.prompterNext!.revoke(scope.id);
                    setScope(null);
                    setInspection(null);
                    setSuggestion("");
                    setArtifact("");
                    setShare(false);
                  })
                }
              >
                <Icon name="close" size={16} />
              </button>
            </div>
            <p>
              {receipt?.status === "verified"
                ? "已生成独立副本，原文件未修改。"
                : receipt
                  ? "原文件未由我修改；副本状态见下方收据。"
                  : "尚未修改任何文件。正文先在本机筛查，不自动发送给模型。"}
            </p>
            <details>
              <summary>查看所选范围</summary>
              {scope.roots.map((r) => (
                <p key={r}>{r}</p>
              ))}
              <p>最多 3 层、400 个可见项目。应用内部目录和敏感线索会封存。</p>
            </details>
          </section>
        )}

        {inspection && (
          <section aria-label="查看结果" className={s.results}>
            <div className={s.resultHeading}>
              <div className={s.eyebrow}>先看到了这些</div>
              <h2>
                {!inspection.counts.read && inspection.counts.unsupported ? (
                  <>
                    这批材料里没有能直接读出文字的部分（扫描版 PDF、图片、音频这类格式还不支持）。
                    原文件保持只读未动；有文字版或可复制的文字，我马上继续。
                  </>
                ) : observed.some((f) => f.kind === "duplicate") ? (
                  "有内容完全相同的文件，也有值得保留的线索。"
                ) : inspection.counts.read ? (
                  `读到了 ${inspection.counts.read} 份材料，先有这些依据。`
                ) : (
                  "先把读不到的部分说清楚。"
                )}
              </h2>
              <p className={s.muted}>
                本次可见 {inspection.counts.total} 项 · 已读{" "}
                {inspection.counts.read} · 封存 {inspection.counts.sealed} ·
                格式暂不支持 {inspection.counts.unsupported} · 未展开或未读{" "}
                {inspection.counts.deferred}
              </p>
            </div>
            <section className={s.observed}>
              <h3>
                <span className={s.dot} />
                我直接看到的
              </h3>
              {observed.length ? (
                <>
                  <ul className={s.facts}>
                    {observed.slice(0, 4).map((f, i) => (
                      <Fact key={i} item={f} />
                    ))}
                  </ul>
                  {observed.length > 4 && (
                    <details className={s.more}>
                      <summary>还有 {observed.length - 4} 条依据</summary>
                      <ul className={s.facts}>
                        {observed.slice(4).map((f, i) => (
                          <Fact key={i} item={f} />
                        ))}
                      </ul>
                    </details>
                  )}
                </>
              ) : (
                <p>
                  没有提取到明确标题或相关原句。已读文件的正文摘录在下方，可据此继续判断。
                </p>
              )}
            </section>
            <div className={s.qualifications}>
              <section>
                <h3>我根据线索推测的</h3>
                {inferred.length ? (
                  <ul className={s.facts}>
                    {inferred.slice(0, 2).map((f, i) => (
                      <Fact key={i} item={f} />
                    ))}
                  </ul>
                ) : (
                  <p>暂时不补充猜测。文件名和时间本身不足以说明用途。</p>
                )}
              </section>
              <section>
                <h3>我还不能确定的</h3>
                {unknown.length ? (
                  <ul className={s.facts}>
                    {unknown.map((f, i) => (
                      <Fact key={i} item={f} />
                    ))}
                  </ul>
                ) : (
                  <p>
                    是否为最终版本、你希望保留哪一份，无法仅靠这些材料确定。
                  </p>
                )}
              </section>
            </div>
            <details className={s.materials}>
              <summary>留着不动的内容与查看边界</summary>
              <p>
                原文件全部保留。{inspection.keep.length}{" "}
                份已读材料不建议改名；封存、未读和格式不支持的内容都不进入操作。
              </p>
              {inspection.limitations.map((l, i) => (
                <p className={s.muted} key={i}>
                  {l}
                </p>
              ))}
              <ul>
                {inspection.materials.map((m) => (
                  <li key={m.id}>
                    <strong>{m.name}</strong>
                    <span>
                      {
                        {
                          read: "已读 · 保留原件",
                          sealed: "封存",
                          unsupported: "正文未读",
                          deferred: "尚未读到",
                        }[m.state]
                      }
                    </span>
                    {m.reason && <p>{m.reason}</p>}
                    {m.excerpt && (
                      <details>
                        <summary>正文摘录（最多 2,000 字符）</summary>
                        <pre>{m.excerpt}</pre>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            </details>

            {!receipt && (
              <section className={s.nextMove}>
                <div className={s.eyebrow}>下一步，先做这一点</div>
                <h2>
                  {inspection.proposals.length
                    ? "先试一份有依据的整理副本"
                    : "先留着，继续把事情看清楚"}
                </h2>
                <p>{inspection.next}</p>
                {inspection.proposals.slice(0, 1).map((p) => (
                  <div key={p.id}>
                    <div className={s.rename}>
                      <span>{p.from}</span>
                      <Icon name="arrow" />
                      <strong>{p.to}</strong>
                    </div>
                    <p className={s.muted}>
                      名称来自文件里的标题。只在独立目录生成副本，不在原文件夹改名。
                    </p>
                    <button
                      className={s.primary}
                      disabled={!!busy}
                      onClick={() =>
                        void run("检查预览与冲突", async () =>
                          setPreview(
                            await window.prompterNext!.preview(scope!.id, p.id),
                          ),
                        )
                      }
                    >
                      看一下怎么做 <Icon name="arrow" size={18} />
                    </button>
                  </div>
                ))}
                {inspection.proposals.length > 1 && (
                  <p className={s.muted}>
                    另有 {inspection.proposals.length - 1}{" "}
                    份候选；这次只试一份。
                  </p>
                )}
                {!inspection.proposals.length && (
                  <button
                    className={s.secondary}
                    onClick={() => {
                      setArtifact(handoff(inspection, goal));
                      appendTurn({
                        role: "prompter",
                        kind: "answer",
                        text: "交接清单已经备好在下方：里面是从材料里能核实的内容和明确的未完成项。这里没有运行、修改或提交任何东西。",
                      });
                    }}
                  >
                    整理成下一步清单
                  </button>
                )}
              </section>
            )}
            {receipt && (
              <>
                <ReceiptView
                  receipt={receipt}
                  open={() =>
                    void run("打开副本与收据", async () =>
                      window.prompterNext?.openReceipt(receipt.id),
                    )
                  }
                />
                <p className={s.continuation}>
                  {receipt.status === "verified"
                    ? "副本已核验，原件还在。先打开副本看看这个名字是否合适；其余不确定的内容建议保留。"
                    : "已有证据仍保留。先重新查看原文件，确认变化后再决定下一步。"}
                </p>
                <button
                  className={s.secondary}
                  onClick={() => void inspectButton()}
                  disabled={!!busy}
                >
                  继续查看这批材料
                </button>
              </>
            )}

            <details className={s.aiHelp}>
              <summary>用这些材料继续想下一步</summary>
              <p>
                先查看上方正文摘录。勾选后，仅在你点击按钮时，将前 10
                份已读材料的文件名和各前 2,000 字符，以及目标文字发给连接设置里显式连接的服务（未连接时会明确告知）。封存材料和绝对路径不发送。
              </p>
              <label className={s.checkLabel}>
                <input
                  type="checkbox"
                  checked={share}
                  onChange={(e) => setShare(e.target.checked)}
                />
                允许本次发送这些摘录
              </label>
              <button
                className={s.secondary}
                disabled={!!busy || !share}
                onClick={() =>
                  void run("根据摘录继续回答", async () =>
                    setSuggestion(
                      (
                        await window.prompterNext!.answer(
                          goal,
                          settings,
                          scope!.id,
                          share,
                        )
                      ).text,
                    ),
                  )
                }
              >
                根据材料给出建议
              </button>
            </details>
            {suggestion && (
              <section className={s.suggestion}>
                <h3>根据摘录的建议 · 尚待核对</h3>
                <div className={s.formatted}>
                  <Markdown source={suggestion} />
                </div>
                <span className={s.muted}>
                  这是模型的解释，不是执行结果，也不会自动进入文件操作。
                </span>
              </section>
            )}
          </section>
        )}

        {artifact && (
          <section className={s.artifact}>
            <div className={s.row}>
              <h3>下一步清单</h3>
              <button
                className={s.textButton}
                onClick={() =>
                  void run("复制清单", async () => {
                    await navigator.clipboard.writeText(artifact);
                    setNotice("已复制清单，可以交给执行端；这件事仍未执行。");
                  })
                }
              >
                复制清单
              </button>
            </div>
            <pre>{artifact}</pre>
            <p className={s.muted}>
              这是交接内容；没有运行、修改或提交你的任务。
            </p>
          </section>
        )}

        {noProvider && (
          <aside className={s.devBanner} role="note">
            <strong>当前未连接 AI 服务</strong>
            <p>
              本地查看和安全检查仍可使用；需要语言模型的理解与回答暂不可用。Prompter
              不会自动发现或借用任何模型配置——只有在这里显式连接之后，才会调用模型。
            </p>
            <button
              className={s.secondary}
              onClick={() => setSettingsOpen(true)}
            >
              打开连接设置 <Icon name="settings" size={16} />
            </button>
          </aside>
        )}

        <div role="status" aria-live="polite">
          {busy && <p className={s.status}>{busy}</p>}
          {notice && <p className={s.notice}>{notice}</p>}
        </div>
        {error && (
          <div role="alert" className={s.error}>
            <strong>这一步没有完成</strong>
            <p>{error}</p>
          </div>
        )}

        <form className={s.composer} onSubmit={submit}>
          <label className={s.srOnly} htmlFor="next-goal">
            {active ? "接着做这件事" : "你想把什么事情办成？"}
          </label>
          <textarea
            id="next-goal"
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={8000}
            placeholder={
              goalInfo?.status === "needs_human"
                ? "直接回答上面的问题就行…"
                : active
                  ? "接着说；理解偏了就直接纠正我…"
                  : "说说你想做成的事，哪怕还不知道从哪开始…"
            }
            rows={active ? 2 : 3}
            disabled={!!busy}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <div className={s.composerBottom}>
            <div>
              <button
                type="button"
                className={s.attach}
                onClick={() => void pickMaterial("files")}
                disabled={!!busy}
              >
                <Icon name="plus" size={18} />
                加文件
              </button>
              <button
                type="button"
                className={s.attach}
                onClick={() => void pickMaterial("folder")}
                disabled={!!busy}
              >
                <Icon name="folder" size={18} />
                选文件夹
              </button>
            </div>
            <button
              className={s.send}
              type="submit"
              disabled={!input.trim() || !!busy}
              aria-label="开始处理"
            >
              <Icon name="arrow" />
            </button>
          </div>
        </form>
        {!active && turns.length === 0 && (
          <>
            <p className={s.localNote}>
              <Icon name="shield" size={15} />
              先看材料，再谈下一步。动手之前，你能看见并决定。
            </p>
            <section className={s.chips} aria-label="像这样开口就行">
              <span>像这样开口就行：</span>
              {inspirations.map((example) => (
                <button
                  key={example}
                  onClick={() => {
                    setInput(example);
                    inputRef.current?.focus();
                  }}
                >
                  {example}
                </button>
              ))}
              <button
                className={s.chipQuestion}
                onClick={() => void submitText("FFmpeg 不就是转格式的吗？")}
              >
                或者只是问一句：FFmpeg 不就是转格式的吗？
              </button>
            </section>
          </>
        )}
        <footer className={s.footer}>
          {desktop
            ? "材料先留在本机 · 仅在明确允许后发送摘录"
            : "Prompter Next · 本机入口可查看文件与文件夹"}
        </footer>
      </main>

      <dialog
        ref={previewDialog}
        className={s.dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
          else setPreview(null);
        }}
      >
        {preview && (
          <>
            <div className={s.row}>
              <div className={s.eyebrow}>准备这样做</div>
              <button
                autoFocus
                className={s.iconButton}
                onClick={() => setPreview(null)}
                disabled={!!busy}
                aria-label="关闭预览"
              >
                <Icon name="close" />
              </button>
            </div>
            <h2>只生成这一份整理副本</h2>
            <p>原文件保留原名、原位置和内容。取消这一步，不会写入任何文件。</p>
            <div className={s.rename}>
              <span>{preview.proposal.from}</span>
              <Icon name="arrow" />
              <strong>{preview.proposal.to}</strong>
            </div>
            <p className={s.muted}>{preview.proposal.reason.text}</p>
            <details>
              <summary>命名依据与保存位置</summary>
              <p>{preview.proposal.reason.sources[0]?.quote}</p>
              <p>{preview.output}</p>
              <p>
                写入前再检查冲突，写入后对比原文与副本内容，结果和未完成项保存在本地收据中。P0.5
                不支持原地改名或删除。
              </p>
            </details>
            <div className={s.dialogActions}>
              <button
                className={s.secondary}
                disabled={!!busy}
                onClick={() => setPreview(null)}
              >
                先不做
              </button>
              <button
                className={s.primary}
                disabled={!!busy}
                onClick={() =>
                  void run("生成副本并逐字节核验", async () => {
                    const p = preview;
                    setPreview(null);
                    setReceipt(await window.prompterNext!.execute(p.id, true));
                  })
                }
              >
                确认生成副本 <Icon name="arrow" size={17} />
              </button>
            </div>
          </>
        )}
      </dialog>
      <dialog
        ref={settingsDialog}
        className={s.dialog}
        onCancel={() => setSettingsOpen(false)}
      >
        <div className={s.row}>
          <h2>连接设置</h2>
          <button
            className={s.iconButton}
            onClick={() => setSettingsOpen(false)}
            aria-label="关闭连接设置"
          >
            <Icon name="close" />
          </button>
        </div>
        <p>
          Prompter 不会自动发现或借用任何模型配置——仓库里的开发配置文件、环境变量或其他应用的连接都不会被使用。只有在这里显式启用并保存连接之后，开场判断和普通回答才会调用该服务；本地查看、安全检查和整理副本永远不需要模型。
        </p>
        <label className={s.checkLabel}>
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(e) =>
              setSettings({ ...settings, enabled: e.target.checked })
            }
          />
          显式连接 AI 服务（未勾选时不会发起任何模型调用）
        </label>
        <label>
          服务类型
          <select
            value={settings.provider}
            onChange={(e) =>
              setSettings({
                ...settings,
                provider: e.target.value as ProviderSettings["provider"],
              })
            }
          >
            <option value="openai-compatible">兼容接口（含本机服务）</option>
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic</option>
          </select>
        </label>
        <label>
          服务地址
          <input
            value={settings.baseURL}
            onChange={(e) =>
              setSettings({ ...settings, baseURL: e.target.value })
            }
            placeholder="https://…/v1"
          />
        </label>
        <label>
          模型名称
          <input
            value={settings.model}
            onChange={(e) =>
              setSettings({ ...settings, model: e.target.value })
            }
            placeholder="例如 glm-5.3-flash"
          />
        </label>
        <label>
          API Key
          <input
            type="password"
            autoComplete="off"
            value={settings.apiKey}
            onChange={(e) =>
              setSettings({ ...settings, apiKey: e.target.value })
            }
          />
        </label>
        <details className={s.devInfo}>
          <summary>本次内测推荐配置（不含 API Key）</summary>
          <p>服务类型：OpenAI-compatible</p>
          <p>
            服务地址：<code>{PILOT_FIELDS.baseURL}</code>
          </p>
          <p>
            模型名称：<code>{PILOT_FIELDS.model}</code>
          </p>
          <button
            className={s.secondary}
            onClick={() => setSettings({ ...settings, ...PILOT_FIELDS })}
          >
            填入这三项（API Key 仍需自己输入） <Icon name="arrow" size={16} />
          </button>
        </details>
        <label className={s.checkLabel}>
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
          />
          在这台电脑上记住连接
        </label>
        <p className={s.muted}>
          {remember
            ? "已勾选：连接信息（含 API Key）会明文保存在这台电脑的应用浏览器存储中，未加密；不进入收据或日志。清除连接即可删除。"
            : "未勾选：连接只保留到本应用窗口关闭为止，之后需要重新输入，不会写入本机存储。"}
        </p>
        <details className={s.devInfo}>
          <summary>开发信息 · 当前智能</summary>
          {devInfo?.available ? (
            <>
              <p>Provider：{devInfo.provider === "mock" ? "mock（开发演示应答，无真实模型）" : devInfo.provider}</p>
              <p>
                Model：<code>{devInfo.model}</code>
              </p>
              <p>Source：应用内显式连接</p>
              {devInfo.endpoint && <p>Endpoint：<code>{devInfo.endpoint}</code></p>}
              <p>
                First-Move 与普通回答共用同一连接；thinking {devInfo.thinking}。
              </p>
              <p>
                超时：开场判断 {Math.round(devInfo.timeouts.firstMoveMs / 1000)}s ·
                材料建议 {Math.round(devInfo.timeouts.adviceMs / 1000)}s · 本机检查{" "}
                {Math.round(devInfo.timeouts.probeMs / 1000)}s
              </p>
              <p>
                输出上限：开场 {devInfo.outputTokens.firstMove} · 材料{" "}
                {devInfo.outputTokens.advice} tokens
              </p>
              <p>文档正文提取：{devInfo.docExtraction}</p>
              <p>系统检查：{devInfo.systemProbe}</p>
              <p className={s.muted}>API Key 永不显示、永不写入日志。</p>
            </>
          ) : (
            <p className={s.muted}>
              当前未连接 AI 服务：没有任何显式配置，Prompter
              不会调用模型；仓库或环境中的开发配置文件也不会被使用。
            </p>
          )}
        </details>
        <div className={s.dialogActions}>
          <button className={s.secondary} onClick={clearConnection}>
            清除连接
          </button>
          <button className={s.primary} onClick={() => void saveConnection()}>
            保存并启用
          </button>
        </div>
      </dialog>
    </div>
  );
}
