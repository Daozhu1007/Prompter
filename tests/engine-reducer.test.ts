import { describe, expect, it } from "vitest";
import {
  decideNextAfterGaps,
  decideNextAfterUpdate,
  intentHasDelta,
  prepareRestore,
  RESTORE_RESUME_NOTICE,
  sessionReducer,
} from "@/lib/engine/reducer";
import {
  DEFAULT_QUESTION_CAP,
  STALL_BREAKER_ROUNDS,
  STALL_NOTICE,
  UNLIMITED_THERMAL_CEILING,
  type QuestionCap,
} from "@/lib/constants";
import { emptyIntent } from "@/lib/schemas";
import { emptySession } from "@/lib/types";
import type { AgentReadyArtifact, ClarificationQuestion, GapAssessment, SessionState } from "@/lib/schemas";

const gapsOpen: GapAssessment = {
  sufficientlyClear: false,
  remainingGaps: ["Objective?", "Platform?", "Persistence?"],
  remainingCriticalDimensions: ["goal", "audience-environment", "key-behaviors"],
};

// Gaps remain, but every one of them is non-critical (an Expert Default can
// cover it) — completeness-driven termination must compile (D2).
const gapsOnlyNonCritical: GapAssessment = {
  sufficientlyClear: false,
  remainingGaps: ["Nice-to-have color scheme?"],
  remainingCriticalDimensions: [],
};

const gapsCriticalRemain: GapAssessment = {
  sufficientlyClear: false,
  remainingGaps: ["Objective?", "Platform?"],
  remainingCriticalDimensions: ["goal"],
};

const gapsClear: GapAssessment = { sufficientlyClear: true, remainingGaps: [] };

const question: ClarificationQuestion = {
  id: "q1",
  question: "What matters most?",
  options: [
    { id: "a", label: "Organize", description: "Categorize." },
    { id: "b", label: "Search", description: "Find fast." },
  ],
  recommendedOptionId: "a",
  // AUQ-1: valid whenever a frontier exists — every d1-bearing fixture in
  // this file keeps "d1" as its frontier candidate.
  addressesDecision: "d1",
};

const artifact: AgentReadyArtifact = {
  schemaVersion: "3",
  objective: "Goal",
  context: "",
  requirements: [],
  constraints: [],
  acceptanceCriteria: [],
  deliverables: [],
  decisions: [],
  prompterInterpretation: "A provisional interpretation of the goal.",
  executionStrategy: ["Inspect the task evidence first.", "Verify the completed result."],
  expertDefaults: [],
  unresolvedItems: [],
};

function run(state: SessionState, actions: Parameters<typeof sessionReducer>[1][]): SessionState {
  return actions.reduce(sessionReducer, state);
}

function startedSession(): SessionState {
  return run(emptySession(), [{ type: "start", idea: "  A vague idea  " }]);
}

