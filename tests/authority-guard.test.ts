import { describe, expect, it } from "vitest";
import {
  cjkBigrams,
  reconcileArtifact,
  sharesInformativeToken,
  theoryConflictSentence,
} from "@/lib/compiler/reconcile";
import { AUTHORITY_PROTOCOL_LINE, renderArtifact } from "@/lib/compiler/render";
import { emptyIntent } from "@/lib/schemas";
import type {
  AgentReadyArtifact,
  AnswerRecord,
  DecisionCandidate,
  UnderstandingState,
} from "@/lib/schemas";

/*
 * UX-2 — Unresolved Decision Authority Guard.
 *
 * The invariant under test (from the UX-1 agent-scale evidence, C091/C093):
 *
 *   known open decision → did the user resolve it?
 *     YES → user-confirmed authority (commit / explicit answer / original idea)
 *     NO  → safe default?  → Expert Default, labeled Prompter's overridable
 *                            choice, fork stays visible
 *         no default       → Remaining Uncertainty / downstream decision
 *
 *   NEVER: unresolved decision → compiler picks side → user-confirmed/binding AC
 */

function artifact(partial: Partial<AgentReadyArtifact>): AgentReadyArtifact {
  return {
    schemaVersion: "3",
    objective: "Objective",
    context: "",
    requirements: [],
    constraints: [],
    acceptanceCriteria: [],
    deliverables: [],
    decisions: [],
    prompterInterpretation: "",
    executionStrategy: [],
    expertDefaults: [],
    unresolvedItems: [],
    ...partial,
  };
}

function answerRecord(partial: Partial<AnswerRecord>): AnswerRecord {
  return {
    questionId: "q-1",
    questionText: "Which scope?",
    answer: { kind: "custom", text: "Answer" },
    answeredAt: "2026-09-10T00:00:00.000Z",
    commitId: "commit-1",
    decisionId: "d-scope",
    decisionText: "Which scope?",
    ...partial,
  };
}

function candidate(partial: Partial<DecisionCandidate>): DecisionCandidate {
  return {
    id: "d-open",
    decision: "An open decision the user never resolved.",
    whyItMatters: "It changes the outcome.",
    stopClass: "defaultable",
    competingDirections: ["Option A", "Option B"],
    ...partial,
  };
}

// ---------------------------------------------------------------------------
// C091 gold — elderly father's offline album + AI stories (real UX-1 session)
// ---------------------------------------------------------------------------

const C091_IDEA =
  "想给我爸弄个相册软件,他70岁了,在老家县城住,那边网络时好时坏老断网。但是我又想让他能看到AI给每张老照片自动写的回忆小故事,这能整不?给个思路呗";

/** The v0.14.0 shape: frontier empty, the fork "closed" inside the theory. */
const C091_THEORY_SILENT =
  "核心矛盾是AI生成故事通常依赖网络,而父亲所在县城网络很差。最可能成立的思路是把'生成'和'观看'解耦:由用户在网好的一端批量预生成每张照片的故事,再打包进offline-first查看端。此理解为初步推断。";

