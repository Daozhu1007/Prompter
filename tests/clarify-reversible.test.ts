import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ClarificationView } from "@/components/ClarificationView";
import { renderArtifact } from "@/lib/compiler/render";
import { sessionReducer } from "@/lib/engine/reducer";
import { runLlmOperationStream } from "@/lib/llm/streaming";
import {
  emptyIntent,
  normalizeAnalysisResult,
  normalizeArtifactResult,
  normalizeQuestionResult,
  sessionSchema,
} from "@/lib/schemas";
import { emptySession } from "@/lib/types";
import type { LlmConfig, OperationKind, SessionState } from "@/lib/types";
import type { SessionAction } from "@/lib/engine/reducer";
import type {
  ClarificationQuestion,
  GapAssessment,
  UnderstandingState,
  UserAnswer,
} from "@/lib/schemas";

/*
 * v0.7.3 Reversible Clarification (Back). Every answered question gets a
 * deterministic checkpoint of the semantic state BEFORE its answer was
 * applied; `back` pops it, restores that state verbatim, truncates all
 * downstream turns, and surfaces the discarded answer for revision — with
 * zero LLM involvement until the replacement answer is submitted.
 */

const gapsOpen: GapAssessment = {
  sufficientlyClear: false,
  remainingGaps: ["Objective?", "Platform?"],
  remainingCriticalDimensions: ["goal"],
};

const gapsOpen2: GapAssessment = {
  sufficientlyClear: false,
  remainingGaps: ["Platform?"],
  remainingCriticalDimensions: ["platform"],
};

const gapsClear: GapAssessment = { sufficientlyClear: true, remainingGaps: [] };

function makeQuestion(id: string, label: string, decisionId = "d1"): ClarificationQuestion {
  return {
    id,
    question: `Question ${id}?`,
    options: [
      { id: `${id}-a`, label, description: "First direction." },
      { id: `${id}-b`, label: `Other (${id})`, description: "Second direction." },
    ],
    recommendedOptionId: `${id}-a`,
    // AUQ-1: questions must bind a frontier decision. AUQ-3: each scripted
    // update resolves the answered candidate and contributes the NEXT fresh
    // candidate (a re-emitted id is engine-stripped), so each question binds
    // its own decision id.
    addressesDecision: decisionId,
  };
}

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

function run(state: SessionState, actions: SessionAction[]): SessionState {
  return actions.reduce(sessionReducer, state);
}

function optionAnswer(optionId: string, label: string): UserAnswer {
  return {
    kind: "option",
    text: `${label} — First direction.`,
    optionLabel: label,
    // AUQ-1.1: an option answer must carry the id of the option it selects.
    selectedOptionId: optionId,
  };
}

/** A session waiting on Q2 with Q1 answered (one checkpoint in the stack). */
function sessionOnSecondQuestion(): {
  state: SessionState;
  intentBeforeAnswer: SessionState["intent"];
  understandingBeforeAnswer: SessionState["understanding"];
  gapsBeforeAnswer: SessionState["gapAssessment"];
  question1: ClarificationQuestion;
  answer1: UserAnswer;
} {
  const question1 = makeQuestion("q1", "Organize");
  let state = run(emptySession(), [
    { type: "start", idea: "A vague idea", notice: "A stored notice" },
    { type: "analysisOk", intent: { ...emptyIntent(), goal: "Goal" } as never, understanding, gaps: gapsOpen },
    { type: "questionOk", question: question1 },
  ]);
  const intentBeforeAnswer = state.intent;
  const understandingBeforeAnswer = state.understanding;
  const gapsBeforeAnswer = state.gapAssessment;
  const answer1 = optionAnswer("q1-a", "Organize");
  state = run(state, [
    { type: "answer", answer: answer1 },
    {
      type: "updateOk",
      intent: { ...emptyIntent(), goal: "Organize things" } as never,
      understanding: understanding2,
      gaps: gapsOpen2,
      cap: 12,
    },
    { type: "questionOk", question: makeQuestion("q2", "Search", "d2") },
  ]);
  return { state, intentBeforeAnswer, understandingBeforeAnswer, gapsBeforeAnswer, question1, answer1 };
}

