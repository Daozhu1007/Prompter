import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ThreadView } from "@/components/ThreadView";
import { sessionReducer, type SessionAction } from "@/lib/engine/reducer";
import {
  emptyIntent,
  type AgentReadyArtifact,
  type ClarificationQuestion,
  type GapAssessment,
  type UnderstandingState,
  type UserAnswer,
} from "@/lib/schemas";
import { emptySession, type SessionState } from "@/lib/types";

/*
 * v0.7.5 pending-clarification-turn rendering regression:
 *
 * currentQuestion + pendingAnswer are ONE visible turn. While an answer is in
 * flight (`updatingIntent`) — and through the `error`/`retry` round-trip that
 * preserves it — the thread keeps showing the question the answer belongs to,
 * in the exact form a committed history turn takes; `updateOk` replaces the
 * pending block with the identical history entry, so the turn renders exactly
 * once everywhere.
 *
 * States are built through the real sessionReducer (no hand-fabricated phase
 * combinations), then rendered via react-dom/server — static markup, no
 * effects run, matching the settings/sidebar render tests.
 */

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const Q1_TEXT = "Which data model fits the sync engine best?";
const Q2_TEXT = "How should conflicts surface to the user?";
const Q3_TEXT = "Which platforms are in scope for launch?";
const A1_TEXT = "CRDT-based local-first store";
const A2_TEXT = "Inline resolve UI on the doc";
const A3_TEXT = "Web and desktop first";

function makeQuestion(id: string, text: string, decisionId = "d1"): ClarificationQuestion {
  return {
    id,
    question: text,
    options: [
      { id: `${id}-a`, label: "First direction", description: "The first option." },
      { id: `${id}-b`, label: "Second direction", description: "The other option." },
    ],
    recommendedOptionId: `${id}-a`,
    // AUQ-1: questions must bind a frontier decision. AUQ-3: each scripted
    // update contributes the NEXT fresh candidate (a re-emitted id is
    // engine-stripped), so each question binds its own decision id.
    addressesDecision: decisionId,
  };
}

const question1 = makeQuestion("q1", Q1_TEXT, "d1");
const question2 = makeQuestion("q2", Q2_TEXT, "d2");
const question3 = makeQuestion("q3", Q3_TEXT, "d3");
const answer1: UserAnswer = { kind: "option", text: A1_TEXT, optionLabel: "First direction", selectedOptionId: "q1-a" };
const answer2: UserAnswer = { kind: "custom", text: A2_TEXT };
const answer3: UserAnswer = { kind: "option", text: A3_TEXT, optionLabel: "First direction", selectedOptionId: "q3-a" };

const understanding: UnderstandingState = {
  workingTheory: "A provisional working theory.",
  decisionFrontier: [
    {
      id: "d1",
      decision: "Which direction?",
      whyItMatters: "It changes the outcome.",
      competingDirections: ["A", "B"],
    },
  ],
};

// AUQ-3 no-re-ask: an updateOk that should keep the loop asking contributes a
// FRESH open decision for the next question to bind.
const understanding2: UnderstandingState = {
  workingTheory: "The first decision resolved; a second opens.",
  decisionFrontier: [
    {
      id: "d2",
      decision: "Which platform?",
      whyItMatters: "It forks the build.",
      competingDirections: ["Web", "Desktop"],
    },
  ],
};

const understanding3: UnderstandingState = {
  workingTheory: "Two decisions resolved; a third opens.",
  decisionFrontier: [
    {
      id: "d3",
      decision: "Which sync model?",
      whyItMatters: "It decides the data layer.",
      competingDirections: ["Realtime", "Manual"],
    },
  ],
};

const gapsOpen: GapAssessment = {
  sufficientlyClear: false,
  remainingGaps: ["still unclear"],
  remainingCriticalDimensions: ["goal"],
};

const gapsClear: GapAssessment = { sufficientlyClear: true, remainingGaps: [] };

