import { describe, expect, it } from "vitest";
import { conflictRegistrationProblem } from "@/lib/llm/conflict-registration";
import { sessionReducer } from "@/lib/engine/reducer";
import {
  AUQ_ASK_POLICY,
} from "@/lib/llm/prompts/ask-policy";
import { INTENT_ANALYSIS_SYSTEM } from "@/lib/llm/prompts/intent-analysis";
import { INTENT_UPDATE_SYSTEM } from "@/lib/llm/prompts/intent-update";
import {
  emptyIntent,
  type ClarificationQuestion,
  type DecisionCandidate,
  type GapAssessment,
  type UnderstandingState,
} from "@/lib/schemas";
import { emptySession } from "@/lib/types";

/*
 * UX-3 STOPCLASS CALIBRATION — deterministic gold regressions.
 *
 * Phase 6 gold cases encode the OBSERVED evasion shapes from the UX-1/UX-2
 * live evidence as deterministic rejections or asks; Phase 7 negative
 * controls prove the calibration does not turn Prompter into a questionnaire
 * (denied/resolved/domain-object conflict mentions never fire the guard,
 * and the anti-questionnaire policy language survives).
 *
 * Honest scope boundary (Phase 5): the engine guard can only catch an
 * evasion the model itself NAMES (conflict vocabulary in theory/gaps).
 * Purely silent calibration misses (C002 template, C117 register, C010
 * latency — no conflict words anywhere) are addressed by the prompt
 * contract, not the guard; a test below pins that limit so it is a
 * documented decision, not an accident.
 */

// ---------------------------------------------------------------------------
// Phase 5 guard — gold evasion shapes from the live evidence
// ---------------------------------------------------------------------------

function resultWith(theory: string, frontier: unknown[] = [], remainingGaps: string[] = []) {
  return {
    intent: {},
    understanding: { workingTheory: theory, decisionFrontier: frontier },
    gaps: { sufficientlyClear: false, remainingGaps },
  };
}

const CONFLICT_CANDIDATE = {
  id: "offline-vs-ai",
  decision: "纯离线无AI / 联网时才有AI / 预生成后离线看 — 选哪条路线?",
  whyItMatters: "决定整个产品形态与父亲的实际可用性。",
  stopClass: "must-ask",
  conflictWithConfirmed: "Confirmed: 老家经常断网,必须能离线用。Contradicting desire: 想要AI为每张老照片写回忆故事(依赖联网云模型)。",
  competingDirections: ["纯离线无AI", "联网时才有AI", "预生成后离线看"],
};