describe("gap decision (completeness-driven termination, D2)", () => {
  it("compiles when sufficiently clear", () => {
    expect(decideNextAfterGaps(gapsClear, 0)).toBe("compile");
  });

  it("compiles when no gaps remain even if not marked clear", () => {
    expect(decideNextAfterGaps({ sufficientlyClear: false, remainingGaps: [] }, 0)).toBe("compile");
  });

  it("asks when material gaps remain", () => {
    expect(decideNextAfterGaps(gapsOpen, 0)).toBe("ask");
  });

  it("compiles below the cap when no critical dimensions remain (D2)", () => {
    expect(decideNextAfterGaps(gapsOnlyNonCritical, 0)).toBe("compile");
    expect(decideNextAfterGaps(gapsOnlyNonCritical, 11)).toBe("compile");
  });

  it("continues asking while critical dimensions remain below the cap", () => {
    expect(decideNextAfterGaps(gapsCriticalRemain, 0)).toBe("ask");
    expect(decideNextAfterGaps(gapsCriticalRemain, 11)).toBe("ask");
  });

  it("treats an absent remainingCriticalDimensions as open (never compiles early)", () => {
    // A model that does not emit the new field must fall back to the old
    // remainingGaps behavior, not be misread as "nothing critical".
    expect(
      decideNextAfterGaps({ sufficientlyClear: false, remainingGaps: ["Objective?"] }, 0),
    ).toBe("ask");
  });

  it("enforces the configured cap regardless of gaps (G1/C1)", () => {
    expect(decideNextAfterGaps(gapsOpen, DEFAULT_QUESTION_CAP, DEFAULT_QUESTION_CAP)).toBe("compile");
    expect(decideNextAfterGaps(gapsOpen, DEFAULT_QUESTION_CAP + 1, DEFAULT_QUESTION_CAP)).toBe("compile");
    expect(decideNextAfterGaps(gapsOpen, DEFAULT_QUESTION_CAP - 1, DEFAULT_QUESTION_CAP)).toBe("ask");
    expect(decideNextAfterGaps(gapsOpen, 5, 5)).toBe("compile");
    expect(decideNextAfterGaps(gapsOpen, 4, 5)).toBe("ask");
  });

  it("skips the count cap entirely in Unlimited mode (C2)", () => {
    expect(decideNextAfterGaps(gapsOpen, 100, "unlimited")).toBe("ask");
    // Completeness rules still terminate in Unlimited mode.
    expect(decideNextAfterGaps(gapsClear, 100, "unlimited")).toBe("compile");
    expect(decideNextAfterGaps(gapsOnlyNonCritical, 100, "unlimited")).toBe("compile");
  });
});

describe("happy path", () => {
  it("start → analyzing with a trimmed idea", () => {
    const state = startedSession();
    expect(state.phase).toBe("analyzing");
    expect(state.originalIdea).toBe("A vague idea");
  });

  it("analysis with open gaps moves to question generation, then waits for the user", () => {
    let state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent(), goal: "Goal" } as never, gaps: gapsOpen },
      { type: "questionOk", question },
    ]);
    expect(state.phase).toBe("waitingForUser");
    expect(state.currentQuestion?.id).toBe("q1");
  });

  it("a fully clear analysis compiles immediately (stop early)", () => {
    const state = run(startedSession(), [
      {
        type: "analysisOk",
        intent: { ...emptyIntent(), goal: "Precise task" } as never,
        gaps: gapsClear,
      },
    ]);
    expect(state.phase).toBe("compiling");
  });

  it("an analysis with only non-critical gaps compiles instead of asking (D2)", () => {
    const state = run(startedSession(), [
      {
        type: "analysisOk",
        intent: { ...emptyIntent(), goal: "Precise task" } as never,
        gaps: gapsOnlyNonCritical,
      },
    ]);
    expect(state.phase).toBe("compiling");
  });

  it("option answer updates intent, records history, and loops back to a question", () => {
    const intent = { ...emptyIntent(), goal: "Goal" } as never;
    let state = run(startedSession(), [
      { type: "analysisOk", intent, gaps: gapsOpen },
      { type: "questionOk", question },
      {
        type: "answer",
        answer: { kind: "option", text: "Organize — Categorize.", optionLabel: "Organize", selectedOptionId: "a" },
      },
      { type: "updateOk", intent: { ...emptyIntent(), goal: "Organize" } as never, gaps: gapsOpen },
    ]);
    expect(state.phase).toBe("questionGenerating");
    expect(state.history).toHaveLength(1);
    expect(state.history[0].questionText).toBe("What matters most?");
    expect(state.history[0].answer.optionLabel).toBe("Organize");
    expect(state.currentQuestion).toBeNull();
    state = run(state, [{ type: "questionOk", question: { ...question, id: "q2" } }]);
    expect(state.phase).toBe("waitingForUser");
  });

  it("custom free-form answers go through the same pipeline", () => {
    const state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent() } as never, gaps: gapsOpen },
      { type: "questionOk", question },
      { type: "answer", answer: { kind: "custom", text: "Something entirely different" } },
    ]);
    expect(state.phase).toBe("updatingIntent");
    expect(state.pendingAnswer?.kind).toBe("custom");
    expect(state.pendingAnswer?.text).toBe("Something entirely different");
  });

  it("compiles and finishes when the update clears all gaps", () => {
    let state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent() } as never, gaps: gapsOpen },
      { type: "questionOk", question },
      { type: "answer", answer: { kind: "custom", text: "final answer" } },
      { type: "updateOk", intent: { ...emptyIntent(), goal: "Goal" } as never, gaps: gapsClear },
      { type: "compileOk", artifact, markdown: "# Goal\n" },
    ]);
    expect(state.phase).toBe("done");
    expect(state.artifact?.objective).toBe("Goal");
    expect(state.artifactMarkdown).toContain("# Goal");
    void state;
  });
});