const artifact: AgentReadyArtifact = {
  schemaVersion: "1",
  objective: "Build the sync engine",
  context: "A local-first notes app.",
  requirements: ["Offline-first"],
  constraints: [],
  acceptanceCriteria: [],
  deliverables: [],
  decisions: [],
  prompterInterpretation: "A local-first sync engine.",
  executionStrategy: [],
  expertDefaults: [],
  unresolvedItems: [],
};

function run(state: SessionState, actions: SessionAction[]): SessionState {
  return actions.reduce(sessionReducer, state);
}

function sessionWaitingOnFirstQuestion(): SessionState {
  return run(emptySession(), [
    { type: "start", idea: "A vague idea" },
    {
      type: "analysisOk",
      intent: { ...emptyIntent(), goal: "Goal" } as never,
      understanding,
      gaps: gapsOpen,
    },
    { type: "questionOk", question: question1 },
  ]);
}

function sessionWaitingOnSecondQuestion(): SessionState {
  return run(sessionCommittedAskingNext(), [{ type: "questionOk", question: question2 }]);
}

function sessionWaitingOnThirdQuestion(): SessionState {
  return run(sessionWaitingOnSecondQuestion(), [
    { type: "answer", answer: answer2 },
    {
      type: "updateOk",
      intent: { ...emptyIntent(), goal: "Sync engine" } as never,
      understanding: understanding3,
      gaps: gapsOpen,
    },
    { type: "questionOk", question: question3 },
  ]);
}

function sessionUpdatingIntent(): SessionState {
  return run(sessionWaitingOnFirstQuestion(), [{ type: "answer", answer: answer1 }]);
}

function sessionSecondUpdateInFlight(): SessionState {
  return run(sessionWaitingOnSecondQuestion(), [{ type: "answer", answer: answer2 }]);
}

function sessionUpdateIntentError(): SessionState {
  return run(sessionUpdatingIntent(), [
    {
      type: "llmFailed",
      operation: "updateIntent",
      phaseToRetry: "updatingIntent",
      code: "provider_error",
      message: "The model refused to respond",
      retryable: true,
    },
  ]);
}

function sessionRetryingUpdate(): SessionState {
  return run(sessionUpdateIntentError(), [{ type: "retry" }]);
}

/** updateOk committed Q1→A1; the frontier still has an open decision → ask. */
function sessionCommittedAskingNext(): SessionState {
  return run(sessionUpdatingIntent(), [
    {
      type: "updateOk",
      intent: { ...emptyIntent(), goal: "Sync engine" } as never,
      understanding: understanding2,
      gaps: gapsOpen,
    },
  ]);
}

/** updateOk committed Q1→A1; the frontier closed → compile. */
function sessionCommittedCompiling(): SessionState {
  return run(sessionUpdatingIntent(), [
    {
      type: "updateOk",
      intent: { ...emptyIntent(), goal: "Sync engine" } as never,
      understanding: { workingTheory: "Resolved.", decisionFrontier: [] },
      gaps: gapsClear,
    },
  ]);
}

function sessionDone(): SessionState {
  return run(sessionCommittedCompiling(), [
    { type: "compileOk", artifact, markdown: "## Task\n\nBuild the sync engine." },
  ]);
}

/** Back from Q3 → Q2 restored with the discarded answer surfaced for revision. */
function sessionBackOnSecondQuestion(): SessionState {
  return run(sessionWaitingOnThirdQuestion(), [{ type: "back" }]);
}

/** The replacement answer for the restored Q1 is in flight (a revision). */
function sessionRevisionInFlight(): SessionState {
  return run(sessionBackOnFirstQuestion(), [
    { type: "answer", answer: { kind: "custom", text: "Revised answer for Q1" } },
  ]);
}

function sessionBackOnFirstQuestion(): SessionState {
  return run(sessionWaitingOnSecondQuestion(), [{ type: "back" }]);
}

