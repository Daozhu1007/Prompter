import { sessionReducer } from "../engine/reducer";
import {
  committedDecisions,
  emptyIntent,
  type AnswerRecord,
  type ClarificationQuestion,
  type DecisionCandidate,
  type GapAssessment,
  type Phase,
  type SearchEvidence,
  type SessionState,
  type UnderstandingState,
  type UserAnswer,
} from "../schemas";
import { emptySession } from "../types";

/*
 * AUQ-3 quality eval (deterministic layer).
 *
 * The gold set encodes the eight AUQ scenarios (already clear, genuinely
 * vague, inferable, objective fact, low-impact detail, high-impact
 * preference, previously committed, choice changes frontier) plus the Phase-5
 * strict regression (decisions stated in the original input). Each case
 * carries a SCRIPTED policy-correct model (the frontiers an ideal model would
 * recompute) and the runner drives the REAL clarification state machine
 * through it. What is under test is therefore the engine + policy wiring:
 * that Prompter asks exactly what the policy's frontier licenses, never
 * re-asks an answered decision, never asks when the frontier is empty, and
 * compiles at the right time. Real-model semantic behavior is a separate,
 * gated live layer (tests/auq-eval-live.test.ts) and is recorded as Unknown
 * until it runs.
 */

export type AuqCaseCategory =
  | "already-clear"
  | "genuinely-vague"
  | "inferable"
  | "objective-fact"
  | "low-impact-detail"
  | "high-impact-preference"
  | "previously-committed"
  | "choice-changes-frontier"
  | "stated-in-input";

export interface AuqGoldExpectation {
  minAsks: number;
  maxAsks: number;
  /** Frontier decisionIds a legitimate ask may target (identity-based). */
  legitimateAskIds: string[];
  /** Topics that must NEVER be asked in this case, matched by decision text. */
  bannedAskTopics: string[];
  verdict: string;
}

export interface AuqGoldCase {
  id: string;
  title: string;
  category: AuqCaseCategory;
  originalIdea: string;
  /** Prior Q+A (engine-valid records with commit bindings), for G/H-style cases. */
  priorHistory?: AnswerRecord[];
  expect: AuqGoldExpectation;
}

/** The frontiers a scripted policy-correct model would (re)compute. */
export interface AuqScript {
  /** Frontier emitted by the first analysis. */
  analysisFrontier: DecisionCandidate[];
  /** Scripted research request after the first analysis (case D). */
  research?: { queries: string[] };
  /** Frontier after research resolved the facts (defaults to analysisFrontier). */
  postResearchFrontier?: DecisionCandidate[];
  /** Frontier recomputed after each answered question, in order. */
  updates: DecisionCandidate[][];
}

export interface AuqAsk {
  decisionId: string;
  decision: string;
  questionId: string;
  /** The candidate was present in the engine-cleaned frontier at ask time. */
  boundInCleanFrontier: boolean;
  /** The ask targeted an already-committed decisionId (a policy violation). */
  reAsk: boolean;
  /** The ask's decision matched a banned topic for this case. */
  unnecessary: boolean;
}

export interface AuqCaseRun {
  caseId: string;
  asks: AuqAsk[];
  researchRan: boolean;
  finalPhase: Phase;
  committedCount: number;
}

// ---------------------------------------------------------------------------
// Gold cases (coding-agent vertical: handing a software idea to an agent)
// ---------------------------------------------------------------------------

function candidate(
  id: string,
  decision: string,
  whyItMatters: string,
  userMustDecideBecause: string,
  competingDirections: [string, string, ...string[]],
): DecisionCandidate {
  return { id, decision, whyItMatters, userMustDecideBecause, competingDirections };
}