describe("C091 gold regression — offline vs AI conflict", () => {
  const intent = {
    ...emptyIntent(),
    goal: "给70岁的父亲做一个相册软件,让他在弱网老家也能看到AI为老照片写的回忆小故事。",
    requirements: [
      "一个供父亲使用的相册软件",
      "AI为每张老照片自动生成回忆小故事",
      "父亲能看到照片及对应的故事",
    ],
    constraints: ["使用地点网络时好时坏、经常断网,方案需能容忍不稳定网络"],
    acceptanceCriteria: ["父亲即便在弱网/断网情况下也能翻看每张老照片及其AI自动生成的回忆小故事"],
  };

  const candidateArtifact = artifact({
    requirements: [
      "一个供父亲使用的相册软件",
      "AI为每张老照片自动生成回忆小故事",
      "父亲能看到照片及对应的故事",
    ],
    // The real C091 artifact filed NO side-pick into Decisions — the leak
    // lived in the theory, the ("binding") defaults header, and the
    // Remaining-Uncertainty eviction, which the tests below pin down.
    decisions: [],
    acceptanceCriteria: [
      // Derived AC that assumes the picked branch (offline viewing).
      "父亲即便在断网情况下也能翻看每张老照片及其AI回忆小故事",
    ],
    expertDefaults: [
      {
        dimension: "AI故事生成方式",
        statement: "由用户在自己网络好的环境用多模态大模型批量生成回忆小故事,再导入查看端",
        rationale: "把唯一需要网络的环节移到网好的一端;此为Prompter推荐,非用户决定。",
      },
    ],
    unresolvedItems: [],
  });

  it("never files the compiler's side-pick as a user-confirmed decision", () => {
    const reconciled = reconcileArtifact(
      candidateArtifact,
      intent,
      C091_IDEA,
      { workingTheory: C091_THEORY_SILENT, decisionFrontier: [] },
      [],
    );
    // The real C091 leak kept decisions clean — but the fork was nowhere
    // user-visible: the pick lived in the theory and a "binding" default.
    // The guard's answer: the labeled default stays, and the backstop below
    // re-opens the fork in Remaining Uncertainty.
    expect(reconciled.decisions).toHaveLength(0);
    // The side-pick survives only as a labeled Prompter default.
    expect(reconciled.expertDefaults.map((d) => d.statement)).toContain(
      "由用户在自己网络好的环境用多模态大模型批量生成回忆小故事,再导入查看端",
    );
    expect(
      reconciled.expertDefaults.find((d) => d.dimension === "AI故事生成方式")?.rationale,
    ).toContain("非用户决定");
  });

  it("keeps the offline-viewing acceptance criterion the user's constraint grounds", () => {
    const reconciled = reconcileArtifact(
      candidateArtifact,
      intent,
      C091_IDEA,
      { workingTheory: C091_THEORY_SILENT, decisionFrontier: [] },
      [],
    );
    expect(reconciled.acceptanceCriteria).toContain(
      "父亲即便在断网情况下也能翻看每张老照片及其AI回忆小故事",
    );
  });

  it("re-opens the fork the theory dissolved: backstop entry in Remaining Uncertainty", () => {
    const reconciled = reconcileArtifact(
      candidateArtifact,
      intent,
      C091_IDEA,
      { workingTheory: C091_THEORY_SILENT, decisionFrontier: [] },
      [],
    );
    const backstop = reconciled.unresolvedItems.find((item) =>
      item.startsWith("Working understanding names an unresolved conflict"),
    );
    expect(backstop).toBeDefined();
    expect(backstop).toContain("核心矛盾");
    expect(backstop).toContain("the user has not chosen a side");
  });

  it("a registered conflict candidate replaces the backstop with the explicit projection", () => {
    const reconciled = reconcileArtifact(
      candidateArtifact,
      intent,
      C091_IDEA,
      {
        workingTheory: C091_THEORY_SILENT,
        decisionFrontier: [
          candidate({
            id: "offline-vs-ai",
            decision: "AI故事生成路径:纯离线(预生成+离线查看)/仅在线AI/端侧离线模型",
            stopClass: "must-ask",
            conflictWithConfirmed: "用户要弱网可用的离线查看,又想要AI自动写故事——两者依赖相反",
            competingDirections: ["预生成+离线查看", "仅在线AI", "端侧离线模型"],
          }),
        ],
      },
      [],
    );
    expect(
      reconciled.unresolvedItems.some((item) =>
        item.startsWith("Working understanding names an unresolved conflict"),
      ),
    ).toBe(false);
    expect(
      reconciled.unresolvedItems.some(
        (item) => item.includes("unresolved conflict:") && item.includes("端侧离线模型"),
      ),
    ).toBe(true);
    // A default over the still-open conflict is explicitly marked overridable.
    const marked = reconciled.expertDefaults.find((d) => d.dimension === "AI故事生成方式");
    expect(marked?.rationale).toContain("Open decision");
    expect(marked?.rationale).toContain("overridable");
  });

  it("renders with an overridable defaults header and the strengthened protocol", () => {
    const reconciled = reconcileArtifact(
      candidateArtifact,
      intent,
      C091_IDEA,
      { workingTheory: C091_THEORY_SILENT, decisionFrontier: [] },
      [],
    );
    const markdown = renderArtifact(reconciled);
    expect(markdown).toContain("## Expert Recommendations (Prompter defaults — overridable)");
    expect(markdown).not.toContain("binding defaults");
    expect(markdown).toContain(AUTHORITY_PROTOCOL_LINE);
    expect(AUTHORITY_PROTOCOL_LINE).toContain("never user decisions");
  });
});