function sessionReshuffling(): SessionState {
  return run(sessionWaitingOnFirstQuestion(), [{ type: "reshuffle" }]);
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function renderThread(state: SessionState): string {
  return renderToStaticMarkup(
    createElement(ThreadView, {
      phase: state.phase,
      originalIdea: state.originalIdea,
      sources: state.sources,
      understanding: state.understanding,
      history: state.history,
      pendingAnswer: state.pendingAnswer,
      thinking: "",
      reshuffleCount: state.reshuffleCount,
      artifact: state.artifact,
      artifactMarkdown: state.artifactMarkdown,
      currentQuestion: state.currentQuestion,
      revisingAnswer: state.revisingAnswer,
      canBack: state.checkpoints.length > 0,
      error: state.error,
      researchStatus: state.researchStatus,
      researchEvidence: state.researchEvidence,
      researchNeed: state.researchNeed,
      notice: state.notice,
      onSelectOption: () => {},
      onSubmitCustom: () => {},
      onReshuffle: () => {},
      onBack: () => {},
      onFinish: () => {},
      onStartOver: () => {},
      onEditArtifact: () => {},
      onRecompile: () => {},
      onNewSession: () => {},
      onRetry: () => {},
      onOpenDetails: () => {},
    }),
  );
}

const count = (html: string, needle: string): number => html.split(needle).length - 1;

function expectSingleTurn(html: string, questionText: string, answerText: string): void {
  expect(count(html, questionText)).toBe(1);
  expect(count(html, answerText)).toBe(1);
  expect(html.indexOf(questionText)).toBeGreaterThan(-1);
  expect(html.indexOf(answerText)).toBeGreaterThan(html.indexOf(questionText));
}

// ---------------------------------------------------------------------------
// waitingForUser — the open question renders exactly once
// ---------------------------------------------------------------------------

describe("waitingForUser — the open question renders exactly once", () => {
  it("renders the interactive question once with no pending answer", () => {
    const html = renderThread(sessionWaitingOnFirstQuestion());
    expect(count(html, Q1_TEXT)).toBe(1);
    expect(count(html, A1_TEXT)).toBe(0);
    expect(html).toContain("Question 1");
    expect(html).toContain("Something else…"); // the live answer UI is up
  });

  it("renders the committed turn and the live question once each on a later question", () => {
    const html = renderThread(sessionWaitingOnSecondQuestion());
    expect(count(html, Q1_TEXT)).toBe(1); // from history
    expect(count(html, A1_TEXT)).toBe(1); // from history
    expect(count(html, Q2_TEXT)).toBe(1); // live question
    expect(html).toContain("Question 2");
    expect(html).not.toContain("Updating your intent");
  });

  it("keeps the restored question single after Back (no pending-turn duplicate)", () => {
    const html = renderThread(sessionBackOnSecondQuestion());
    expect(count(html, Q1_TEXT)).toBe(1); // committed history intact
    expect(count(html, A1_TEXT)).toBe(1); // committed history intact
    expect(count(html, Q2_TEXT)).toBe(1); // the restored question, interactive form only
    // The discarded answer is surfaced by the revision note, not as a user
    // bubble: exactly one occurrence, so no orphan answer turn appeared.
    expect(count(html, A2_TEXT)).toBe(1);
    expect(html).toContain("Revising");
    expect(html).toContain("← Back"); // a checkpoint stack remains below Q2
    expect(html).not.toContain("Updating your intent");
  });
});

// ---------------------------------------------------------------------------
// updatingIntent — question + answer + working indicator as one visible turn
// ---------------------------------------------------------------------------

describe("updatingIntent — the pending Q&A renders as one turn", () => {
  it("renders the question and answer exactly once each, with the progress card after them", () => {
    const html = renderThread(sessionUpdatingIntent());
    expectSingleTurn(html, Q1_TEXT, A1_TEXT);
    expect(html.indexOf("Updating your intent")).toBeGreaterThan(html.indexOf(A1_TEXT));
    // The answer UI is gone — the question renders in the committed form.
    expect(html).not.toContain("Something else…");
  });

  it("keeps the pending turn below the committed history without duplication", () => {
    const html = renderThread(sessionSecondUpdateInFlight());
    expect(count(html, Q1_TEXT)).toBe(1); // committed
    expect(count(html, A1_TEXT)).toBe(1); // committed
    expectSingleTurn(html, Q2_TEXT, A2_TEXT); // pending turn
    expect(html.indexOf("Updating your intent")).toBeGreaterThan(html.indexOf(A2_TEXT));
  });

  it("renders the pending turn the same after a retry of the failed update", () => {
    const retryHtml = renderThread(sessionRetryingUpdate());
    expectSingleTurn(retryHtml, Q1_TEXT, A1_TEXT);
    expect(retryHtml).toContain("Updating your intent");
    expect(retryHtml).not.toContain("Something went wrong");
  });
});

// ---------------------------------------------------------------------------
// updateOk — the committed turn renders from history, exactly once
// ---------------------------------------------------------------------------

describe("updateOk — the committed turn renders from history once", () => {
  it("asks the next question with the committed Q&A rendered exactly once", () => {
    const html = renderThread(sessionCommittedAskingNext());
    expect(count(html, Q1_TEXT)).toBe(1);
    expect(count(html, A1_TEXT)).toBe(1);
    expect(count(html, Q2_TEXT)).toBe(0); // not asked yet
    expect(html).toContain("Deciding what to ask");
    expect(html).not.toContain("Updating your intent");
  });

  it("compiling keeps the committed Q&A single with no live turn", () => {
    const html = renderThread(sessionCommittedCompiling());
    expect(count(html, Q1_TEXT)).toBe(1);
    expect(count(html, A1_TEXT)).toBe(1);
    expect(html).toContain("Compiling the artifact");
  });

  it("done keeps the committed Q&A single and the artifact replaces the tail", () => {
    const html = renderThread(sessionDone());
    expect(count(html, Q1_TEXT)).toBe(1);
    expect(count(html, A1_TEXT)).toBe(1);
    expect(html).toContain("Agent-ready artifact");
    expect(html).toContain("Build the sync engine");
  });

  it("compiling after Done-now hides the unanswered question instead of faking a turn", () => {
    // `finish` commits nothing (no answer) — the pending-turn gate must not
    // present the question as a committed-looking turn while compiling.
    const html = renderThread(run(sessionWaitingOnFirstQuestion(), [{ type: "finish" }]));
    expect(count(html, Q1_TEXT)).toBe(0);
    expect(count(html, A1_TEXT)).toBe(0);
    expect(html).toContain("Compiling the artifact");
  });
});

// ---------------------------------------------------------------------------
// updateIntent failure — the pending turn stays visible above the error card
// ---------------------------------------------------------------------------

describe("updateIntent failure — the pending turn identifies the failed turn", () => {
  it("keeps Q + A above the error card", () => {
    const html = renderThread(sessionUpdateIntentError());
    expectSingleTurn(html, Q1_TEXT, A1_TEXT);
    expect(html.indexOf("Something went wrong")).toBeGreaterThan(html.indexOf(A1_TEXT));
    expect(html).toContain("The model refused to respond");
    expect(html).toContain("Retry");
    expect(html).not.toContain("Updating your intent");
  });
});

// ---------------------------------------------------------------------------
// back / revision — v0.7.3 rendering semantics unchanged
// ---------------------------------------------------------------------------

describe("back / revision — the pending-turn rendering never duplicates the revising turn", () => {
  it("renders the restored question + the replacement answer once each in flight", () => {
    const html = renderThread(sessionRevisionInFlight());
    expect(count(html, Q1_TEXT)).toBe(1);
    expect(count(html, "Revised answer for Q1")).toBe(1);
    expect(count(html, A1_TEXT)).toBe(0); // the discarded answer stays discarded
    expect(html).toContain("Updating your intent");
    expect(html).not.toContain("Revising"); // the note belongs to the live question UI
  });
});

// ---------------------------------------------------------------------------
// reshuffle — the stale question never duplicates into the working tail
// ---------------------------------------------------------------------------

describe("reshuffle — the stale question stays hidden while a replacement generates", () => {
  it("renders no question and no pending turn during questionGenerating", () => {
    const html = renderThread(sessionReshuffling());
    expect(count(html, Q1_TEXT)).toBe(0);
    expect(count(html, A1_TEXT)).toBe(0);
    expect(html).toContain("Generating alternative options");
  });
});
