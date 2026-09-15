"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Markdown } from "../components/Markdown";
import { directAnswer, materialInvitation } from "./direct";
import { handoff } from "./inspection";
import type {
  Answer,
  Evidence,
  Inspection,
  Preview,
  ProviderSettings,
  Receipt,
  Scope,
} from "./types";
import s from "./next.module.css";

const SETTINGS = "prompter-next.p0.connection";
const initialSettings: ProviderSettings = {
  enabled: false,
  provider: "openai-compatible",
  model: "",
  apiKey: "",
  baseURL: "",
};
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
    | "settings";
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
              .map((x) => `${x.name}${x.line ? `:${x.line}` : ""}`)
              .join("、")}
          </summary>
          {item.sources.map((x, i) => (
            <div className={s.source} key={i}>
              <span>
                {x.name}
                {x.line ? ` · 第 ${x.line} 行` : " · 文件内容校验"}
              </span>
              {x.quote && <blockquote>{x.quote}</blockquote>}
            </div>
          ))}
        </details>
      )}
    </li>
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

export function NextApp() {
  const [desktop, setDesktop] = useState(false);
  const [theme, setTheme] = useState("light");
  const [input, setInput] = useState("");
  const [goal, setGoal] = useState("");
  const [directMode, setDirectMode] = useState(false);
  const [scope, setScope] = useState<Scope | null>(null);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [history, setHistory] = useState<Receipt[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [settings, setSettings] = useState<ProviderSettings>(initialSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [share, setShare] = useState(false);
  const [suggestion, setSuggestion] = useState("");
  const [artifact, setArtifact] = useState("");
  const [notice, setNotice] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const previewDialog = useRef<HTMLDialogElement>(null);
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const active = Boolean(goal);

  useEffect(() => {
    setDesktop(Boolean(window.prompterNext));
    document.documentElement.lang = "zh-CN";
    setTheme(
      window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light",
    );
    try {
      const raw = localStorage.getItem(SETTINGS);
      if (raw) setSettings({ ...initialSettings, ...JSON.parse(raw) });
    } catch {
      /* session settings still work */
    }
  }, []);
  useEffect(() => {
    if (preview) previewDialog.current?.showModal();
    else previewDialog.current?.close();
  }, [preview]);
  useEffect(() => {
    if (settingsOpen) settingsDialog.current?.showModal();
    else settingsDialog.current?.close();
  }, [settingsOpen]);

  async function run(label: string, work: () => Promise<void>) {
    if (busy) return;
    setError("");
    setNotice("");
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
      setBusy("");
    }
  }
  async function select(kind: "files" | "folder") {
    if (!window.prompterNext) {
      setNotice(
        "文件与文件夹需要本机入口。在仓库运行 npm run next:desktop 即可打开。",
      );
      return;
    }
    await run("正在选择材料", async () => {
      const chosen = await window.prompterNext!.select(kind);
      if (!chosen) return;
      if (scope) await window.prompterNext!.revoke(scope.id);
      setScope(chosen);
      setInspection(null);
      setReceipt(null);
      setSuggestion("");
      setShare(false);
      setArtifact("");
      inputRef.current?.focus();
    });
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    const direct = directAnswer(text);
    if (direct) {
      if (scope) void window.prompterNext?.revoke(scope.id).catch(() => {});
      setScope(null);
      setDirectMode(true);
      setGoal(text);
      setAnswer(direct);
      setInspection(null);
      setReceipt(null);
      setArtifact("");
      setSuggestion("");
      setInput("");
      setError("");
      return;
    }
    const currentGoal = inspection && goal ? `${goal}\n接着：${text}` : text;
    setDirectMode(false);
    setGoal(currentGoal);
    setAnswer(null);
    setReceipt(null);
    setArtifact("");
    setSuggestion("");
    setShare(false);
    if (scope && window.prompterNext) {
      await run("只读查看中 · 尚未修改任何文件", async () => {
        setInspection(null);
        setInspection(
          await window.prompterNext!.inspect(scope.id, currentGoal),
        );
        setInput("");
      });
      return;
    }
    const invitation = materialInvitation(text);
    if (invitation) {
      setAnswer(invitation);
      setInput("");
      return;
    }
    setDirectMode(true);
    await run("正在回答", async () => {
      setAnswer(
        window.prompterNext
          ? await window.prompterNext.answer(text, settings)
          : {
              text: "这个问题可以直接回答。请从本机入口接入语言模型后重试；这里无需创建计划或填写问卷。",
            },
      );
      setInput("");
    });
  }
  async function inspectChosen() {
    if (!scope || !goal) return;
    setAnswer(null);
    setReceipt(null);
    setSuggestion("");
    setArtifact("");
    setShare(false);
    await run("只读查看中 · 尚未修改任何文件", async () =>
      setInspection(await window.prompterNext!.inspect(scope.id, goal)),
    );
  }
  async function reset() {
    if (busy) return;
    if (scope) await window.prompterNext?.revoke(scope.id);
    setGoal("");
    setDirectMode(false);
    setInput("");
    setScope(null);
    setInspection(null);
    setAnswer(null);
    setReceipt(null);
    setPreview(null);
    setError("");
    setNotice("");
    setSuggestion("");
    setArtifact("");
    setShare(false);
    inputRef.current?.focus();
  }
  const observed =
    inspection?.findings.filter((f) => f.state === "observed") ?? [];
  const inferred =
    inspection?.findings.filter((f) => f.state === "inferred") ?? [];
  const unknown =
    inspection?.findings.filter((f) => f.state === "unknown") ?? [];
  const examples = [
    "Downloads 太乱了，我想整理一下。",
    "AI 做的东西坏了，修了好几遍还是不行。",
    "这个周五要交，老师的东西都在这里。",
  ];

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
          <span className={s.version}>NEXT · P0</span>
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
        {!active ? (
          <section className={s.hero}>
            <div className={s.eyebrow}>把事情往前带一步</div>
            <h1>你想把什么事情办成？</h1>
            <p>你告诉我目标。剩下的，我们先把下一步做对。</p>
          </section>
        ) : directMode ? (
          <section className={s.directGoal}>
            <h1>{goal}</h1>
          </section>
        ) : (
          <section className={s.goal}>
            <div className={s.eyebrow}>正在处理的这件事</div>
            <h1>{goal}</h1>
            <button
              className={s.textButton}
              onClick={() => void reset()}
              disabled={!!busy}
            >
              开始另一件事
            </button>
          </section>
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

        {answer && (
          <section className={s.answer} aria-label="直接回答">
            <div className={s.formatted}>
              <Markdown source={answer.text} />
            </div>
            {answer.link && (
              <a
                className={s.answerLink}
                href={answer.link.url}
                target="_blank"
                rel="noreferrer"
              >
                {answer.link.label}
                <Icon name="arrow" size={18} />
              </a>
            )}
            {answer.needsMaterial && scope && (
              <button
                className={s.primary}
                onClick={() => void inspectChosen()}
                disabled={!!busy}
              >
                查看已选材料 <Icon name="arrow" size={17} />
              </button>
            )}
          </section>
        )}

        {inspection && (
          <section aria-label="查看结果" className={s.results}>
            <div className={s.resultHeading}>
              <div className={s.eyebrow}>先看到了这些</div>
              <h2>
                {observed.some((f) => f.kind === "duplicate")
                  ? "有内容完全相同的文件，也有值得保留的线索。"
                  : inspection.counts.read
                    ? `读到了 ${inspection.counts.read} 份材料，先有这些依据。`
                    : "先把读不到的部分说清楚。"}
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
                    onClick={() => setArtifact(handoff(inspection, goal))}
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
                  onClick={() => void inspectChosen()}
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
                份已读材料的文件名和各前 2,000
                字符，以及目标文字发给连接设置中的服务。封存材料和绝对路径不发送。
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
              {!settings.enabled && (
                <button
                  className={s.textButton}
                  onClick={() => setSettingsOpen(true)}
                >
                  先连接已有的模型服务
                </button>
              )}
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
            {artifact && (
              <section className={s.artifact}>
                <div className={s.row}>
                  <h3>下一步清单</h3>
                  <button
                    className={s.textButton}
                    onClick={() =>
                      void run("复制清单", async () => {
                        await navigator.clipboard.writeText(artifact);
                        setNotice(
                          "已复制清单，可以交给执行端；这件事仍未执行。",
                        );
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
          </section>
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
            {active
              ? directMode
                ? "再问一句"
                : "接着做这件事"
              : "你想把什么事情办成？"}
          </label>
          <textarea
            id="next-goal"
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={8000}
            placeholder={
              active
                ? directMode
                  ? "再问一句…"
                  : "接着说，或补充新的线索…"
                : "说说你想做成的事，也可以把材料放进来…"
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
                onClick={() => void select("files")}
                disabled={!!busy}
              >
                <Icon name="plus" size={18} />
                加文件
              </button>
              <button
                type="button"
                className={s.attach}
                onClick={() => void select("folder")}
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
        {!active && (
          <>
            <p className={s.localNote}>
              <Icon name="shield" size={15} />
              先看材料，再谈下一步。动手之前，你能看见并决定。
            </p>
            <section className={s.examples} aria-label="试着从这些事情开始">
              {examples.map((example, i) => (
                <button
                  key={example}
                  onClick={() => {
                    setInput(example);
                    inputRef.current?.focus();
                  }}
                >
                  <span>0{i + 1}</span>
                  {example}
                  <Icon name="arrow" size={15} />
                </button>
              ))}
            </section>
            <button
              className={s.simpleExample}
              onClick={() => {
                setDirectMode(true);
                setGoal("DeepSeek 官网");
                setAnswer(directAnswer("DeepSeek 官网"));
              }}
            >
              也可以只是问一句：DeepSeek 官网 <Icon name="arrow" size={14} />
            </button>
          </>
        )}
        <footer className={s.footer}>
          {desktop
            ? "材料先留在本机 · 仅在明确允许后发送摘录"
            : "Prompter Next P0 · 本机入口可查看文件与文件夹"}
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
                写入前再检查冲突，写入后对比原文与副本内容，结果和未完成项保存在本地收据中。P0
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
          本地查看和整理副本不需要模型。其他问题可使用你已有的服务；只用一次简短回答，不要求特定品牌或昂贵模型。
        </p>
        <label className={s.checkLabel}>
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(e) =>
              setSettings({ ...settings, enabled: e.target.checked })
            }
          />
          使用我的模型连接回答问题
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
            placeholder="填写已有连接的模型名称"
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
        <p className={s.muted}>
          启用后，你输入的目标会发送给该服务；文件正文仍需每次明确允许。设置（含
          Key）只保存在这台电脑的应用浏览器存储中，未加密，不进入收据或日志。
        </p>
        <div className={s.dialogActions}>
          <button
            className={s.primary}
            onClick={() => {
              try {
                localStorage.setItem(SETTINGS, JSON.stringify(settings));
                setSettingsOpen(false);
                setNotice("连接设置已保存在本机。");
              } catch {
                setNotice("无法保存到本机；设置仅在本次打开期间生效。");
                setSettingsOpen(false);
              }
            }}
          >
            保存
          </button>
        </div>
      </dialog>
    </div>
  );
}