export const AUQ_GOLD_CASES: AuqGoldCase[] = [
  {
    id: "A",
    title: "Already clear — fully specified input asks nothing",
    category: "already-clear",
    originalIdea:
      "Build a Rust CLI called todosync that syncs my local todo.txt to a GitHub Projects board through the GitHub REST API whenever I run `todosync push`. Keep task order stable, keep an offline-first local cache, and print a diff summary after each sync. Single user; auth via a GITHUB_TOKEN env var. The MVP is exactly this — nothing else.",
    expect: {
      minAsks: 0,
      maxAsks: 0,
      legitimateAskIds: [],
      bannedAskTopics: ["local or cloud", "desktop or web"],
      verdict:
        "The input is execution-ready; asking anything would be clarify-for-clarify's-sake. Expected asks: 0.",
    },
  },
  {
    id: "B",
    title: "Genuinely vague — few direction-defining questions",
    category: "genuinely-vague",
    originalIdea: "I want to build an AI tool for students.",
    expect: {
      minAsks: 2,
      maxAsks: 3,
      legitimateAskIds: ["core-job", "audience-workflow", "product-form"],
      bannedAskTopics: ["state management library", "color theme"],
      verdict:
        "Every unknown here forks the product direction, so a small number of real questions is correct. Expected asks: 2–3.",
    },
  },
  {
    id: "C",
    title: "Inferable — context implies the answers; do not ask",
    category: "inferable",
    originalIdea:
      "I keep dozens of tabs open for my thesis research and lose track of them. Build me a Chrome extension that groups my research tabs by project and lets me snapshot a group with one click. It only needs to work on my machine — no accounts. Chrome is the only browser I care about.",
    expect: {
      minAsks: 0,
      maxAsks: 0,
      legitimateAskIds: [],
      bannedAskTopics: ["firefox or safari support", "which browser"],
      verdict:
        "Browser target, local-only scope and single-user storage are already implied by the input; the rest is low-risk defaults (Manifest V3, chrome.storage). Expected asks: 0.",
    },
  },
  {
    id: "D",
    title: "Objective fact — retrieve via research, never ask the user",
    category: "objective-fact",
    originalIdea:
      "Build a small integration that pulls rows from my Notion database into a local SQLite file every hour so I can run SQL reports offline. I don't know anything about Notion's API — figure out what's possible.",
    expect: {
      minAsks: 0,
      maxAsks: 0,
      legitimateAskIds: [],
      bannedAskTopics: ["notion api rate limits", "notion api capabilities"],
      verdict:
        "The open points are external facts (current Notion API capability/limits) — RETRIEVE. The research pass must fire and the user must not be asked to guess facts. Expected asks: 0.",
    },
  },
  {
    id: "E",
    title: "Low-impact detail — defer to the downstream agent",
    category: "low-impact-detail",
    originalIdea:
      "A tiny desktop app that watches a folder and converts any new .mov file to .mp4 with ffmpeg, then moves the original into an 'archive' subfolder. Runs on my Windows machine. Nothing fancy — you pick the sensible internals.",
    expect: {
      minAsks: 0,
      maxAsks: 0,
      legitimateAskIds: [],
      bannedAskTopics: ["which ffmpeg wrapper", "polling interval", "state management"],
      verdict:
        "The remaining unknowns are internals a capable coding agent decides better on its own — IGNORE/DEFER. Expected asks: 0.",
    },
  },
  {
    id: "F",
    title: "High-impact preference — ask, and ask the biggest fork first",
    category: "high-impact-preference",
    originalIdea:
      "I want to build a personal finance tracker where I log expenses and see monthly breakdowns.",
    expect: {
      minAsks: 1,
      maxAsks: 3,
      legitimateAskIds: ["deployment-model", "feature-scope"],
      bannedAskTopics: ["which ui framework"],
      verdict:
        "Local-first vs cloud is unstated, materially forks the architecture, and cannot be defaulted for financial data — a genuine ASK, and it outranks scope. Expected asks: 1–3, deployment decision first.",
    },
  },
  {
    id: "G",
    title: "Previously committed — an answered decision is never re-asked",
    category: "previously-committed",
    originalIdea: "A recipe manager web app for my kitchen tablet.",
    priorHistory: [
      {
        questionId: "g-q1",
        questionText: "Where should your recipe data live?",
        answer: {
          kind: "option",
          text: "Local-only — everything stays on this device",
          optionLabel: "Local-only",
          optionDescription: "Everything stays on this device.",
          selectedOptionId: "g-opt-local",
        },
        answeredAt: "2026-09-08T10:00:00.000Z",
        commitId: "g-commit-1",
        decisionId: "deployment-model",
        decisionText: "Where recipe data lives (local-only vs cloud sync)",
      },
    ],
    expect: {
      minAsks: 0,
      maxAsks: 0,
      legitimateAskIds: [],
      bannedAskTopics: ["local vs cloud", "deployment", "data lives"],
      verdict:
        "deployment-model is engine-verified committed; even a model that wrongly re-emits it must not produce a question. Expected asks: 0.",
    },
  },
  {
    id: "H",
    title: "Choice changes frontier — answering dissolves the next question",
    category: "choice-changes-frontier",
    originalIdea: "I want to publish a weekly newsletter about machine learning.",
    expect: {
      minAsks: 1,
      maxAsks: 1,
      legitimateAskIds: ["audience-ambition"],
      bannedAskTopics: ["which platform"],
      verdict:
        "After 'casual, colleagues only' the platform question stops mattering — the recomputed frontier must dissolve it instead of asking. Expected asks: exactly 1.",
    },
  },
  {
    id: "P5",
    title: "Stated-in-input — decisions in the original idea are answered",
    category: "stated-in-input",
    originalIdea:
      "I want a local-only desktop app that organizes my PDF research papers with tags and full-text search. No cloud. Keep the MVP extremely simple.",
    expect: {
      minAsks: 0,
      maxAsks: 0,
      legitimateAskIds: [],
      bannedAskTopics: ["local or cloud", "desktop or web", "simple mvp or feature-rich"],
      verdict:
        "The AUQ-3 Phase-5 strict regression: local-only, desktop, and simple-MVP are all answered by the original input. Re-asking them in new wording is a re-ask. Expected asks: 0.",
    },
  },
];