describe("hard safety cap (G1, D2)", () => {
  it("cannot exceed the default cap of 12 questions even when the model keeps finding critical gaps", () => {
    let state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent() } as never, gaps: gapsOpen },
    ]);

    for (let i = 0; i < DEFAULT_QUESTION_CAP; i++) {
      state = run(state, [{ type: "questionOk", question: { ...question, id: `q-${i}` } }]);
      expect(state.phase).toBe("waitingForUser");
      state = run(state, [{ type: "answer", answer: { kind: "custom", text: `answer ${i}` } }]);
      expect(state.phase).toBe("updatingIntent");
      // Distinct intents each round: this test exercises the CAP, not the
      // stall breaker (identical intents would trigger it after two rounds).
      state = run(state, [
        {
          type: "updateOk",
          intent: { ...emptyIntent(), goal: `Goal after round ${i}` } as never,
          gaps: gapsOpen,
        },
      ]);
      // The engine may only ask another question while under the safety cap.
      if (i < DEFAULT_QUESTION_CAP - 1) expect(state.phase).toBe("questionGenerating");
    }

    expect(state.history).toHaveLength(DEFAULT_QUESTION_CAP);
    expect(state.phase).toBe("compiling");
  });

  it("enforces a user-chosen lower cap (C1): compiles at 5 with cap 5", () => {
    let state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent() } as never, gaps: gapsOpen, cap: 5 },
    ]);

    for (let i = 0; i < 5; i++) {
      state = run(state, [{ type: "questionOk", question: { ...question, id: `q-${i}` } }]);
      state = run(state, [{ type: "answer", answer: { kind: "custom", text: `answer ${i}` } }]);
      // Distinct intents each round so the stall breaker stays out of the way.
      state = run(state, [
        {
          type: "updateOk",
          intent: { ...emptyIntent(), goal: `Goal after round ${i}` } as never,
          gaps: gapsOpen,
          cap: 5,
        },
      ]);
      if (i < 4) expect(state.phase).toBe("questionGenerating");
    }

    expect(state.history).toHaveLength(5);
    expect(state.phase).toBe("compiling");
    expect(state.notice).toBeNull(); // cap compiles are silent; only breakers notify
  });

  it("the configured cap applies to restored (rehydrated) sessions", () => {
    const persisted: SessionState = {
      ...emptySession(),
      phase: "waitingForUser",
      attempt: 9,
      originalIdea: "Restored idea",
      intent: { ...emptyIntent(), goal: "Goal" } as never,
      currentQuestion: question,
      history: [
        {
          questionId: "q0",
          questionText: "Earlier?",
          answer: { kind: "custom", text: "a" },
          answeredAt: "2026-09-01T00:00:00.000Z",
        },
      ],
      gapAssessment: gapsOpen,
    };
    // 4 more answers bring the restored session to 5 answered questions.
    let state = run(emptySession(), [{ type: "rehydrate", state: persisted }]);
    for (let i = 0; i < 4; i++) {
      state = run(state, [{ type: "questionOk", question: { ...question, id: `q-r${i}` } }]);
      state = run(state, [{ type: "answer", answer: { kind: "custom", text: `answer ${i}` } }]);
      state = run(state, [
        {
          type: "updateOk",
          intent: { ...emptyIntent(), goal: `Goal ${i}` } as never,
          gaps: gapsOpen,
          cap: 5,
        },
      ]);
    }
    expect(state.history).toHaveLength(5);
    expect(state.phase).toBe("compiling");
  });
});