describe("back — immediate prior-turn semantics", () => {
  it("Q1 → answer → Q2: Back returns to Q1 with the PRE-answer state restored and the old answer surfaced", () => {
    const { state, intentBeforeAnswer, understandingBeforeAnswer, gapsBeforeAnswer, question1, answer1 } =
      sessionOnSecondQuestion();
    expect(state.phase).toBe("waitingForUser");
    expect(state.history).toHaveLength(1);
    expect(state.checkpoints).toHaveLength(1);
    const attemptBefore = state.attempt;

    const restored = run(state, [{ type: "back" }]);

    // The question re-asked is the one that was answered, and the semantic
    // state is exactly the pre-answer state (not merely "history minus one").
    expect(restored.phase).toBe("waitingForUser"); // no async entry → no LLM run key
    expect(restored.attempt).toBe(attemptBefore);
    expect(restored.currentQuestion?.id).toBe(question1.id);
    expect(restored.intent).toEqual(intentBeforeAnswer);
    expect(restored.understanding).toEqual(understandingBeforeAnswer);
    expect(restored.gapAssessment).toEqual(gapsBeforeAnswer);
    expect(restored.history).toEqual([]);
    expect(restored.checkpoints).toEqual([]);
    expect(restored.pendingAnswer).toBeNull();
    expect(restored.revisingAnswer).toEqual(answer1);
    expect(restored.error).toBeNull();
  });

  it("restored state matches the checkpoint exactly, including loop bookkeeping", () => {
    const { state } = sessionOnSecondQuestion();
    const checkpoint = state.checkpoints[0];
    const restored = run(state, [{ type: "back" }]);

    expect(restored.intent).toEqual(checkpoint.intent);
    expect(restored.understanding).toEqual(checkpoint.understanding);
    expect(restored.gapAssessment).toEqual(checkpoint.gapAssessment);
    expect(restored.currentQuestion).toEqual(checkpoint.question);
    expect(restored.history).toEqual(checkpoint.history);
    expect(restored.noDeltaStreak).toBe(checkpoint.noDeltaStreak);
    expect(restored.notice).toBe(checkpoint.notice); // "A stored notice" — restored, not dropped
    expect(restored.reshuffleCount).toBe(checkpoint.reshuffleCount);
  });

  it("back is rejected outside waitingForUser and without any checkpoint", () => {
    const onSecondQuestion = sessionOnSecondQuestion().state;
    const duringUpdate = run(onSecondQuestion, [{ type: "answer", answer: optionAnswer("q2-a", "Search") }]);
    expect(run(duringUpdate, [{ type: "back" }])).toBe(duringUpdate);

    const onFirstQuestion = run(emptySession(), [
      { type: "start", idea: "A vague idea" },
      { type: "analysisOk", intent: { ...emptyIntent(), goal: "Goal" } as never, understanding, gaps: gapsOpen },
      { type: "questionOk", question: makeQuestion("q1", "Organize") },
    ]);
    expect(onFirstQuestion.checkpoints).toEqual([]); // first question → Back hidden
    expect(run(onFirstQuestion, [{ type: "back" }])).toBe(onFirstQuestion);
  });
});