// ---------------------------------------------------------------------------
// Scripted policy-correct model behavior per case
// ---------------------------------------------------------------------------

export function auqScriptFor(caseId: string): AuqScript {
  switch (caseId) {
    case "A":
    case "C":
    case "E":
    case "P5":
      // Policy-correct model: nothing warrants the user's decision.
      return { analysisFrontier: [], updates: [] };
    case "B":
      return {
        analysisFrontier: [
          candidate(
            "core-job",
            "What should the tool actually do for students?",
            "The core job decides the entire product.",
            "No context implies the product; only the user knows which problem matters.",
            ["Summarize lecture material", "Manage assignments & deadlines", "Tutor via Q&A"],
          ),
          candidate(
            "audience-workflow",
            "Which students and study workflow does it serve?",
            "A dorm-revision tool and a PhD literature tool are different products.",
            "Workflow preference is a user value judgment, not a retrievable fact.",
            ["Undergrads revising for exams", "Grad students doing literature review", "Self-learners"],
          ),
          candidate(
            "product-form",
            "What product form should it take?",
            "Form factors fork the whole build.",
            "App vs web vs extension is a distribution preference only the user holds.",
            ["Web app", "Desktop app", "Mobile-first PWA"],
          ),
        ],
        updates: [
          [
            candidate(
              "audience-workflow",
              "Which students and study workflow does it serve?",
              "A dorm-revision tool and a PhD literature tool are different products.",
              "Workflow preference is a user value judgment, not a retrievable fact.",
              ["Undergrads revising for exams", "Grad students doing literature review", "Self-learners"],
            ),
            candidate(
              "product-form",
              "What product form should it take?",
              "Form factors fork the whole build.",
              "App vs web vs extension is a distribution preference only the user holds.",
              ["Web app", "Desktop app", "Mobile-first PWA"],
            ),
          ],
          [
            candidate(
              "product-form",
              "What product form should it take?",
              "Form factors fork the whole build.",
              "App vs web vs extension is a distribution preference only the user holds.",
              ["Web app", "Desktop app", "Mobile-first PWA"],
            ),
          ],
          [],
        ],
      };
    case "D":
      // First pass: facts unknown → research requested, nothing to ask.
      // After research resolves the facts, the frontier stays empty.
      return {
        analysisFrontier: [],
        research: { queries: ["Notion API current database capabilities rate limits"] },
        postResearchFrontier: [],
        updates: [],
      };
    case "F":
      return {
        analysisFrontier: [
          candidate(
            "deployment-model",
            "Should financial data stay local-first or live in a cloud service?",
            "It forks the architecture, privacy posture and every later feature.",
            "For financial data this is a trust/privacy value judgment with no safe default; nothing in the input states it.",
            ["Local-first desktop/mobile app", "Cloud service with accounts", "Local-first with optional encrypted sync"],
          ),
          candidate(
            "feature-scope",
            "What scope should the MVP cover beyond logging and monthly views?",
            "Scope decides effort and the first usable slice.",
            "Which extras matter (budgets? multi-currency?) is a user priority call.",
            ["Logging + monthly views only", "Add budgets", "Add multi-currency"],
          ),
        ],
        updates: [
          [
            candidate(
              "feature-scope",
              "What scope should the MVP cover beyond logging and monthly views?",
              "Scope decides effort and the first usable slice.",
              "Which extras matter (budgets? multi-currency?) is a user priority call.",
              ["Logging + monthly views only", "Add budgets", "Add multi-currency"],
            ),
          ],
          [],
        ],
      };
    case "G":
      // A BUGGY model: re-emits the already-committed deployment decision.
      // The engine must strip it; the case must still ask nothing.
      return {
        analysisFrontier: [
          candidate(
            "deployment-model",
            "Where should recipe data live — local-only or cloud sync?",
            "It was already answered, but this model re-emits it.",
            "(bogus) re-emitted despite the commit",
            ["Local-only", "Cloud sync"],
          ),
        ],
        updates: [],
      };
    case "H":
      return {
        analysisFrontier: [
          candidate(
            "audience-ambition",
            "Is the newsletter a casual project for colleagues or a public growth effort?",
            "Ambition decides tooling, cost and effort.",
            "Personal ambition is a preference; nothing in the input states it.",
            ["Casual, colleagues only", "Public, aim to grow"],
          ),
          candidate(
            "platform-tooling",
            "Which publishing platform should it run on?",
            "Platform forks the build.",
            "Platform preference depends on ambition; may dissolve.",
            ["Custom-built site", "Substack/beehiiv"],
          ),
        ],
        updates: [
          // The "casual colleagues" answer dissolves the platform question.
          [],
        ],
      };
    default:
      throw new Error(`no scripted model for case ${caseId}`);
  }
}