describe("stall breaker (C3)", () => {
  function updateAction(
    intentGoal: string,
    gaps: GapAssessment = gapsOpen,
    cap: QuestionCap = DEFAULT_QUESTION_CAP,
  ) {
    return {
      type: "updateOk" as const,
      intent: { ...emptyIntent(), goal: intentGoal } as never,
      gaps,
      cap,
    };
  }

  it("compiles with a visible notice after two consecutive no-delta rounds", () => {
    // Every round re-states the same goal → no meaningful intent delta.
    let state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent(), goal: "Same goal" } as never, gaps: gapsOpen },
      { type: "questionOk", question },
      { type: "answer", answer: { kind: "custom", text: "answer 1" } },
      updateAction("Same goal"),
    ]);
    expect(state.phase).toBe("questionGenerating"); // one no-delta round only warns via the streak
    expect(state.notice).toBeNull();
    expect(state.noDeltaStreak).toBe(1);

    state = run(state, [
      { type: "questionOk", question: { ...question, id: "q2" } },
      { type: "answer", answer: { kind: "custom", text: "answer 2" } },
      updateAction("Same goal"),
    ]);
    expect(state.phase).toBe("compiling");
    expect(state.notice).toBe(STALL_NOTICE);
  });

  it("a delta round resets the streak", () => {
    let state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent(), goal: "Same goal" } as never, gaps: gapsOpen },
      { type: "questionOk", question },
      { type: "answer", answer: { kind: "custom", text: "answer 1" } },
      updateAction("Same goal"), // no delta vs the analysis intent → streak 1
      { type: "questionOk", question: { ...question, id: "q2" } },
      { type: "answer", answer: { kind: "custom", text: "answer 2" } },
      updateAction("A different goal"), // delta → streak reset to 0
      { type: "questionOk", question: { ...question, id: "q3" } },
      { type: "answer", answer: { kind: "custom", text: "answer 3" } },
      updateAction("A different goal"), // no delta vs round 2 → streak 1 again, not 2
    ]);
    expect(state.phase).toBe("questionGenerating");
    expect(state.noDeltaStreak).toBe(1);
    expect(state.notice).toBeNull();
  });

  it("never fires when no critical dimensions are claimed", () => {
    let state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent(), goal: "Same goal" } as never, gaps: gapsOnlyNonCritical },
      { type: "questionOk", question },
      { type: "answer", answer: { kind: "custom", text: "answer 1" } },
      updateAction("Same goal", gapsOnlyNonCritical),
      { type: "questionOk", question: { ...question, id: "q2" } },
      { type: "answer", answer: { kind: "custom", text: "answer 2" } },
      updateAction("Same goal", gapsOnlyNonCritical),
    ]);
    // Compiles via the completeness rules (no critical dims), not the breaker.
    expect(state.phase).toBe("compiling");
    expect(state.notice).toBeNull();
  });

  it("never fires when the model does not emit remainingCriticalDimensions", () => {
    const gapsNoField: GapAssessment = { sufficientlyClear: false, remainingGaps: ["Objective?"] };
    let state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent(), goal: "Same goal" } as never, gaps: gapsNoField },
      { type: "questionOk", question },
      { type: "answer", answer: { kind: "custom", text: "a1" } },
      updateAction("Same goal", gapsNoField),
      { type: "questionOk", question: { ...question, id: "q2" } },
      { type: "answer", answer: { kind: "custom", text: "a2" } },
      updateAction("Same goal", gapsNoField),
    ]);
    expect(state.phase).toBe("questionGenerating");
    expect(state.notice).toBeNull();
    void state;
  });

  it("decideNextAfterUpdate is directly unit-testable and deterministic", () => {
    const options = {
      intentBefore: { ...emptyIntent(), goal: "G" } as never,
      intentAfter: { ...emptyIntent(), goal: "G" } as never,
      gaps: gapsOpen,
      answeredCount: 3,
      cap: DEFAULT_QUESTION_CAP as QuestionCap,
      noDeltaStreak: STALL_BREAKER_ROUNDS - 1,
    };
    expect(decideNextAfterUpdate(options)).toEqual({
      decision: "compile",
      noDeltaStreak: STALL_BREAKER_ROUNDS,
      notice: STALL_NOTICE,
    });
    // A delta at the same streak asks again — the breaker needs both conditions.
    expect(
      decideNextAfterUpdate({
        ...options,
        intentAfter: { ...emptyIntent(), goal: "G2" } as never,
      }),
    ).toEqual({ decision: "ask", noDeltaStreak: 0, notice: null });
  });
});