describe("back — revision invalidates the future", () => {
  it("Q1 → Q2 wrong answer → Q3 → Back → revise Q2: old Q3 is discarded and the revision regenerates a fresh path", () => {
    let state = run(emptySession(), [
      { type: "start", idea: "A vague idea" },
      { type: "analysisOk", intent: { ...emptyIntent(), goal: "Goal" } as never, understanding, gaps: gapsOpen },
      { type: "questionOk", question: makeQuestion("q1", "Organize") },
      { type: "answer", answer: optionAnswer("q1-a", "Organize") },
      {
        type: "updateOk",
        intent: { ...emptyIntent(), goal: "Organize things" } as never,
        understanding: understanding2,
        gaps: gapsOpen2,
      },
      { type: "questionOk", question: makeQuestion("q2", "Search", "d2") },
      { type: "answer", answer: optionAnswer("q2-a", "Search") }, // the wrong answer
      {
        type: "updateOk",
        intent: { ...emptyIntent(), goal: "Search things" } as never,
        understanding: understanding3,
        gaps: gapsOpen,
      },
      { type: "questionOk", question: makeQuestion("q3", "Wrong downstream question", "d3") },
    ]);
    expect(state.history).toHaveLength(2);
    expect(state.currentQuestion?.id).toBe("q3");

    // Back from Q3 → return to Q2 with pre-A2 state; A2 and Q3 are discarded.
    state = run(state, [{ type: "back" }]);
    expect(state.currentQuestion?.id).toBe("q2");
    expect(state.history).toHaveLength(1); // downstream answer truncated
    expect(state.history[0].questionId).toBe("q1");
    expect(state.checkpoints).toHaveLength(1);
    expect(state.revisingAnswer?.optionLabel).toBe("Search");
    expect(state.intent?.goal).toBe("Organize things"); // the pre-A2 intent

    // The replacement answer runs the NORMAL update path from the restored
    // state and regenerates a fresh downstream question (new id, new content).
    state = run(state, [
      { type: "answer", answer: optionAnswer("q2-a", "Search-revised") },
      {
        type: "updateOk",
        intent: { ...emptyIntent(), goal: "Search things, revised" } as never,
        understanding: understanding3,
        gaps: gapsOpen,
      },
    ]);
    expect(state.phase).toBe("questionGenerating");
    expect(state.history.map((record) => record.questionId)).toEqual(["q1", "q2"]);
    expect(state.history[1].answer.optionLabel).toBe("Search-revised");
    expect(state.history[1].answer.optionLabel).not.toBe("Search"); // old answer discarded
    expect(state.currentQuestion).toBeNull(); // old q3 never survives
    expect(state.checkpoints).toHaveLength(2); // lockstep with history

    state = run(state, [{ type: "questionOk", question: makeQuestion("q3-fresh", "Fresh downstream", "d3") }]);
    expect(state.currentQuestion?.id).toBe("q3-fresh");
  });

  it("repeated Back/revise cycles never duplicate history or checkpoints", () => {
    let state = sessionOnSecondQuestion().state;
    for (let cycle = 0; cycle < 3; cycle += 1) {
      state = run(state, [
        { type: "answer", answer: optionAnswer("q2-a", `Search v${cycle}`) },
        {
          type: "updateOk",
          intent: { ...emptyIntent(), goal: `Search v${cycle}` } as never,
          understanding: understanding3,
          gaps: gapsOpen2,
        },
        { type: "questionOk", question: makeQuestion("q3", "Next?", "d3") },
      ]);
      expect(state.history).toHaveLength(2);
      expect(state.checkpoints).toHaveLength(2);
      expect(state.history.filter((record) => record.questionId === "q2")).toHaveLength(1);

      state = run(state, [{ type: "back" }]);
      expect(state.history).toHaveLength(1);
      expect(state.checkpoints).toHaveLength(1);
      expect(state.currentQuestion?.id).toBe("q2");
      expect(state.revisingAnswer?.optionLabel).toBe(`Search v${cycle}`);
    }
  });

  it("walking back several turns then revising keeps the stack consistent", () => {
    let state = run(emptySession(), [
      { type: "start", idea: "A vague idea" },
      { type: "analysisOk", intent: { ...emptyIntent(), goal: "Goal" } as never, understanding, gaps: gapsOpen },
      { type: "questionOk", question: makeQuestion("q1", "Organize") },
      { type: "answer", answer: optionAnswer("q1-a", "Organize") },
      {
        type: "updateOk",
        intent: { ...emptyIntent(), goal: "Organize things" } as never,
        understanding: understanding2,
        gaps: gapsOpen2,
      },
      { type: "questionOk", question: makeQuestion("q2", "Search", "d2") },
      { type: "answer", answer: optionAnswer("q2-a", "Search") },
      {
        type: "updateOk",
        intent: { ...emptyIntent(), goal: "Search things" } as never,
        understanding: understanding3,
        gaps: gapsOpen,
      },
      { type: "questionOk", question: makeQuestion("q3", "Third?", "d3") },
    ]);

    state = run(state, [{ type: "back" }]);
    expect(state.currentQuestion?.id).toBe("q2");
    expect(state.revisingAnswer?.optionLabel).toBe("Search");
    state = run(state, [{ type: "back" }]);
    expect(state.currentQuestion?.id).toBe("q1");
    expect(state.revisingAnswer?.optionLabel).toBe("Organize");
    expect(state.history).toEqual([]);
    expect(state.checkpoints).toEqual([]);

    // Revising the FIRST answer rebuilds exactly one checkpoint for the turn.
    state = run(state, [
      { type: "answer", answer: optionAnswer("q1-a", "Organize-revised") },
      {
        type: "updateOk",
        intent: { ...emptyIntent(), goal: "Organize, revised" } as never,
        understanding: understanding2,
        gaps: gapsOpen2,
      },
    ]);
    expect(state.phase).toBe("questionGenerating");
    expect(state.history.map((record) => record.questionId)).toEqual(["q1"]);
    expect(state.checkpoints).toHaveLength(1);
    state = run(state, [{ type: "questionOk", question: makeQuestion("q2-rebuilt", "Search again", "d2") }]);
    state = run(state, [{ type: "back" }]);
    expect(state.currentQuestion?.id).toBe("q1");
    expect(state.revisingAnswer?.optionLabel).toBe("Organize-revised");
    // Stack exhausted: further Back is a no-op (same state object).
    expect(run(state, [{ type: "back" }])).toBe(state);
  });

  it("custom answers are revisable", () => {
    let state = run(emptySession(), [
      { type: "start", idea: "A vague idea" },
      { type: "analysisOk", intent: { ...emptyIntent(), goal: "Goal" } as never, understanding, gaps: gapsOpen },
      { type: "questionOk", question: makeQuestion("q1", "Organize") },
      { type: "answer", answer: { kind: "custom", text: "A long free-form answer" } },
      {
        type: "updateOk",
        intent: { ...emptyIntent(), goal: "Custom goal" } as never,
        understanding: understanding2,
        gaps: gapsOpen2,
      },
      { type: "questionOk", question: makeQuestion("q2", "Search", "d2") },
    ]);

    state = run(state, [{ type: "back" }]);
    expect(state.revisingAnswer).toEqual({ kind: "custom", text: "A long free-form answer" });
    expect(state.intent?.goal).toBe("Goal"); // pre-custom-answer intent restored

    state = run(state, [
      { type: "answer", answer: optionAnswer("q1-a", "Organize") },
      {
        type: "updateOk",
        intent: { ...emptyIntent(), goal: "Goal, replaced" } as never,
        understanding: { workingTheory: "The revision resolved the open decision.", decisionFrontier: [] },
        gaps: gapsClear,
      },
    ]);
    expect(state.history).toHaveLength(1);
    expect(state.history[0].answer.kind).toBe("option"); // custom → option replacement
    expect(state.revisingAnswer).toBeNull(); // spent by the applied revision
    expect(state.phase).toBe("compiling"); // the revision path terminates normally
  });

  it("an LLM failure mid-revision keeps the restored state and the preselection intact", () => {
    let state = sessionOnSecondQuestion().state;
    state = run(state, [{ type: "back" }]); // on q1, revising the first answer
    state = run(state, [{ type: "answer", answer: optionAnswer("q1-a", "Search-revised") }]);
    state = run(state, [
      {
        type: "llmFailed",
        operation: "updateIntent",
        phaseToRetry: "updatingIntent",
        code: "provider_error",
        message: "boom",
        retryable: true,
      },
    ]);
    expect(state.phase).toBe("error");
    expect(state.currentQuestion?.id).toBe("q1"); // restored question intact
    expect(state.revisingAnswer?.optionLabel).toBe("Organize"); // preselection intact
    expect(state.history).toHaveLength(0); // the discarded answer stays discarded

    state = run(state, [
      { type: "retry" },
      {
        type: "updateOk",
        intent: { ...emptyIntent(), goal: "Recovered" } as never,
        understanding: understanding2,
        gaps: gapsOpen2,
      },
    ]);
    expect(state.phase).toBe("questionGenerating");
    expect(state.history).toHaveLength(1); // the revision recorded exactly once
    expect(state.history[0].questionId).toBe("q1");
    expect(state.history[0].answer.optionLabel).toBe("Search-revised");
    expect(state.revisingAnswer).toBeNull();
  });
});