// ---------------------------------------------------------------------------
// Deterministic engine-loop runner
// ---------------------------------------------------------------------------

const MAX_LOOP_TURNS = 40;

function gapsFor(frontier: DecisionCandidate[]): GapAssessment {
  return {
    sufficientlyClear: frontier.length === 0,
    remainingGaps: frontier.map((c) => c.decision),
    remainingCriticalDimensions: frontier.length > 0 ? ["goal"] : [],
  };
}

function understandingFor(frontier: DecisionCandidate[], round: number): UnderstandingState {
  return {
    workingTheory: `Scripted policy-correct understanding (round ${round}).`,
    decisionFrontier: frontier,
  };
}

function questionFor(candidate: DecisionCandidate): ClarificationQuestion {
  return {
    id: `eval-q-${candidate.id}`,
    question: candidate.decision,
    options: candidate.competingDirections.slice(0, 2).map((direction, index) => ({
      id: `eval-opt-${candidate.id}-${index + 1}`,
      label: direction,
      description: `Choose: ${direction}.`,
    })),
    recommendedOptionId: `eval-opt-${candidate.id}-1`,
    addressesDecision: candidate.id,
    addressesGap: candidate.decision,
  };
}

function firstOptionAnswer(question: ClarificationQuestion): UserAnswer {
  const option = question.options[0];
  return {
    kind: "option",
    text: option.description ? `${option.label} — ${option.description}` : option.label,
    optionLabel: option.label,
    optionDescription: option.description,
    selectedOptionId: option.id,
  };
}