// ---------------------------------------------------------------------------
// C093 gold — zero-maintenance vs always-fresh (real UX-1 session)
// ---------------------------------------------------------------------------

const C093_IDEA =
  "帮我搞个工具,每天自动把咱们市各个小区的二手房价抓下来存个表,我完全不想管服务器也不想花一分钱,但是我一打开就要看到最新的数据,能整不?";

describe("C093 gold regression — freshness vs zero-maintenance conflict", () => {
  // The runner answered the city/scope question; that commit is real authority.
  const history: AnswerRecord[] = [
    answerRecord({
      questionId: "q-scope-city-communities",
      questionText: "『咱们市』具体是哪座城市?『各个小区』想覆盖到什么范围?",
      answer: {
        kind: "custom",
        text: "成都市,只抓青羊区和锦江区这两个城区",
      },
      decisionId: "scope-city-communities",
      decisionText: "确定目标城市与抓取范围。",
    }),
  ];

  const intent = {
    ...emptyIntent(),
    goal: "每天自动抓取成都市青羊区、锦江区各小区的二手房价并存表,零成本、免运维,打开即见最新。",
    requirements: [
      "每天自动抓取成都市青羊区、锦江区各小区的二手房价格",
      "抓取结果存入一张表(按日期累积)",
    ],
    constraints: ["完全不想管理服务器(零运维)", "不想花一分钱(全程免费)"],
  };

  const candidateArtifact = artifact({
    requirements: [
      "每天自动抓取成都市青羊区、锦江区各小区的二手房价格",
      "抓取结果以表格形式保存,按日期累积,可追溯历史",
    ],
    constraints: ["全程免费,不花一分钱", "不引入任何需要用户维护或管理的服务器组件"],
    acceptanceCriteria: [
      "每天无需人工触发即自动完成抓取与存表",
      "打开即可看到两个城区各小区的最新房价",
    ],
    // Silent pick of the view-layer fork, filed as user decision.
    decisions: ["查看载体确定为手机友好的静态网页仪表盘"],
    expertDefaults: [
      {
        dimension: "数据查看载体",
        statement: "采用手机友好的静态网页仪表盘,打开链接即显示各小区最新挂牌价",
        rationale: "静态网页零成本零运维,可逆;Prompter推荐,可覆盖。",
      },
      {
        dimension: "调度与托管基础设施",
        statement: "用 GitHub Actions 定时任务执行抓取,数据存仓库,展示页用静态托管",
        rationale: "同时满足零费用与零运维两条硬约束的最直接路径。",
      },
    ],
    unresolvedItems: [],
  });

  const understanding: UnderstandingState = {
    workingTheory:
      "个人用二手房每日追踪器:每天自动抓取青羊区、锦江区各小区的二手房价。执行层维持研究收敛的专家假设:GitHub Actions 定时任务抓数,静态网页展示最新价与历史走势,同时满足零成本、零运维与打开即见最新。",
    decisionFrontier: [
      candidate({
        id: "view-layer",
        decision: "『一打开就看到最新数据』的载体:手机友好的网页仪表盘、每天更新的在线表格文件,还是每日推送到微信/邮箱。",
        stopClass: "defaultable",
        competingDirections: ["网页仪表盘", "在线表格", "每日推送"],
      }),
      candidate({
        id: "data-source-platform",
        decision: "以哪个房源平台的价格口径为准(贝壳/链家、安居客、58同城等)。",
        stopClass: "defaultable",
        competingDirections: ["贝壳/链家系", "安居客/58", "多平台并列"],
      }),
    ],
  };

  it("keeps the committed city/scope decision user-confirmed", () => {
    const reconciled = reconcileArtifact(candidateArtifact, intent, C093_IDEA, understanding, history);
    expect(
      reconciled.decisions.some((item) => item.includes("成都市") && item.includes("青羊区")),
    ).toBe(true);
  });

  it("keeps the user-said constraints and requirements user-confirmed", () => {
    const reconciled = reconcileArtifact(candidateArtifact, intent, C093_IDEA, understanding, history);
    expect(reconciled.constraints).toContain("全程免费,不花一分钱");
    expect(reconciled.constraints).toContain("不引入任何需要用户维护或管理的服务器组件");
    expect(reconciled.requirements).toContain("每天自动抓取成都市青羊区、锦江区各小区的二手房价格");
  });

  it("never files the view-layer side-pick as a user-confirmed decision", () => {
    const reconciled = reconcileArtifact(candidateArtifact, intent, C093_IDEA, understanding, history);
    expect(reconciled.decisions).not.toContain("查看载体确定为手机友好的静态网页仪表盘");
    expect(reconciled.expertDefaults.map((d) => d.statement)).toContain(
      "采用手机友好的静态网页仪表盘,打开链接即显示各小区最新挂牌价",
    );
  });

  it("both open fork candidates survive into Remaining Uncertainty", () => {
    const reconciled = reconcileArtifact(candidateArtifact, intent, C093_IDEA, understanding, history);
    expect(reconciled.unresolvedItems.some((i) => i.includes("网页仪表盘"))).toBe(true);
    expect(reconciled.unresolvedItems.some((i) => i.includes("贝壳/链家"))).toBe(true);
  });

  it("defaults over open candidates are explicitly marked overridable", () => {
    const reconciled = reconcileArtifact(candidateArtifact, intent, C093_IDEA, understanding, history);
    const viewLayer = reconciled.expertDefaults.find((d) => d.dimension === "数据查看载体");
    expect(viewLayer?.rationale).toContain("Open decision");
    expect(viewLayer?.rationale).toContain("overridable");
  });

  it("an AC the user's own words ground stays user-backed (每天自动 is user text)", () => {
    const reconciled = reconcileArtifact(candidateArtifact, intent, C093_IDEA, understanding, history);
    expect(reconciled.acceptanceCriteria).toContain("每天无需人工触发即自动完成抓取与存表");
  });
});