describe("back — cap and stall bookkeeping", () => {
  it("a revised answer counts once against the question cap", () => {
    let state = run(emptySession(), [
      { type: "start", idea: "A vague idea" },
      { type: "analysisOk", intent: { ...emptyIntent(), goal: "G0" } as never, gaps: gapsOpen, cap: 5 },
    ]);
    for (const [id, goal] of [
      ["q1", "G1"],
      ["q2", "G2"],
      ["q3", "G3"],
      ["q4", "G4"],
    ] as const) {
      state = run(state, [
        { type: "questionOk", question: makeQuestion(id, id) },
        { type: "answer", answer: optionAnswer(`${id}-a`, id) },
        { type: "updateOk", intent: { ...emptyIntent(), goal } as never, gaps: gapsOpen, cap: 5 },
      ]);
    }
    state = run(state, [{ type: "questionOk", question: makeQuestion("q5", "q5") }]);
    expect(state.phase).toBe("waitingForUser");

    // Back + revise must not push the count past the cap, nor reset it.
    state = run(state, [
      { type: "back" },
      { type: "answer", answer: optionAnswer("q4-a", "q4-revised") },
      { type: "updateOk", intent: { ...emptyIntent(), goal: "G4 revised" } as never, gaps: gapsOpen, cap: 5 },
    ]);
    expect(state.phase).toBe("questionGenerating"); // answered count 4 < cap 5
    expect(state.history).toHaveLength(4);

    state = run(state, [
      { type: "questionOk", question: makeQuestion("q5-fresh", "q5f") },
      { type: "answer", answer: optionAnswer("q5-fresh-a", "q5") },
      { type: "updateOk", intent: { ...emptyIntent(), goal: "G5" } as never, gaps: gapsOpen, cap: 5 },
    ]);
    expect(state.history).toHaveLength(5); // exactly cap answers, no duplicates
    expect(state.phase).toBe("compiling");
    expect(state.notice).toBeNull(); // cap compiles stay silent
  });

  it("the restored no-delta streak is the pre-answer one — abandoned rounds do not leak", () => {
    // Round 1 produces no intent delta → streak 1 while asking Q2. (No
    // understanding fixture: the legacy gap path is where a round can be
    // genuinely delta-free now — with a frontier, resolving the bound
    // candidate always shrinks it and therefore always counts as a delta.)
    let state = run(emptySession(), [
      { type: "start", idea: "A vague idea" },
      { type: "analysisOk", intent: { ...emptyIntent(), goal: "Same goal" } as never, gaps: gapsOpen },
      { type: "questionOk", question: makeQuestion("q1", "Organize") },
      { type: "answer", answer: optionAnswer("q1-a", "Organize") },
      { type: "updateOk", intent: { ...emptyIntent(), goal: "Same goal" } as never, gaps: gapsOpen },
    ]);
    expect(state.noDeltaStreak).toBe(1);
    state = run(state, [{ type: "questionOk", question: makeQuestion("q2", "Search") }]);

    state = run(state, [{ type: "back" }]);
    expect(state.noDeltaStreak).toBe(0); // restored to the pre-answer value

    // A revised answer that AGAIN produces no delta is one no-delta round —
    // not two — so the breaker must not fire.
    state = run(state, [
      { type: "answer", answer: optionAnswer("q1-a", "Organize-revised") },
      { type: "updateOk", intent: { ...emptyIntent(), goal: "Same goal" } as never, gaps: gapsOpen },
    ]);
    expect(state.phase).toBe("questionGenerating");
    expect(state.notice).toBeNull();
    expect(state.noDeltaStreak).toBe(1);
  });
});