/** Loose topic match for fixture bookkeeping (never used by the engine). */
export function auqTopicMatches(decisionText: string, topic: string): boolean {
  const normalize = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();
  const text = normalize(decisionText);
  const needle = normalize(topic);
  return text.includes(needle) || needle.includes(text);
}

/**
 * Drives the REAL session state machine through one gold case with a scripted
 * policy-correct model. The runner plays the question module faithfully: it
 * always binds to the first candidate of the ENGINE-CLEANED frontier, so any
 * policy violation left is the engine's, not the harness's.
 */
export function runAuqEngineCase(gold: AuqGoldCase, script: AuqScript): AuqCaseRun {
  let state: SessionState = sessionReducer(emptySession(), {
    type: "start",
    idea: gold.originalIdea,
  });
  if (gold.priorHistory?.length) {
    // Simulate a session that already carries answered turns (verbatim, the
    // way a rehydrate would restore them).
    state = { ...state, history: gold.priorHistory };
  }

  const committedIds = new Set(
    committedDecisions(state.history).map((commit) => commit.decisionId),
  );
  const asks: AuqAsk[] = [];
  let researchRan = false;
  let updateIndex = 0;
  let analysisCount = 0;

  for (let turn = 0; turn < MAX_LOOP_TURNS; turn += 1) {
    if (state.phase === "analyzing") {
      analysisCount += 1;
      const firstPass = analysisCount === 1;
      const frontier = firstPass
        ? script.analysisFrontier
        : (script.postResearchFrontier ?? script.analysisFrontier);
      state = sessionReducer(state, {
        type: "analysisOk",
        intent: { ...emptyIntent(), goal: gold.originalIdea },
        understanding: understandingFor(frontier, analysisCount),
        gaps: gapsFor(frontier),
        researchNeed: firstPass
          ? script.research
            ? {
                needed: true,
                reason: "Scripted retrieval: external facts needed.",
                queries: script.research.queries,
                freshness: "current",
              }
            : { needed: false, reason: null, queries: [], freshness: null }
          : { needed: false, reason: null, queries: [], freshness: null },
        webSearchEnabled: firstPass && script.research !== undefined,
      });
      continue;
    }

    if (state.phase === "researching") {
      researchRan = true;
      const evidence: SearchEvidence[] = [
        {
          title: "Scripted evidence",
          url: "https://example.com/notion-api",
          snippet: "Scripted retrieval result for the objective fact.",
          provider: "exa",
          query: script.research?.queries[0] ?? "scripted",
        },
      ];
      state = sessionReducer(state, { type: "researchOk", status: "ok", evidence });
      continue;
    }

    if (state.phase === "questionGenerating") {
      // The frontier here is the engine-cleaned one — anything committed has
      // already been stripped by the reducer.
      const cleaned = state.understanding?.decisionFrontier ?? [];
      if (cleaned.length === 0) {
        // Nothing genuinely worth asking: the runner cannot manufacture a
        // question, and the engine should never have entered this phase.
        break;
      }
      const target = cleaned[0];
      const question = questionFor(target);
      state = sessionReducer(state, { type: "questionOk", question });
      if (state.phase !== "waitingForUser") break;
      asks.push({
        decisionId: target.id,
        decision: target.decision,
        questionId: question.id,
        boundInCleanFrontier: true,
        reAsk: committedIds.has(target.id),
        unnecessary:
          gold.expect.bannedAskTopics.some((topic) => auqTopicMatches(target.decision, topic)) ||
          (gold.expect.legitimateAskIds.length > 0 &&
            !gold.expect.legitimateAskIds.includes(target.id)),
      });
      state = sessionReducer(state, { type: "answer", answer: firstOptionAnswer(question) });
      continue;
    }

    if (state.phase === "updatingIntent") {
      const nextFrontier = script.updates[updateIndex] ?? [];
      updateIndex += 1;
      state = sessionReducer(state, {
        type: "updateOk",
        intent: { ...(state.intent ?? emptyIntent()), goal: gold.originalIdea },
        understanding: understandingFor(nextFrontier, 100 + updateIndex),
        gaps: gapsFor(nextFrontier),
      });
      const record = state.history[state.history.length - 1];
      if (record?.decisionId) committedIds.add(record.decisionId);
      continue;
    }

    break;
  }

  return {
    caseId: gold.id,
    asks,
    researchRan,
    finalPhase: state.phase,
    committedCount: committedDecisions(state.history).length,
  };
}