describe("unlimited thermal ceiling (C3)", () => {
  function deltaUpdateAction(index: number) {
    return {
      type: "updateOk" as const,
      intent: { ...emptyIntent(), goal: `Goal ${index}` } as never,
      gaps: gapsOpen,
      cap: "unlimited" as const,
    };
  }

  it("compiles with a visible notice at 30 answered questions in Unlimited mode", () => {
    let state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent(), goal: "G" } as never, gaps: gapsOpen },
    ]);
    for (let i = 0; i < UNLIMITED_THERMAL_CEILING; i++) {
      state = run(state, [{ type: "questionOk", question: { ...question, id: `q-${i}` } }]);
      state = run(state, [{ type: "answer", answer: { kind: "custom", text: `answer ${i}` } }]);
      state = run(state, [deltaUpdateAction(i)]);
      if (i < UNLIMITED_THERMAL_CEILING - 1) {
        expect(state.phase).toBe("questionGenerating");
        expect(state.notice).toBeNull();
      }
    }
    expect(state.history).toHaveLength(UNLIMITED_THERMAL_CEILING);
    expect(state.phase).toBe("compiling");
    expect(state.notice).toBe(STALL_NOTICE);
  });

  it("Unlimited mode without the ceiling keeps asking via completeness rules", () => {
    const state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent(), goal: "G" } as never, gaps: gapsOpen },
      { type: "questionOk", question },
      { type: "answer", answer: { kind: "custom", text: "a" } },
      { type: "updateOk", intent: { ...emptyIntent(), goal: "G2" } as never, gaps: gapsOpen, cap: "unlimited" },
    ]);
    expect(state.phase).toBe("questionGenerating");
    expect(state.notice).toBeNull();
  });
});

describe("meaningful intent delta (C3 rule)", () => {
  const base = { ...emptyIntent(), goal: "G" } as never;

  it("counts added, removed, and changed list entries as delta", () => {
    expect(intentHasDelta(base, { ...emptyIntent(), goal: "G", requirements: ["New req"] } as never)).toBe(true);
    expect(
      intentHasDelta(
        { ...emptyIntent(), goal: "G", requirements: ["A", "B"] } as never,
        { ...emptyIntent(), goal: "G", requirements: ["A"] } as never,
      ),
    ).toBe(true);
    expect(
      intentHasDelta(
        { ...emptyIntent(), goal: "G", requirements: ["A"] } as never,
        { ...emptyIntent(), goal: "G", requirements: ["B"] } as never,
      ),
    ).toBe(true);
  });

  it("counts scalar changes (goal/context/environment) as delta", () => {
    expect(intentHasDelta(base, { ...emptyIntent(), goal: "G2" } as never)).toBe(true);
    expect(intentHasDelta(base, { ...emptyIntent(), goal: "G", context: "New context" } as never)).toBe(true);
  });

  it("does not count order-only reordering or whitespace-only edits", () => {
    expect(
      intentHasDelta(
        { ...emptyIntent(), goal: "G", requirements: ["A", "B"] } as never,
        { ...emptyIntent(), goal: "G", requirements: ["B", "A"] } as never,
      ),
    ).toBe(false);
    expect(
      intentHasDelta(
        { ...emptyIntent(), goal: "  G  " } as never,
        { ...emptyIntent(), goal: "G" } as never,
      ),
    ).toBe(false);
  });

  it("treats a null before-state (first intent) as a delta", () => {
    expect(intentHasDelta(null, base)).toBe(true);
  });
});

describe("explicit finish (§20)", () => {
  it("Done skips further questions and compiles", () => {
    const state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent() } as never, gaps: gapsOpen },
      { type: "questionOk", question },
      { type: "finish" },
    ]);
    expect(state.phase).toBe("compiling");
    expect(state.currentQuestion).not.toBeNull(); // kept for the record, not re-asked
  });

  it("finish is rejected outside waitingForUser", () => {
    const state = run(startedSession(), [{ type: "finish" }]);
    expect(state.phase).toBe("analyzing");
  });
});

