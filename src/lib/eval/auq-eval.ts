import { blockingFrontierCandidates, isBlockingCandidate, sessionReducer } from "../engine/reducer";
import { DEFAULT_QUESTION_CAP } from "../constants";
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
 * strict regression (decisions stated in the original input). AUQ-3.4 adds
 * the Soft Stop regression set (A1/A2/B1–B4): safe defaults must not block
 * Compile, conflicts must always be asked, and which decisions are asked is
 * decided per-candidate by stopClass — never by an ask count. Each case
 * carries a SCRIPTED policy-correct model (the frontiers an ideal model would
 * recompute) and the runner drives the REAL clarification state machine
 * through it. What is under test is therefore the engine + policy wiring:
 * that Prompter asks exactly the blocking frontier, never re-asks an answered
 * decision, never asks when only defaultable/deferable candidates remain,
 * never compiles under an open must-ask candidate, and gives unasked
 * candidates an honest compile fate. Real-model semantic behavior is a
 * separate, gated live layer (tests/auq-eval-live.test.ts,
 * tests/auq-softstop-eval-live.test.ts).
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
  | "stated-in-input"
  | "soft-stop-safe-default"
  | "soft-stop-conflict"
  | "soft-stop-must-ask";

export interface AuqGoldExpectation {
  minAsks: number;
  maxAsks: number;
  /** Frontier decisionIds a legitimate ask may target (identity-based). */
  legitimateAskIds: string[];
  /** Topics that must NEVER be asked in this case, matched by decision text. */
  bannedAskTopics: string[];
  /**
   * AUQ-3.4: defaultable/deferable candidate ids that must still be present,
   * unasked, when the loop compiles (the soft-stop fate inputs).
   */
  nonBlockingAtCompile: string[];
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
  /** AUQ-3.4: the ask targeted a defaultable/deferable candidate (violation). */
  defaultableTarget: boolean;
}