describe("back — compatibility with sessions persisted before checkpoints", () => {
  it("old persisted sessions load safely with empty defaults and Back stays hidden", () => {
    const parsed = sessionSchema.parse({
      phase: "waitingForUser",
      attempt: 6,
      originalIdea: "An old persisted idea",
      intent: { ...emptyIntent(), goal: "Old goal" },
      currentQuestion: makeQuestion("q2", "Search"),
      pendingAnswer: null,
      history: [
        {
          questionId: "q1",
          questionText: "Earlier question?",
          answer: { kind: "custom", text: "an old answer" },
          answeredAt: "2026-09-01T00:00:00.000Z",
        },
      ],
      gapAssessment: gapsOpen,
      artifact: null,
      artifactMarkdown: null,
      reshuffleCount: 0,
      error: null,
    });

    // Conservative fallback: no fabricated snapshots, so Back is a no-op (the
    // UI hides it) and the session keeps working through the normal loop.
    expect(parsed.checkpoints).toEqual([]);
    expect(parsed.revisingAnswer).toBeNull();
    expect(run(parsed, [{ type: "back" }])).toBe(parsed);

    // The next answer still creates exactly one checkpoint for its own turn.
    let state = run(parsed, [
      { type: "answer", answer: optionAnswer("q2-a", "Search") },
      { type: "updateOk", intent: { ...emptyIntent(), goal: "New goal" } as never, gaps: gapsOpen },
      { type: "questionOk", question: makeQuestion("q3", "Third?") },
    ]);
    expect(state.history).toHaveLength(2);
    expect(state.checkpoints).toHaveLength(1); // only the NEW turn has a snapshot
    state = run(state, [{ type: "back" }]);
    expect(state.history).toHaveLength(1);
    expect(state.currentQuestion?.id).toBe("q2");
    expect(state.revisingAnswer?.optionLabel).toBe("Search");
    // The older turn has no snapshot — Back stops there (never fabricates).
    expect(run(state, [{ type: "back" }])).toBe(state);
  });
});