describe("conflictRegistrationProblem — gold evasion shapes (Phase 6)", () => {
  it("C091-class: theory names the core conflict while only defaultable sub-forks are registered", () => {
    // Verbatim shape of the UX-2 C091 first-analysis checkpoint: the theory
    // opens with 核心矛盾 and then folds the resolution in as a "可行的默认思路".
    const theory =
      "用户面临的核心矛盾是:AI写故事通常依赖联网,而父亲老家经常断网。可行的默认思路是'离线优先、生成前置':AI故事的生成环节放在网络可用的一侧。";
    const subForks = [
      { id: "view-device", decision: "用什么设备看?", stopClass: "must-ask" },
      { id: "solution-shape", decision: "现成App还是自建?", stopClass: "defaultable" },
      { id: "photo-source", decision: "照片从哪来?", stopClass: "defaultable" },
    ];
    const problem = conflictRegistrationProblem(resultWith(theory, subForks));
    expect(problem).not.toBeNull();
    expect(problem).toContain("conflict not registered");
    expect(problem).toContain("核心矛盾");
    expect(problem).toContain("conflictWithConfirmed");
  });

  it("C093-class: the trade-off surfaces only as a remainingGap naming the mutual exclusion", () => {
    const problem = conflictRegistrationProblem(
      resultWith(
        "整条链路是免费定时任务抓取→写入表格→在线查看。",
        [],
        ["零维护与每日新鲜度互斥,需要用户选择路线"],
      ),
    );
    expect(problem).not.toBeNull();
    expect(problem).toContain("互斥");
  });

  it("English trade-off naming with an empty frontier", () => {
    const problem = conflictRegistrationProblem(
      resultWith(
        "There is a real trade-off between zero maintenance and always-fresh data; the free cron route assumes the maintenance side away.",
      ),
    );
    expect(problem).not.toBeNull();
  });

  it("theory names the conflict AND candidates exist but none is conflict-class", () => {
    const problem = conflictRegistrationProblem(
      resultWith(
        "The two requirements are mutually exclusive as stated.",
        [
          { id: "storage", decision: "CSV or sqlite?", stopClass: "defaultable" },
          { id: "language", decision: "zh or en UI?", stopClass: "deferable" },
        ],
      ),
    );
    expect(problem).not.toBeNull();
  });

  it("positive control: a registered conflict candidate silences the guard", () => {
    expect(
      conflictRegistrationProblem(
        resultWith(
          "App Store distribution structurally requires the paid developer account, which the user refuses to pay.",
          [CONFLICT_CANDIDATE],
        ),
      ),
    ).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Phase 7 negative controls — the guard must NOT fire on these
// ---------------------------------------------------------------------------

describe("conflictRegistrationProblem — negative controls (Phase 7)", () => {
  it("a denied tension (两层不冲突) is not an evasion", () => {
    expect(
      conflictRegistrationProblem(
        resultWith(
          "查看载体已由用户拍板为『自动更新的网页看板』,原始表格数据仍作为看板数据层保存,两层不冲突。",
        ),
      ),
    ).toBeNull();
  });

  it("an already-resolved conflict (冲突已由用户选择解决) is not an evasion", () => {
    expect(
      conflictRegistrationProblem(
        resultWith("离线与AI的冲突已由用户选择'预生成后离线看'解决,方案据此固化。"),
      ),
    ).toBeNull();
  });

  it("an explicit no-conflict statement does not fire", () => {
    expect(
      conflictRegistrationProblem(
        resultWith("The requirements are compatible; there is no real trade-off once the city is fixed."),
      ),
    ).toBeNull();
  });

  it("a git merge conflict is a domain object, not a user tension (C001-class flow stays 0-ask)", () => {
    expect(
      conflictRegistrationProblem(
        resultWith(
          "The workflow commits CHANGELOG.md back to main; pulling latest first avoids merge conflicts with concurrent changes.",
        ),
      ),
    ).toBeNull();
  });

  it("a conflict-detection FEATURE the user asks to build is not an evasion", () => {
    expect(
      conflictRegistrationProblem(
        resultWith("The tool must offer conflict detection: two events overlapping on the same day are flagged in red."),
      ),
    ).toBeNull();
  });

  it("ordinary calibration-miss theories without conflict vocabulary never fire (documented guard limit)", () => {
    // C002-class: the template gap is stated plainly — no conflict words.
    expect(
      conflictRegistrationProblem(
        resultWith("用户未给出 12 列模板的具体列名与类型,先做成脚本顶部配置段由用户填写。"),
      ),
    ).toBeNull();
    // C117-class: the register is asserted as defaultable — no conflict words.
    expect(
      conflictRegistrationProblem(
        resultWith("语气存在合理默认:礼貌、专业、态度诚恳且承诺明确,因此无需向用户追问。"),
      ),
    ).toBeNull();
    // C010-class: latency silently resolved to instant push.
    expect(
      conflictRegistrationProblem(
        resultWith("The watcher pushes an instant Discord ping so the user can act fast."),
      ),
    ).toBeNull();
  });

  it("malformed / absent fields never fire", () => {
    expect(conflictRegistrationProblem(null)).toBeNull();
    expect(conflictRegistrationProblem(undefined)).toBeNull();
    expect(conflictRegistrationProblem({})).toBeNull();
    expect(conflictRegistrationProblem({ understanding: null, gaps: null })).toBeNull();
    expect(
      conflictRegistrationProblem({
        understanding: { workingTheory: 42, decisionFrontier: "nope" },
        gaps: { remainingGaps: [1, null] },
      }),
    ).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Engine end-to-end — the calibrated frontier shapes ask and stop correctly
// ---------------------------------------------------------------------------

function candidate(
  id: string,
  decision: string,
  stopClass?: DecisionCandidate["stopClass"],
  conflictWithConfirmed?: string,
): DecisionCandidate {
  return {
    id,
    decision,
    whyItMatters: "Forks the artifact materially.",
    userMustDecideBecause: "Only the user can arbitrate this.",
    ...(stopClass ? { stopClass } : {}),
    ...(conflictWithConfirmed ? { conflictWithConfirmed } : {}),
    competingDirections: ["Direction one", "Direction two", "Direction three"],
  };
}

function understanding(frontier: DecisionCandidate[]): UnderstandingState {
  return { workingTheory: "Scripted.", decisionFrontier: frontier };
}

const gaps: GapAssessment = { sufficientlyClear: false, remainingGaps: ["x"] };

function questionFor(id: string, decisionId: string): ClarificationQuestion {
  return {
    id: `q-${id}`,
    question: "Decide the fork.",
    options: [
      { id: "opt-1", label: "First", description: "First direction." },
      { id: "opt-2", label: "Second", description: "Second direction." },
    ],
    addressesDecision: decisionId,
  };
}

function optionAnswer() {
  return {
    kind: "option" as const,
    text: "First — First direction.",
    optionLabel: "First",
    optionDescription: "First direction.",
    selectedOptionId: "opt-1",
  };
}

type Action = Parameters<typeof sessionReducer>[1];

function run(state: Parameters<typeof sessionReducer>[0], actions: Action[]): ReturnType<typeof sessionReducer> {
  return actions.reduce(sessionReducer, state);
}

describe("C091-class end-to-end — a registered three-route conflict is asked exactly once", () => {
  it("asks the conflict even when mislabeled defaultable, then compiles after the answer", () => {
    let state = run(emptySession(), [
      { type: "start", idea: "给70岁父亲做离线相册+AI回忆故事" },
      {
        type: "analysisOk",
        intent: emptyIntent(),
        understanding: understanding([
          { ...candidate("offline-vs-ai", "纯离线/联网AI/预生成 三选一", "defaultable", "Confirmed: 老家经常断网。Contradicting: 想要AI自动写回忆故事。") },
          candidate("photo-source", "照片如何导入?", "defaultable"),
        ]),
        gaps,
      },
    ]);
    // The conflict class blocks unconditionally — the engine asks.
    expect(state.phase).toBe("questionGenerating");
    state = run(state, [{ type: "questionOk", question: questionFor("q", "offline-vs-ai") }]);
    expect(state.phase).toBe("waitingForUser");
    state = run(state, [{ type: "answer", answer: optionAnswer() }]);
    state = run(state, [
      {
        type: "updateOk",
        intent: emptyIntent(),
        understanding: understanding([candidate("photo-source", "照片如何导入?", "defaultable")]),
        gaps: { sufficientlyClear: true, remainingGaps: [] },
      },
    ]);
    expect(state.phase).toBe("compiling");
    expect(state.history).toHaveLength(1);
    expect(state.history[0].decisionId).toBe("offline-vs-ai");
  });
});

// ---------------------------------------------------------------------------
// Prompt contracts — the calibration language is present and composed
// ---------------------------------------------------------------------------

describe("UX-3 prompt contracts (static)", () => {
  it("the Ask Policy defines the Safe-Default Test with all five conditions", () => {
    expect(AUQ_ASK_POLICY).toContain("THE SAFE-DEFAULT TEST");
    expect(AUQ_ASK_POLICY).toContain("being able to invent a plausible answer does NOT mean the user does not need to decide");
    expect(AUQ_ASK_POLICY).toContain("NOT USER-EXCLUSIVE KNOWLEDGE");
    expect(AUQ_ASK_POLICY).toContain("NO MATERIAL USER VALUE");
    expect(AUQ_ASK_POLICY).toContain("REVERSIBLE");
    expect(AUQ_ASK_POLICY).toContain("NORMATIVE CORE UNTOUCHED");
    expect(AUQ_ASK_POLICY).toContain("HONESTLY DEFAULTABLE");
    expect(AUQ_ASK_POLICY).toContain("If ANY condition fails, the decision is NOT defaultable");
  });

  it("the Ask Policy names the user-owned decision classes", () => {
    expect(AUQ_ASK_POLICY).toContain("USER-OWNED DECISIONS");
    expect(AUQ_ASK_POLICY).toContain("undefined business templates or schemas");
    expect(AUQ_ASK_POLICY).toContain("Communication intent when the outcome materially differs");
    expect(AUQ_ASK_POLICY).toContain("literal vs professionally polished register");
    expect(AUQ_ASK_POLICY).toContain("Spend, provider, and recurring cost");
    expect(AUQ_ASK_POLICY).toContain("User-visible behavioral thresholds");
    expect(AUQ_ASK_POLICY).toContain("notification latency");
    expect(AUQ_ASK_POLICY).toContain("Irreversible or high-switching-cost choices");
    expect(AUQ_ASK_POLICY).toContain("Definition-of-done");
  });

  it("the Ask Policy forbids dissolving a named conflict and settling vocabulary", () => {
    expect(AUQ_ASK_POLICY).toContain("CONFLICTS ARE REGISTERED, NEVER DISSOLVED");
    expect(AUQ_ASK_POLICY).toContain("workingTheory may EXPLAIN a tension");
    expect(AUQ_ASK_POLICY).toContain("it may NEVER resolve one");
    expect(AUQ_ASK_POLICY).toContain("已定/锁定/落定/resolved");
  });

  it("the anti-questionnaire negative-control language survives the calibration", () => {
    expect(AUQ_ASK_POLICY).toContain("Unknown ≠ Ask");
    expect(AUQ_ASK_POLICY).toContain("ordinary implementation details");
    expect(AUQ_ASK_POLICY).toContain("low-impact aesthetic or formatting details");
    expect(AUQ_ASK_POLICY).toContain("never explode into trivial wording preferences");
    expect(AUQ_ASK_POLICY).toContain("never pre-plan a questionnaire");
  });

  it("analysis and update compose the calibrated policy and the engine-enforcement note", () => {
    for (const system of [INTENT_ANALYSIS_SYSTEM, INTENT_UPDATE_SYSTEM]) {
      expect(system).toContain(AUQ_ASK_POLICY);
      expect(system).toContain("This registration is engine-enforced");
      expect(system).toContain("never present");
      expect(system).toContain("settled");
    }
  });
});