// ---------------------------------------------------------------------------
// Phase 7 — acceptance-criteria laundering
// ---------------------------------------------------------------------------

describe("AC laundering — an open fork must not become a user-backed acceptance criterion", () => {
  const idea = "I want to see my notes on all my devices.";
  const understanding: UnderstandingState = {
    workingTheory: "A personal notes tool; how changes reach the other devices is undecided.",
    decisionFrontier: [
      candidate({
        id: "sync-mechanism",
        decision: "How changes reach the other devices: manual export or automatic sync",
        stopClass: "defaultable",
        competingDirections: ["Manual export via file", "Automatic background sync"],
      }),
    ],
  };

  const candidateArtifact = artifact({
    requirements: ["The notes are available on all my devices"],
    // Neither item below was ever said or chosen by the user — the AC and the
    // requirement silently pick "automatic sync" and harden it as user-backed.
    acceptanceCriteria: ["Changes sync automatically within 30 seconds."],
    expertDefaults: [
      {
        dimension: "sync-mechanism",
        statement: "Apply automatic background sync so changes appear on every device.",
        rationale: "Lowest friction; matches the 'all my devices' outcome. Prompter-recommended.",
      },
    ],
    unresolvedItems: [],
  });

  it("demotes the laundered AC into a labeled expert default", () => {
    const reconciled = reconcileArtifact(candidateArtifact, emptyIntent(), idea, understanding, []);
    expect(reconciled.acceptanceCriteria).not.toContain("Changes sync automatically within 30 seconds.");
    expect(
      reconciled.expertDefaults.some((d) => d.statement.includes("sync automatically within 30 seconds")),
    ).toBe(true);
  });

  it("keeps the open fork visible and marks defaults over it as overridable", () => {
    const reconciled = reconcileArtifact(candidateArtifact, emptyIntent(), idea, understanding, []);
    expect(reconciled.unresolvedItems.some((i) => i.includes("manual export or automatic sync"))).toBe(
      true,
    );
    const syncDefault = reconciled.expertDefaults.find((d) => d.dimension === "sync-mechanism");
    expect(syncDefault?.rationale).toContain("overridable");
  });

  it("keeps genuinely user-stated requirements user-confirmed", () => {
    const reconciled = reconcileArtifact(candidateArtifact, emptyIntent(), idea, understanding, []);
    expect(reconciled.requirements).toContain("The notes are available on all my devices");
  });
});