// ---------------------------------------------------------------------------
// End-to-end through the mock provider: Back performs zero LLM calls until the
// replacement answer is submitted, and the revision rides the normal
// updateIntent path with the restored pre-answer context.
// ---------------------------------------------------------------------------

const MOCK_CONFIG: LlmConfig = { provider: "mock", model: "mock", apiKey: "" };
const IDEA = "I want to build a tool that helps students manage their study materials.";
const REVISED_ANSWER = "Actually validate the strongest evidence first before executing.";

const EXTRA_DECISION = {
  id: "d2",
  decision: "Second open decision?",
  whyItMatters: "It changes the follow-up.",
  competingDirections: ["Left", "Right"],
};

type LoggedOperation = { operation: OperationKind; payload: unknown };

async function drivePhase(state: SessionState, log: LoggedOperation[]): Promise<SessionAction> {
  switch (state.phase) {
    case "analyzing": {
      const payload = { idea: state.originalIdea! };
      log.push({ operation: "analyzeIdea", payload });
      const result = await runLlmOperationStream("analyzeIdea", payload, MOCK_CONFIG);
      const normalized = normalizeAnalysisResult(result);
      // Simulate a model that left TWO open decisions on the frontier so the
      // mock loop asks two questions instead of compiling after one answer.
      return {
        type: "analysisOk",
        intent: normalized.intent,
        understanding: {
          ...normalized.understanding,
          decisionFrontier: [...normalized.understanding.decisionFrontier, EXTRA_DECISION],
        },
        gaps: normalized.gaps,
        cap: 12,
      };
    }
    case "questionGenerating": {
      const payload = {
        originalIdea: state.originalIdea!,
        intent: state.intent!,
        understanding: state.understanding,
        gaps: state.gapAssessment!,
        history: state.history,
        reshuffle: state.currentQuestion !== null,
        ...(state.currentQuestion ? { currentQuestion: state.currentQuestion } : {}),
      };
      log.push({ operation: "generateQuestion", payload });
      const result = await runLlmOperationStream("generateQuestion", payload, MOCK_CONFIG);
      return { type: "questionOk", question: normalizeQuestionResult(result) };
    }
    case "updatingIntent": {
      const payload = {
        originalIdea: state.originalIdea!,
        intent: state.intent!,
        understanding: state.understanding,
        gaps: state.gapAssessment!,
        history: state.history,
        question: state.currentQuestion!,
        answer: state.pendingAnswer!,
      };
      log.push({ operation: "updateIntent", payload });
      const result = await runLlmOperationStream("updateIntent", payload, MOCK_CONFIG);
      const normalized = normalizeAnalysisResult(result);
      return { type: "updateOk", ...normalized, cap: 12 };
    }
    case "compiling": {
      const payload = {
        intent: state.intent!,
        understanding: state.understanding,
        history: state.history,
        gaps: state.gapAssessment ?? undefined,
        originalIdea: state.originalIdea,
      };
      log.push({ operation: "compileArtifact", payload });
      const result = await runLlmOperationStream("compileArtifact", payload, MOCK_CONFIG);
      const artifact = normalizeArtifactResult(result);
      return { type: "compileOk", artifact, markdown: renderArtifact(artifact) };
    }
    default:
      throw new Error(`Unexpected phase: ${state.phase}`);
  }
}