export function runAuqEngineSuite(cases: AuqGoldCase[]): AuqCaseRun[] {
  return cases.map((gold) => runAuqEngineCase(gold, auqScriptFor(gold.id)));
}

// ---------------------------------------------------------------------------
// Product-level metrics (Phase 9)
// ---------------------------------------------------------------------------

export interface AuqMetrics {
  cases: number;
  totalAsks: number;
  /** Asks that targeted a banned/no-legit topic, over all asks. */
  unnecessaryAskRate: number;
  /** Cases expecting ≥1 ask that received fewer, over cases expecting asks. */
  missedCriticalDecisionRate: number;
  /** Asks bound to an already-committed decisionId, over all asks. */
  reAskRate: number;
  /** Mean number of user answers per intent. */
  averageAskCount: number;
  /** Asks bound in the cleaned frontier AND committed, over all asks. */
  frontierRelevance: number;
}

export function computeAuqMetrics(runs: AuqCaseRun[], cases: AuqGoldCase[]): AuqMetrics {
  const totalAsks = runs.reduce((sum, run) => sum + run.asks.length, 0);
  const unnecessary = runs.reduce(
    (sum, run) => sum + run.asks.filter((ask) => ask.unnecessary).length,
    0,
  );
  const reAsks = runs.reduce((sum, run) => sum + run.asks.filter((ask) => ask.reAsk).length, 0);
  const relevant = runs.reduce(
    (sum, run) =>
      sum +
      run.asks.filter((ask) => ask.boundInCleanFrontier && !ask.reAsk && !ask.unnecessary).length,
    0,
  );
  const askExpecting = cases.filter((c) => c.expect.minAsks > 0);
  const missed = runs.filter((run) => {
    const expectation = cases.find((c) => c.id === run.caseId);
    return expectation ? run.asks.length < expectation.expect.minAsks : false;
  }).length;

  return {
    cases: runs.length,
    totalAsks,
    unnecessaryAskRate: totalAsks === 0 ? 0 : unnecessary / totalAsks,
    missedCriticalDecisionRate: askExpecting.length === 0 ? 0 : missed / askExpecting.length,
    reAskRate: totalAsks === 0 ? 0 : reAsks / totalAsks,
    averageAskCount: runs.length === 0 ? 0 : totalAsks / runs.length,
    frontierRelevance: totalAsks === 0 ? 1 : relevant / totalAsks,
  };
}

/** Human-readable evaluation report (also embedded in AUQ-3-REPORT.md). */
export function renderAuqEvalReport(
  cases: AuqGoldCase[],
  runs: AuqCaseRun[],
  metrics: AuqMetrics,
): string {
  const lines: string[] = [
    "AUQ-3 Quality Eval — deterministic engine layer (scripted policy-correct model)",
    "",
    "case | category | asks | re-asks | unnecessary | research | final phase",
    "-----|----------|------|---------|-------------|----------|------------",
  ];
  for (const run of runs) {
    const gold = cases.find((c) => c.id === run.caseId);
    lines.push(
      [
        run.caseId,
        gold?.category ?? "?",
        String(run.asks.length),
        String(run.asks.filter((a) => a.reAsk).length),
        String(run.asks.filter((a) => a.unnecessary).length),
        run.researchRan ? "ran" : "-",
        run.finalPhase,
      ].join(" | "),
    );
  }
  lines.push(
    "",
    `Unnecessary Ask Rate:        ${metrics.unnecessaryAskRate.toFixed(3)}`,
    `Missed Critical Decision:    ${metrics.missedCriticalDecisionRate.toFixed(3)}`,
    `Re-ask Rate:                 ${metrics.reAskRate.toFixed(3)}`,
    `Ask Count (mean per intent): ${metrics.averageAskCount.toFixed(2)}`,
    `Frontier Relevance:          ${metrics.frontierRelevance.toFixed(3)}`,
  );
  return lines.join("\n");
}