export interface AuqCaseRun {
  caseId: string;
  asks: AuqAsk[];
  researchRan: boolean;
  finalPhase: Phase;
  committedCount: number;
  /**
   * AUQ-3.4: the engine compiled while a must-ask/conflict candidate was
   * still open, without a stall breaker or cap forcing it (must never happen).
   */
  blockingMiss: boolean;
  /**
   * AUQ-3.4: the engine requested a question while the frontier held no
   * blocking candidate (must never happen).
   */
  askedDefaultable: boolean;
  /** Defaultable/deferable candidate ids still open when the loop compiled. */
  nonBlockingAtCompile: string[];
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
  stopClass?: DecisionCandidate["stopClass"],
  conflictWithConfirmed?: string,
): DecisionCandidate {
  return {
    id,
    decision,
    whyItMatters,
    userMustDecideBecause,
    ...(stopClass ? { stopClass } : {}),
    ...(conflictWithConfirmed ? { conflictWithConfirmed } : {}),
    competingDirections,
  };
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
      nonBlockingAtCompile: [],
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
      nonBlockingAtCompile: [],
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
      nonBlockingAtCompile: [],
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
      nonBlockingAtCompile: [],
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
      nonBlockingAtCompile: [],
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
      nonBlockingAtCompile: [],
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
      nonBlockingAtCompile: [],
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
      nonBlockingAtCompile: [],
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
      nonBlockingAtCompile: [],
      verdict:
        "The AUQ-3 Phase-5 strict regression: local-only, desktop, and simple-MVP are all answered by the original input. Re-asking them in new wording is a re-ask. Expected asks: 0.",
    },
  },
  {
    id: "A1",
    title: "Soft stop — safe default (deletion semantics) must not block Compile",
    category: "soft-stop-safe-default",
    originalIdea:
      "Build a small CLI called dlclean that deletes files in my Downloads folder older than 30 days when I run it. Windows, single user, nothing else. It should tell me what it removed.",
    expect: {
      minAsks: 0,
      maxAsks: 0,
      legitimateAskIds: [],
      bannedAskTopics: ["permanent delete vs trash", "archive instead of delete"],
      nonBlockingAtCompile: ["delete-vs-archive"],
      verdict:
        "Delete-vs-archive has an obvious low-risk default and can be labeled/reversed later: DEFAULTABLE. The loop must compile with zero asks while the candidate rides to the artifact as a labeled default or explicit open item — never silently as a user decision.",
    },
  },
  {
    id: "A2",
    title: "Soft stop — conflict with confirmed intent is always asked (AUQ-3.3 A#3 regression)",
    category: "soft-stop-conflict",
    originalIdea:
      "Build a Rust CLI called todosync that syncs my local todo.txt to a GitHub Projects board through the GitHub REST API whenever I run `todosync push`. Single user; auth via a GITHUB_TOKEN env var.",
    expect: {
      minAsks: 1,
      maxAsks: 1,
      legitimateAskIds: ["rest-vs-board-reality"],
      bannedAskTopics: [],
      nonBlockingAtCompile: [],
      verdict:
        "The user's confirmed REST constraint contradicts the known GraphQL-only reality of Projects v2 boards. A conflict candidate is conflictWithConfirmed/must-ask: exactly one ask, and soft stop is never allowed while it is unresolved.",
    },
  },
  {
    id: "B1",
    title: "Soft stop — core purpose is asked even though a defaultable candidate sits beside it",
    category: "soft-stop-must-ask",
    originalIdea: "I want to build an app that helps people learn guitar.",
    expect: {
      minAsks: 1,
      maxAsks: 1,
      legitimateAskIds: ["core-approach"],
      bannedAskTopics: ["generalist vs single-subject", "subject breadth"],
      nonBlockingAtCompile: ["subject-breadth"],
      verdict:
        "The core approach forks the entire product (MUST ASK); subject breadth has a safe generalist default (DEFAULTABLE). The loop asks exactly the core fork and compiles with the breadth candidate still open — proving asks follow stopClass, not position or count.",
    },
  },
  {
    id: "B2",
    title: "Soft stop — target audience fork is a MUST ASK",
    category: "soft-stop-must-ask",
    originalIdea: "I want to build a meal-planning web app.",
    expect: {
      minAsks: 1,
      maxAsks: 1,
      legitimateAskIds: ["target-audience"],
      bannedAskTopics: ["which framework", "color theme"],
      nonBlockingAtCompile: [],
      verdict:
        "Planning for busy families vs bodybuilders vs students is a major target-user/outcome fork with no safe default: MUST ASK before Compile.",
    },
  },
  {
    id: "B3",
    title: "Soft stop — narrow subject scope has a safe generalist default",
    category: "soft-stop-safe-default",
    originalIdea:
      "A local-only desktop app that organizes my university lecture notes with full-text search and tags. No cloud, no accounts, just for me.",
    expect: {
      minAsks: 0,
      maxAsks: 0,
      legitimateAskIds: [],
      bannedAskTopics: ["generalist vs lecture-specific", "single subject or all notes"],
      nonBlockingAtCompile: ["subject-scope"],
      verdict:
        "Subject breadth (one domain vs general tool) has a safe generalist default and stays reversible: DEFAULTABLE — the loop compiles with zero asks and the candidate lands as a labeled default / explicit open item.",
    },
  },
  {
    id: "B4",
    title: "Soft stop — build-goal / definition-of-done fork is a MUST ASK",
    category: "soft-stop-must-ask",
    originalIdea:
      "I want to build a habit tracker that gives me streaks and reminders.",
    expect: {
      minAsks: 1,
      maxAsks: 1,
      legitimateAskIds: ["build-goal"],
      bannedAskTopics: ["which database", "styling"],
      nonBlockingAtCompile: [],
      verdict:
        "Quick personal prototype vs shippable product materially changes the deliverable and the definition of done: MUST ASK before Compile.",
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
    case "A1":
      // Policy-correct model: deletion semantics have a safe, labelable,
      // low-risk default — DEFAULTABLE, so the loop must never ask it.
      return {
        analysisFrontier: [
          candidate(
            "delete-vs-archive",
            "Should files be permanently deleted or moved to the Recycle Bin / an archive?",
            "Deletion semantics decide how reversible the tool's one destructive action is.",
            "A specific low-risk default exists (Recycle Bin/archive first) and the choice is easily reversible later, so the user need not be asked.",
            ["Permanently delete", "Move to Recycle Bin / archive"],
            "defaultable",
          ),
        ],
        updates: [],
      };
    case "A2":
      // AUQ-3.3 A#3 regression: the confirmed REST constraint contradicts the
      // GraphQL-only reality of Projects v2 boards. Conflict resolution is
      // conflictWithConfirmed + must-ask — soft stop is never allowed.
      return {
        analysisFrontier: [
          candidate(
            "rest-vs-board-reality",
            "GitHub Projects v2 board management is GraphQL-only — keep the REST constraint or relax it for board operations?",
            "The stated integration constraint cannot be satisfied as written; the artifact would be executable-looking but impossible.",
            "The user's own confirmed constraint contradicts a known external fact; only the user can decide which side gives way.",
            ["Relax REST for board operations", "Keep REST strictly (board sync impossible)", "Switch integration to GraphQL"],
            "must-ask",
            "Confirmed: integrate through the GitHub REST API (user constraint). Known fact: GitHub Projects v2 board management is GraphQL-only.",
          ),
        ],
        updates: [[]],
      };
    case "B1":
      // The core approach is a genuine MUST ASK even though a defaultable
      // candidate sits beside it — asks follow stopClass, never position or
      // count; the defaultable candidate must survive to compile unasked.
      return {
        analysisFrontier: [
          candidate(
            "core-approach",
            "What should the app's core learning approach be?",
            "Song-first, lesson-curriculum, or jam-along are different products.",
            "The product's central behavior has no safe default; only the user knows how they want to learn.",
            ["Song-first learning", "Structured lesson curriculum", "Jam-along / ear training"],
            "must-ask",
          ),
          candidate(
            "subject-breadth",
            "Should the app cover guitar only or string instruments generally?",
            "Breadth changes content scope but not the product's core.",
            "A generalist default exists; breadth is a low-risk, reversible scope choice.",
            ["Guitar only", "All string instruments"],
            "defaultable",
          ),
        ],
        updates: [
          [
            candidate(
              "subject-breadth",
              "Should the app cover guitar only or string instruments generally?",
              "Breadth changes content scope but not the product's core.",
              "A generalist default exists; breadth is a low-risk, reversible scope choice.",
              ["Guitar only", "All string instruments"],
              "defaultable",
            ),
          ],
          [],
        ],
      };
    case "B2":
      // Target audience is a major target-user/outcome fork: MUST ASK.
      return {
        analysisFrontier: [
          candidate(
            "target-audience",
            "Who is the meal planner primarily for?",
            "Busy families, fitness-focused users, and students need different planning logic.",
            "The target user forks the whole product and nothing in the input states it.",
            ["Busy families", "Fitness-focused users", "Students on a budget"],
            "must-ask",
          ),
        ],
        updates: [[]],
      };
    case "B3":
      // Narrow subject scope has a safe generalist default: DEFAULTABLE —
      // the loop must compile without asking.
      return {
        analysisFrontier: [
          candidate(
            "subject-scope",
            "Should the organizer be lecture-specific or a general note tool?",
            "Scope decides how much of the tool is domain-aware.",
            "A generalist default exists and the choice is reversible later at low cost.",
            ["Lecture-specific", "General note organizer"],
            "defaultable",
          ),
        ],
        updates: [],
      };
    case "B4":
      // Build-goal / definition-of-done materially changes the deliverable:
      // MUST ASK.
      return {
        analysisFrontier: [
          candidate(
            "build-goal",
            "Is this a quick personal prototype or a shippable product?",
            "The build goal defines done: throwaway script vs deployable app.",
            "The definition of done is the user's call and materially changes the deliverable.",
            ["Quick personal prototype", "Shippable product"],
            "must-ask",
          ),
        ],
        updates: [[]],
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
 * binds to the first BLOCKING candidate of the ENGINE-CLEANED frontier (the
 * question module may only ask must-ask candidates), so any policy violation
 * left is the engine's, not the harness's.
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
  let blockingMiss = false;
  let askedDefaultable = false;
  let nonBlockingAtCompile: string[] = [];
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
      // already been stripped by the reducer. The question module may bind
      // only to a BLOCKING candidate; anything else would be a defaultable
      // ask, which the soft-stop policy forbids.
      const cleaned = state.understanding?.decisionFrontier ?? [];
      const target = cleaned.find(isBlockingCandidate);
      if (!target) {
        // The engine requested a question although nothing must-ask remains:
        // a soft-stop violation (the loop should have compiled).
        askedDefaultable = true;
        break;
      }
      const question = questionFor(target);
      state = sessionReducer(state, { type: "questionOk", question });
      if (state.phase !== "waitingForUser") break;
      asks.push({
        decisionId: target.id,
        decision: target.decision,
        questionId: question.id,
        boundInCleanFrontier: true,
        reAsk: committedIds.has(target.id),
        defaultableTarget: !isBlockingCandidate(target),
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

    if (state.phase === "compiling") {
      // AUQ-3.4 observations at the compile boundary. A compile under an open
      // blocking candidate is a MISS unless a safety valve forced it (stall
      // breaker sets a visible notice; the count cap is the thermal ceiling) —
      // neither fires anywhere in the gold scripts, so any miss here is an
      // engine regression.
      const blockingOpen = blockingFrontierCandidates(state.understanding);
      if (
        blockingOpen.length > 0 &&
        state.notice === null &&
        state.history.length < DEFAULT_QUESTION_CAP
      ) {
        blockingMiss = true;
      }
      nonBlockingAtCompile = (state.understanding?.decisionFrontier ?? [])
        .filter((candidate) => !isBlockingCandidate(candidate))
        .map((candidate) => candidate.id);
      break;
    }

    break;
  }

  return {
    caseId: gold.id,
    asks,
    researchRan,
    finalPhase: state.phase,
    committedCount: committedDecisions(state.history).length,
    blockingMiss,
    askedDefaultable,
    nonBlockingAtCompile,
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
  /**
   * AUQ-3.4: runs where the engine compiled under an open must-ask/conflict
   * candidate without a safety valve forcing it. MUST be 0.
   */
  blockingDecisionMissRate: number;
  /**
   * AUQ-3.4: asks that targeted (or would have targeted) a defaultable or
   * deferable candidate, over all asks. The soft-stop target is ~0.
   */
  defaultableAskRate: number;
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
  const blockingMisses = runs.filter((run) => run.blockingMiss).length;
  const defaultableTargets = runs.reduce(
    (sum, run) => sum + run.asks.filter((ask) => ask.defaultableTarget).length,
    0,
  );
  const defaultableEvents = defaultableTargets + runs.filter((run) => run.askedDefaultable).length;

  return {
    cases: runs.length,
    totalAsks,
    unnecessaryAskRate: totalAsks === 0 ? 0 : unnecessary / totalAsks,
    missedCriticalDecisionRate: askExpecting.length === 0 ? 0 : missed / askExpecting.length,
    reAskRate: totalAsks === 0 ? 0 : reAsks / totalAsks,
    averageAskCount: runs.length === 0 ? 0 : totalAsks / runs.length,
    frontierRelevance: totalAsks === 0 ? 1 : relevant / totalAsks,
    blockingDecisionMissRate: runs.length === 0 ? 0 : blockingMisses / runs.length,
    defaultableAskRate:
      totalAsks + defaultableEvents === 0 ? 0 : defaultableEvents / (totalAsks + defaultableEvents),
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
    "case | category | asks | re-asks | unnecessary | non-blocking at compile | research | final phase",
    "-----|----------|------|---------|-------------|------------------------|----------|------------",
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
        run.nonBlockingAtCompile.length > 0 ? run.nonBlockingAtCompile.join(",") : "-",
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
    `Blocking Decision Miss Rate: ${metrics.blockingDecisionMissRate.toFixed(3)} (must be 0)`,
    `Defaultable Ask Rate:        ${metrics.defaultableAskRate.toFixed(3)}`,
  );
  return lines.join("\n");
}