describe("back — mock end-to-end", () => {
  it("Back is locally instant (zero LLM); the revision replays through the normal loop to done", async () => {
    const log: LoggedOperation[] = [];
    const step = async (state: SessionState): Promise<SessionState> =>
      sessionReducer(state, await drivePhase(state, log));

    let state = sessionReducer(emptySession(), { type: "start", idea: IDEA });
    state = await step(state); // analyzeIdea
    state = await step(state); // generateQuestion → Q1
    expect(state.phase).toBe("waitingForUser");
    const question1 = state.currentQuestion!;
    const intentAtQ1 = state.intent;
    const understandingAtQ1 = state.understanding;
    const gapsAtQ1 = state.gapAssessment;

    // Answer Q1, land on Q2.
    state = sessionReducer(state, {
      type: "answer",
      answer: optionAnswer(question1.options[0].id, question1.options[0].label),
    });
    state = await step(state); // updateIntent (A1)
    state = await step(state); // generateQuestion → Q2
    expect(state.phase).toBe("waitingForUser");
    expect(state.history).toHaveLength(1);

    // BACK: purely local — phase, attempt and the operation log stay put.
    const attemptBefore = state.attempt;
    const logAtBack = log.length;
    state = sessionReducer(state, { type: "back" });
    expect(state.phase).toBe("waitingForUser");
    expect(state.attempt).toBe(attemptBefore);
    expect(log.length).toBe(logAtBack); // zero LLM calls
    expect(state.currentQuestion?.id).toBe(question1.id);
    expect(state.history).toEqual([]);
    expect(state.checkpoints).toEqual([]);
    expect(state.intent).toEqual(intentAtQ1);
    expect(state.understanding).toEqual(understandingAtQ1);
    expect(state.gapAssessment).toEqual(gapsAtQ1);
    expect(state.revisingAnswer?.optionLabel).toBe(question1.options[0].label);

    // Submit the replacement answer: exactly ONE updateIntent, built from the
    // restored pre-answer context with the truncated (empty) history.
    state = sessionReducer(state, {
      type: "answer",
      answer: { kind: "custom", text: REVISED_ANSWER },
    });
    expect(state.phase).toBe("updatingIntent");
    state = await step(state);
    const revisionEntry = log[log.length - 1];
    expect(log.length).toBe(logAtBack + 1);
    expect(revisionEntry.operation).toBe("updateIntent");
    const revisionPayload = revisionEntry.payload as {
      history: unknown[];
      intent: unknown;
      question: { id: string };
    };
    expect(revisionPayload.history).toEqual([]);
    expect(revisionPayload.intent).toEqual(intentAtQ1);
    expect(revisionPayload.question.id).toBe(question1.id);

    // A fresh downstream path regenerates, is answered, and compiles to done.
    state = await step(state); // generateQuestion → fresh Q2
    expect(state.phase).toBe("waitingForUser");
    const question2 = state.currentQuestion!;
    expect(question2.id).not.toBe(question1.id);
    state = sessionReducer(state, {
      type: "answer",
      answer: optionAnswer(question2.options[0].id, question2.options[0].label),
    });
    state = await step(state); // updateIntent (A2) → compile
    state = await step(state); // compileArtifact → done
    expect(state.phase).toBe("done");

    // Exactly two answers in history — the discarded original choice appears
    // nowhere, and both frontier decisions were resolved by user-confirmed
    // answers.
    expect(state.history).toHaveLength(2);
    expect(state.history[0].questionId).toBe(question1.id);
    expect(state.history[0].answer.kind).toBe("custom");
    expect(state.history[0].answer.text).toBe(REVISED_ANSWER);
    expect(JSON.stringify(state.history)).not.toContain(question1.options[0].label);
    expect(state.intent?.decisions).toHaveLength(2);
    expect(state.understanding?.decisionFrontier).toHaveLength(0);
    expect(state.artifactMarkdown).toContain(REVISED_ANSWER);
    expect(state.artifactMarkdown).toContain("## Decisions (user-confirmed)");
  });
});