describe("reshuffle (§15)", () => {
  it("requests a new proposal without touching intent or history", () => {
    const intent = { ...emptyIntent(), goal: "Goal" } as never;
    const beforeIntent = JSON.stringify(intent);
    let state = run(startedSession(), [
      { type: "analysisOk", intent, gaps: gapsOpen },
      { type: "questionOk", question },
    ]);
    const beforeQuestion = state.currentQuestion;
    state = run(state, [{ type: "reshuffle" }]);

    expect(state.phase).toBe("questionGenerating");
    expect(state.reshuffleCount).toBe(1);
    expect(JSON.stringify(state.intent)).toBe(beforeIntent);
    expect(state.history).toHaveLength(0);
    expect(state.currentQuestion).toEqual(beforeQuestion); // preserved until a new one arrives

    state = run(state, [{ type: "questionOk", question: { ...question, id: "q-alt" } }]);
    expect(state.currentQuestion?.id).toBe("q-alt");
    expect(JSON.stringify(state.intent)).toBe(beforeIntent);
  });
});

describe("error handling & recovery (§33)", () => {
  it("a failed operation preserves the accumulated state", () => {
    const intent = { ...emptyIntent(), goal: "Goal" } as never;
    const state = run(startedSession(), [
      { type: "analysisOk", intent, gaps: gapsOpen },
      { type: "questionOk", question },
      { type: "answer", answer: { kind: "custom", text: "halfway" } },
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
    expect(state.intent?.goal).toBe("Goal");
    expect(state.currentQuestion?.id).toBe("q1");
    expect(state.pendingAnswer?.text).toBe("halfway");
    expect(state.history).toHaveLength(0);
  });

  it("retry re-enters the failed phase with a fresh attempt", () => {
    let state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent() } as never, gaps: gapsOpen },
      {
        type: "llmFailed",
        operation: "generateQuestion",
        phaseToRetry: "questionGenerating",
        code: "invalid_output",
        message: "bad json",
        retryable: true,
      },
    ]);
    const attemptBefore = state.attempt;
    state = run(state, [{ type: "retry" }]);
    expect(state.phase).toBe("questionGenerating");
    expect(state.attempt).toBe(attemptBefore + 1);
    expect(state.error).toBeNull();
  });

  it("v0.7.1 transparent recovery: an invalid_output failure keeps originalIdea, intent, understanding, history and the pending answer intact", () => {
    const intent = { ...emptyIntent(), goal: "Goal" } as never;
    const understanding = {
      workingTheory: "A working theory.",
      decisionFrontier: [
        { id: "d1", decision: "Which direction?", whyItMatters: "It changes the outcome.", competingDirections: ["A", "B"] },
      ],
    } as never;
    // AUQ-3 no-re-ask: the scripted update resolves d1 and contributes a
    // fresh candidate, so the loop legitimately keeps asking.
    const nextUnderstanding = {
      workingTheory: "The first decision resolved; a second opens.",
      decisionFrontier: [
        { id: "d2", decision: "Which platform?", whyItMatters: "It forks the build.", competingDirections: ["Web", "Desktop"] },
      ],
    } as never;
    let state = run(startedSession(), [
      { type: "analysisOk", intent, understanding, gaps: gapsOpen },
      { type: "questionOk", question },
      { type: "answer", answer: { kind: "option", text: "A — Categorize.", optionLabel: "A", selectedOptionId: "a" } },
      { type: "updateOk", intent, understanding: nextUnderstanding, gaps: gapsOpen, cap: 5 },
    ]);
    expect(state.phase).toBe("questionGenerating");
    expect(state.history).toHaveLength(1);
    const historyBefore = JSON.stringify(state.history);
    const understandingBefore = JSON.stringify(state.understanding);

    state = run(state, [
      {
        type: "llmFailed",
        operation: "generateQuestion",
        phaseToRetry: "questionGenerating",
        code: "invalid_output",
        message: "The model's response could not be parsed into the required structure. You can retry.",
        retryable: true,
      },
    ]);

    expect(state.phase).toBe("error");
    expect(state.error?.code).toBe("invalid_output");
    expect(state.error?.retryable).toBe(true);
    // Everything the user (and the loop) accumulated survives untouched.
    expect(state.originalIdea).toBe("A vague idea");
    expect(state.intent?.goal).toBe("Goal");
    expect(JSON.stringify(state.understanding)).toBe(understandingBefore);
    expect(JSON.stringify(state.history)).toBe(historyBefore);
    expect(state.currentQuestion).toBeNull(); // consumed by the answered round
    expect(state.pendingAnswer).toBeNull(); // recorded into history

    // Retry re-enters the SAME async phase with a fresh attempt — no state loss.
    const attemptBefore = state.attempt;
    state = run(state, [{ type: "retry" }]);
    expect(state.phase).toBe("questionGenerating");
    expect(state.attempt).toBe(attemptBefore + 1);
    expect(state.error).toBeNull();
    expect(state.originalIdea).toBe("A vague idea");
    expect(JSON.stringify(state.history)).toBe(historyBefore);
  });

  it("start over resets to a clean idle session", () => {
    let state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent() } as never, gaps: gapsOpen },
      { type: "llmFailed", operation: "generateQuestion", phaseToRetry: "questionGenerating", code: "x", message: "x", retryable: true },
      { type: "reset" },
    ]);
    expect(state.phase).toBe("idle");
    expect(state.originalIdea).toBeNull();
    expect(state.intent).toBeNull();
    void state;
  });
});

