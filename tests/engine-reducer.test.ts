import { describe, expect, it } from "vitest";
import { decideNextAfterGaps, sessionReducer } from "@/lib/engine/reducer";
import { MAX_QUESTIONS } from "@/lib/constants";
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
};

const artifact: AgentReadyArtifact = {
  schemaVersion: "2",
  objective: "Goal",
  context: "",
  requirements: [],
  constraints: [],
  acceptanceCriteria: [],
  deliverables: [],
  decisions: [],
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

  it("enforces the hard safety cap of MAX_QUESTIONS regardless of gaps (G1)", () => {
    expect(decideNextAfterGaps(gapsOpen, MAX_QUESTIONS)).toBe("compile");
    expect(decideNextAfterGaps(gapsOpen, MAX_QUESTIONS + 1)).toBe("compile");
    expect(decideNextAfterGaps(gapsOpen, MAX_QUESTIONS - 1)).toBe("ask");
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
        answer: { kind: "option", text: "Organize — Categorize.", optionLabel: "Organize" },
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
  it("cannot exceed MAX_QUESTIONS questions even when the model keeps finding critical gaps", () => {
    let state = run(startedSession(), [
      { type: "analysisOk", intent: { ...emptyIntent() } as never, gaps: gapsOpen },
    ]);

    for (let i = 0; i < MAX_QUESTIONS; i++) {
      state = run(state, [{ type: "questionOk", question: { ...question, id: `q-${i}` } }]);
      expect(state.phase).toBe("waitingForUser");
      state = run(state, [{ type: "answer", answer: { kind: "custom", text: `answer ${i}` } }]);
      expect(state.phase).toBe("updatingIntent");
      state = run(state, [
        {
          type: "updateOk",
          intent: state.intent ?? ({ ...emptyIntent() } as never),
          gaps: gapsOpen,
        },
      ]);
      // The engine may only ask another question while under the safety cap.
      if (i < MAX_QUESTIONS - 1) expect(state.phase).toBe("questionGenerating");
    }

    expect(state.history).toHaveLength(MAX_QUESTIONS);
    expect(state.phase).toBe("compiling");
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