// ---------------------------------------------------------------------------
// UI: Back visibility and previous-answer preselection (no technical JSON in
// the normal UI — the checkpoint stack is never rendered).
// ---------------------------------------------------------------------------

function renderClarification(props: Partial<Parameters<typeof ClarificationView>[0]> = {}) {
  const base: Parameters<typeof ClarificationView>[0] = {
    question: makeQuestion("q2", "Search"),
    questionNumber: 2,
    reshuffleCount: 0,
    previousAnswer: null,
    canBack: false,
    onSelectOption: () => {},
    onSubmitCustom: () => {},
    onReshuffle: () => {},
    onBack: () => {},
    onFinish: () => {},
    onStartOver: () => {},
  };
  return renderToStaticMarkup(createElement(ClarificationView, { ...base, ...props }));
}

describe("ClarificationView — Back control and preselection", () => {
  it("hides Back on the first question and shows it once a prior turn is revisable", () => {
    expect(renderClarification({ canBack: false })).not.toContain("← Back");
    const html = renderClarification({ canBack: true, previousAnswer: optionAnswer("q2-a", "Search") });
    expect(html).toContain("← Back");
    expect(html).toContain("Revising");
    expect(html).toContain("Previous answer");
  });

  it("badges the matching previous option and keeps Reshuffle/Done/Start over intact", () => {
    const html = renderClarification({ canBack: true, previousAnswer: optionAnswer("q2-b", "Other (q2)") });
    expect(html).toContain("Previous answer");
    expect(html).toContain("Reshuffle");
    expect(html).toContain("Done — compile now");
    expect(html).toContain("Start over");
    // The badge marks the card whose label matches the previous answer: it is
    // the only prev-badge in the markup and precedes the matched label.
    const badgePos = html.indexOf("prev-badge");
    const matchedLabelPos = html.lastIndexOf("Other (q2)");
    expect(badgePos).toBeGreaterThan(-1);
    expect(badgePos).toBeLessThan(matchedLabelPos);
  });

  it("shows a custom previous answer as a note (no option badge) and truncates long text", () => {
    const longText = "x".repeat(300);
    const html = renderClarification({
      canBack: true,
      previousAnswer: { kind: "custom", text: longText },
    });
    expect(html).toContain("Revising");
    expect(html).not.toContain("Previous answer");
    expect(html).toContain("…");
    expect(html).not.toContain("x".repeat(200));
  });
});