describe("reset as the home escape (start over)", () => {
  it("reset from waitingForUser returns to idle with the question cleared", () => {
    const state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent(), goal: "Goal" } as never, gaps: gapsOpen },
      { type: "questionOk", question },
      { type: "reset" },
    ]);
    expect(state.phase).toBe("idle");
    expect(state.currentQuestion).toBeNull();
    expect(state.pendingAnswer).toBeNull();
    expect(state.history).toHaveLength(0);
    expect(state.originalIdea).toBeNull();
    expect(state.attempt).toBe(0);
  });

  it("reset from a busy phase (updatingIntent) also lands on idle", () => {
    const state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent(), goal: "Goal" } as never, gaps: gapsOpen },
      { type: "questionOk", question },
      { type: "answer", answer: { kind: "custom", text: "halfway" } },
      { type: "reset" },
    ]);
    expect(state.phase).toBe("idle");
    expect(state.currentQuestion).toBeNull();
    expect(state.pendingAnswer).toBeNull();
  });

  it("a fresh start after reset re-enters analyzing with a bumped attempt", () => {
    let state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent(), goal: "Goal" } as never, gaps: gapsOpen },
      { type: "questionOk", question },
      { type: "reset" },
      { type: "start", idea: "A second idea" },
    ]);
    expect(state.phase).toBe("analyzing");
    expect(state.attempt).toBe(1);
    expect(state.originalIdea).toBe("A second idea");
    void state;
  });
});

describe("rehydrate", () => {
  it("restores a persisted waitingForUser state verbatim", () => {
    const persisted: SessionState = {
      ...emptySession(),
      phase: "waitingForUser",
      attempt: 7,
      originalIdea: "Persisted idea",
      currentQuestion: question,
      history: [],
      gapAssessment: gapsOpen,
    };
    const state = run(emptySession(), [{ type: "rehydrate", state: persisted }]);
    expect(state.phase).toBe("waitingForUser");
    expect(state.originalIdea).toBe("Persisted idea");
    expect(state.attempt).toBe(7);
  });
});