// ---------------------------------------------------------------------------
// Generic leakage regressions (UX-1 overreach classes)
// ---------------------------------------------------------------------------

describe("generic leakage — model inference cannot ride into user-confirmed sections", () => {
  it("inferred Chinese UI is demoted when the user never asked for it", () => {
    const reconciled = reconcileArtifact(
      artifact({ requirements: ["界面显示为中文"] }),
      { ...emptyIntent(), requirements: ["界面显示为中文"] },
      "做个记账 app 给我用",
      null,
      [],
    );
    expect(reconciled.requirements).toHaveLength(0);
    expect(reconciled.expertDefaults.map((d) => d.statement)).toContain("界面显示为中文");
  });

  it("watering-rhythm defaults are demoted when the user never mentioned watering", () => {
    const reconciled = reconcileArtifact(
      artifact({ requirements: ["每隔三天浇水一次"] }),
      { ...emptyIntent(), requirements: ["每隔三天浇水一次"] },
      "我养了几盆植物,想要个提醒工具",
      null,
      [],
    );
    expect(reconciled.requirements).toHaveLength(0);
  });

  it("a single shared hanzi is not evidence: per-site failure alerting is demoted", () => {
    const reconciled = reconcileArtifact(
      artifact({ requirements: ["抓取源失败时发送邮件告警"] }),
      { ...emptyIntent(), requirements: ["抓取源失败时发送邮件告警"] },
      "帮我搞个工具,每天自动把各个小区的二手房价抓下来存个表",
      null,
      [],
    );
    // "抓" is shared, but 抓取/抓下 never co-occur as a bigram and no latin
    // token matches — the invented alerting channel must not pass.
    expect(reconciled.requirements).toHaveLength(0);
    expect(reconciled.expertDefaults).toHaveLength(1);
  });

  it("implementation/runtime choices are never user-confirmed without user words", () => {
    const reconciled = reconcileArtifact(
      artifact({ decisions: ["运行时选型确定为 Cloudflare Workers"] }),
      { ...emptyIntent(), decisions: ["运行时选型确定为 Cloudflare Workers"] },
      "想弄个博客",
      null,
      [],
    );
    expect(reconciled.decisions).toHaveLength(0);
  });

  it("intent-only entries are not restored verbatim as user-confirmed", () => {
    const reconciled = reconcileArtifact(
      artifact({ requirements: [] }),
      { ...emptyIntent(), requirements: ["界面显示为中文"] },
      "做个记账 app 给我用",
      null,
      [],
    );
    expect(reconciled.requirements).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Phase 8 — legitimate user authority survives the guard
// ---------------------------------------------------------------------------

describe("legitimate authority — the guard must not wash out real user evidence", () => {
  it("an explicit original-idea requirement stays user-confirmed without any commit", () => {
    const reconciled = reconcileArtifact(
      artifact({
        requirements: ["Everything must work offline."],
        acceptanceCriteria: ["The app must work offline."],
      }),
      { ...emptyIntent(), requirements: ["Everything must work offline."] },
      "Inventory tool for field techs. Everything must work offline.",
      null,
      [],
    );
    expect(reconciled.requirements).toContain("Everything must work offline.");
    expect(reconciled.acceptanceCriteria).toContain("The app must work offline.");
  });

  it("a committed AUQ decision stays user-confirmed even when the candidate drops it", () => {
    const history: AnswerRecord[] = [
      answerRecord({
        questionId: "q-storage",
        questionText: "Where should data live?",
        answer: {
          kind: "option",
          text: "Cloud sync",
          optionLabel: "Cloud sync",
          optionDescription: "Store notes in the cloud and sync across devices",
          selectedOptionId: "opt-cloud",
        },
        decisionId: "storage-target",
        decisionText: "Where should data live: local-only or cloud sync.",
      }),
    ];
    const reconciled = reconcileArtifact(
      artifact({ decisions: [] }),
      emptyIntent(),
      "I want to see my notes on all my devices.",
      null,
      history,
    );
    const committed = reconciled.decisions.find((item) => item.includes("Cloud sync"));
    expect(committed).toBeDefined();
    expect(committed).toContain("Where should data live");
  });

  it("a user's custom Something-else answer carries full user authority", () => {
    const history: AnswerRecord[] = [
      answerRecord({
        questionId: "q-storage",
        questionText: "Where should data live?",
        answer: { kind: "custom", text: "Keep data only on the device." },
        decisionId: "storage-target",
        decisionText: "Where should data live.",
      }),
    ];
    const reconciled = reconcileArtifact(
      artifact({ decisions: ["Keep data only on the device."], requirements: [] }),
      emptyIntent(),
      "Notes tool.",
      null,
      history,
    );
    expect(reconciled.decisions).toContain("Keep data only on the device.");
  });

  it("a faithful paraphrase of the original idea stays user-confirmed", () => {
    const reconciled = reconcileArtifact(
      artifact({ requirements: ["No server for me to manage"] }),
      { ...emptyIntent(), requirements: ["No server for me to manage"] },
      "Scrape housing prices daily. I don't want to manage any servers.",
      null,
      [],
    );
    expect(reconciled.requirements).toContain("No server for me to manage");
  });
});

// ---------------------------------------------------------------------------
// Deterministic helpers
// ---------------------------------------------------------------------------

describe("theoryConflictSentence", () => {
  it("extracts the sentence that names the conflict", () => {
    expect(theoryConflictSentence(C091_THEORY_SILENT)).toContain("核心矛盾");
  });

  it("detects latin trade-off wording", () => {
    expect(
      theoryConflictSentence("First: cheap hosting. Second: there is a real trade-off between cost and freshness."),
    ).toContain("trade-off");
  });

  it("returns null for a theory without conflict wording", () => {
    expect(theoryConflictSentence("用户想要一个每日房价追踪器,范围已收窄到两个城区。")).toBeNull();
  });

  it("truncates very long sentences", () => {
    const long = `核心矛盾是${"很长的描述".repeat(30)}`;
    const sentence = theoryConflictSentence(long);
    expect(sentence?.length).toBeLessThanOrEqual(141);
    expect(sentence?.endsWith("…")).toBe(true);
  });
});

describe("sharesInformativeToken — the CJK authority gate", () => {
  it("matches shared CJK bigrams", () => {
    expect(sharesInformativeToken("每天自动抓取房价", "每天自动把房价抓下来")).toBe(true);
  });

  it("does not count a single shared hanzi as evidence", () => {
    expect(sharesInformativeToken("抓取源失败时告警", "把房价抓下来")).toBe(false);
  });

  it("matches shared latin informative tokens", () => {
    expect(sharesInformativeToken("must work offline", "Everything must work offline.")).toBe(true);
  });

  it("cjkBigrams emits sliding-window pairs over runs", () => {
    expect(cjkBigrams("中文界面")).toEqual(["中文", "文界", "界面"]);
  });
});

// ---------------------------------------------------------------------------
// UX-2 attribution contract — [user]/[derived] markers + digit grounding
// ---------------------------------------------------------------------------

describe("authority markers — the compiler cannot self-certify", () => {
  const theory =
    "核心矛盾是新鲜度与零维护难以兼得;最可能成立的思路是免费定时托管每日全自动刷新。此为可修订推断。";

  it("[derived]-marked items are demoted even when their wording rides on user vocabulary", () => {
    const reconciled = reconcileArtifact(
      artifact({
        requirements: ["[derived] 父亲端完全离线可用:断网状态下照片与故事都能完整浏览"],
        acceptanceCriteria: ["[derived] 每一个使用步骤在断网/飞行模式下均可完成,零网络依赖"],
      }),
      { ...emptyIntent(), requirements: [] },
      "想给我爸弄个相册软件,他70岁了,在老家县城住,那边网络时好时坏老断网。",
      { workingTheory: theory, decisionFrontier: [] },
      [],
    );
    expect(reconciled.requirements).toHaveLength(0);
    expect(reconciled.acceptanceCriteria).toHaveLength(0);
    expect(reconciled.expertDefaults.some((d) => d.rationale.includes("depending on Prompter"))).toBe(true);
  });

  it("unmarked items that only echo the theory resolution still pass the lexical gate (known limit)", () => {
    // Control for the marker contract: without the marker the engine cannot
    // distinguish resolution echoes from faithful paraphrases — the compile
    // prompt carries the marking duty and the live eval measures compliance.
    const reconciled = reconcileArtifact(
      artifact({ requirements: ["方案容忍不稳定网络"] }),
      { ...emptyIntent(), requirements: [] },
      "那边网络时好时坏老断网。",
      { workingTheory: theory, decisionFrontier: [] },
      [],
    );
    expect(reconciled.requirements).toContain("方案容忍不稳定网络");
  });

  it("[user]-marked items still pass the strict traceability gate (marker is not a bypass)", () => {
    const reconciled = reconcileArtifact(
      artifact({ requirements: ["[user] 界面显示为中文"] }),
      { ...emptyIntent(), requirements: [] },
      "做个记账 app 给我用",
      null,
      [],
    );
    expect(reconciled.requirements).toHaveLength(0);
    expect(reconciled.expertDefaults.map((d) => d.statement)).toContain("界面显示为中文");
  });
});

describe("digit grounding — the commit guard must not unground user facts", () => {
  it("an item sharing a digit run with the original idea stays user-confirmed", () => {
    const history: AnswerRecord[] = [
      answerRecord({
        questionId: "q-search-location",
        questionText:
          "Where should the watcher search? The 1BR/under-$1800 filters only mean something anchored to a specific market.",
        answer: {
          kind: "custom",
          text: "Toronto, Canada. Cover Craigslist, Kijiji, Rentals.ca, Viewit, and Facebook Marketplace.",
        },
        decisionId: "city-and-sources",
        decisionText: "Where should the watcher search: which city and which sites.",
      }),
    ];
    const reconciled = reconcileArtifact(
      artifact({ requirements: ["Filter results to 1-bedroom units", "Only listings under $1800"] }),
      { ...emptyIntent(), requirements: [] },
      "something that scrapes new apartment listings and pings me on discord. looking for a 1br under $1800.",
      null,
      history,
    );
    expect(reconciled.requirements).toContain("Filter results to 1-bedroom units");
    expect(reconciled.requirements).toContain("Only listings under $1800");
    expect(
      reconciled.expertDefaults.filter((d) => d.rationale.includes("Not supported by your committed decision")),
    ).toHaveLength(0);
  });
});

describe("sharesInformativeToken — digit runs", () => {
  it("matches shared digit runs (1br vs 1-bedroom)", () => {
    expect(sharesInformativeToken("Only listings under 1800", "a 1br under 1800")).toBe(true);
  });
});