describe("prepareRestore — state-machine self-healing (v0.3)", () => {
  it("bumps the attempt of a transient phase so the hook re-dispatches the interrupted call", () => {
    for (const phase of [
      "analyzing",
      "questionGenerating",
      "updatingIntent",
      "compiling",
    ] as const) {
      const restored = prepareRestore({ ...emptySession(), phase, attempt: 4 });
      // Same phase (the machine resumes where it was interrupted), fresh run
      // key (`${epoch}:analyzing:5`) so the effect layer re-runs the call.
      expect(restored.phase).toBe(phase);
      expect(restored.attempt).toBe(5);
    }
  });

  it("a restored transient phase carries the visible resume notice (v0.8.2 no-mystery-restarts)", () => {
    for (const phase of ["analyzing", "questionGenerating", "updatingIntent", "compiling"] as const) {
      const restored = prepareRestore({ ...emptySession(), phase, attempt: 4 });
      expect(restored.notice).toBe(RESTORE_RESUME_NOTICE);
    }
    // Stable phases stay verbatim — no fabricated notice.
    for (const phase of ["idle", "waitingForUser", "done", "error"] as const) {
      const restored = prepareRestore({ ...emptySession(), phase, attempt: 4 });
      expect(restored.notice).toBeNull();
    }
  });

  it("restores stable phases verbatim — no LLM call is re-triggered", () => {
    for (const phase of ["idle", "waitingForUser", "done", "error"] as const) {
      const restored = prepareRestore({ ...emptySession(), phase, attempt: 4 });
      expect(restored.phase).toBe(phase);
      expect(restored.attempt).toBe(4);
    }
  });

  it("a restored transient session keeps its accumulated context for the retry", () => {
    const interrupted: SessionState = {
      ...emptySession(),
      phase: "updatingIntent",
      attempt: 6,
      originalIdea: "Interrupted idea",
      intent: { ...emptyIntent(), goal: "Goal so far" },
      currentQuestion: question,
      pendingAnswer: { kind: "custom", text: "halfway answer" },
      history: [],
      gapAssessment: gapsOpen,
    };
    const restored = prepareRestore(interrupted);
    expect(restored.intent?.goal).toBe("Goal so far");
    expect(restored.currentQuestion?.id).toBe("q1");
    expect(restored.pendingAnswer?.text).toBe("halfway answer");
    // Feeding the restored state through rehydrate mounts it unchanged…
    const mounted = run(emptySession(), [{ type: "rehydrate", state: restored }]);
    expect(mounted.phase).toBe("updatingIntent");
    expect(mounted.attempt).toBe(7);
  });
});

describe("recompile (§22 regenerate/compile again, M2)", () => {
  function doneState(): SessionState {
    return run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent(), goal: "Goal" } as never, gaps: gapsClear },
      { type: "compileOk", artifact, markdown: "# Old artifact\n" },
    ]);
  }

  it("from done, recompile re-enters compiling with the intent untouched", () => {
    const state = doneState();
    const next = run(state, [{ type: "recompile" }]);
    expect(next.phase).toBe("compiling");
    expect(next.attempt).toBe(state.attempt + 1); // fresh run key for the effect layer
    expect(next.error).toBeNull();
    expect(next.intent?.goal).toBe("Goal"); // no intent mutation
    expect(next.gapAssessment).toBe(state.gapAssessment);
    expect(next.originalIdea).toBe(state.originalIdea);
    // The stale artifact stays visible until the fresh compile lands.
    expect(next.artifact?.objective).toBe("Goal");
  });

  it("a fresh compileOk after recompile lands back in done with the new artifact", () => {
    const fresh: AgentReadyArtifact = { ...artifact, objective: "Fresh artifact" };
    const state = run(doneState(), [
      { type: "recompile" },
      { type: "compileOk", artifact: fresh, markdown: "# Fresh artifact\n" },
    ]);
    expect(state.phase).toBe("done");
    expect(state.artifact?.objective).toBe("Fresh artifact");
    expect(state.artifactMarkdown).toContain("# Fresh artifact");
  });

  it("recompile is a no-op outside done", () => {
    for (const state of [
      emptySession(),
      startedSession(),
      run(startedSession(), [{ type: "analysisOk", intent: { ...emptyIntent() } as never, gaps: gapsOpen }]),
    ]) {
      expect(run(state, [{ type: "recompile" }])).toBe(state);
    }
  });

  it("recompile without an intent is a no-op (defensive guard)", () => {
    const state: SessionState = { ...emptySession(), phase: "done", intent: null };
    expect(run(state, [{ type: "recompile" }])).toBe(state);
  });
});
