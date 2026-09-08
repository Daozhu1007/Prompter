import { describe, expect, it } from "vitest";
import {
  answerIntegrityProblem,
  questionBindingProblem,
  sessionReducer,
  type SessionAction,
} from "@/lib/engine/reducer";
import { INTENT_UPDATE_SYSTEM, buildIntentUpdatePrompt } from "@/lib/llm/prompts/intent-update";
import {
  answerRecordSchema,
  committedDecisions,
  emptyIntent,
  sessionSchema,
} from "@/lib/schemas";
import type {
  ClarificationQuestion,
  GapAssessment,
  UnderstandingState,
  UserAnswer,
} from "@/lib/schemas";
import { emptySession } from "@/lib/types";
import type { SessionState } from "@/lib/types";

/*
 * AUQ-1 First-Class Decision Commit — decision identity must survive the
 * whole chain frontier → question → answer → committed record, and a commit
 * may exist only after updateIntent succeeded (updateOk). The engine owns
 * every identity field; the LLM can never supply or alter them.
 */

const gapsOpen: GapAssessment = {
  sufficientlyClear: false,
  remainingGaps: ["Direction?"],
  remainingCriticalDimensions: ["goal"],
};

const understanding: UnderstandingState = {
  workingTheory: "A provisional working theory.",
  decisionFrontier: [
    {
      id: "d1",
      decision: "Which direction?",
      whyItMatters: "It changes the outcome.",
      competingDirections: ["A", "B"],
    },
    {
      id: "d2",
      decision: "Which scope?",
      whyItMatters: "It changes the effort.",
      competingDirections: ["Narrow", "Wide"],
    },
  ],
};

function makeQuestion(overrides: Partial<ClarificationQuestion> = {}): ClarificationQuestion {
  return {
    id: "q1",
    question: "Which direction should the work take?",
    options: [
      { id: "opt-1", label: "Go A", description: "First direction." },
      { id: "opt-2", label: "Go B", description: "Second direction." },
    ],
    recommendedOptionId: "opt-1",
    addressesDecision: "d1",
    ...overrides,
  };
}

function run(state: SessionState, actions: SessionAction[]): SessionState {
  return actions.reduce(sessionReducer, state);
}

function optionAnswer(id: string, label: string): UserAnswer {
  return {
    kind: "option",
    text: `${label} — First direction.`,
    optionLabel: label,
    selectedOptionId: id,
  };
}

function sessionWaitingOnQuestion(question: ClarificationQuestion = makeQuestion()): SessionState {
  return run(emptySession(), [
    { type: "start", idea: "A vague idea" },
    {
      type: "analysisOk",
      intent: { ...emptyIntent(), goal: "Goal" } as never,
      understanding,
      gaps: gapsOpen,
    },
    { type: "questionOk", question },
  ]);
}

function invalidQuestionError(state: SessionState): SessionState["error"] {
  expect(state.phase).toBe("error");
  expect(state.error?.code).toBe("invalid_question");
  expect(state.error?.retryable).toBe(true);
  return state.error;
}

// ---------------------------------------------------------------------------
// Identity — question → decision binding
// ---------------------------------------------------------------------------

describe("identity — a question must bind a current frontier decision", () => {
  it("accepts a question bound to a live frontier candidate", () => {
    const state = sessionWaitingOnQuestion();
    expect(state.phase).toBe("waitingForUser");
    expect(state.currentQuestion?.addressesDecision).toBe("d1");
    expect(state.error).toBeNull();
  });

  it("rejects an unbound question while a frontier exists — it never reaches the UI", () => {
    const state = run(emptySession(), [
      { type: "start", idea: "A vague idea" },
      {
        type: "analysisOk",
        intent: { ...emptyIntent(), goal: "Goal" } as never,
        understanding,
        gaps: gapsOpen,
      },
      { type: "questionOk", question: makeQuestion({ addressesDecision: undefined }) },
    ]);
    invalidQuestionError(state);
    expect(state.currentQuestion).toBeNull();
    expect(state.error?.message).toContain("no addressesDecision binding");
  });

  it("rejects a nonexistent decision target", () => {
    const problem = questionBindingProblem(makeQuestion({ addressesDecision: "d-ghost" }), {
      understanding,
      reshufflingFrom: null,
    });
    expect(problem).toContain("not in the current decision frontier");

    const rejected = run(emptySession(), [
      { type: "start", idea: "A vague idea" },
      {
        type: "analysisOk",
        intent: { ...emptyIntent(), goal: "Goal" } as never,
        understanding,
        gaps: gapsOpen,
      },
      { type: "questionOk", question: makeQuestion({ addressesDecision: "d-ghost" }) },
    ]);
    invalidQuestionError(rejected);
    expect(rejected.currentQuestion).toBeNull();
  });

  it("rejects duplicate option ids — selectedOptionId must stay unambiguous", () => {
    const problem = questionBindingProblem(
      makeQuestion({
        options: [
          { id: "opt-1", label: "Go A" },
          { id: "opt-1", label: "Go A again" },
        ],
      }),
      { understanding, reshufflingFrom: null },
    );
    expect(problem).toBe("duplicate option ids");
  });

  it("legacy sessions without a frontier still accept unbound questions", () => {
    const state = run(emptySession(), [
      { type: "start", idea: "A vague idea" },
      {
        type: "analysisOk",
        intent: { ...emptyIntent(), goal: "Goal" } as never,
        gaps: gapsOpen,
      },
      { type: "questionOk", question: makeQuestion({ addressesDecision: undefined }) },
    ]);
    expect(state.phase).toBe("waitingForUser");
  });
});

// ---------------------------------------------------------------------------
// Identity — option id preservation
// ---------------------------------------------------------------------------

describe("identity — selectedOptionId", () => {
  it("is preserved from the click through the pending answer", () => {
    let state = sessionWaitingOnQuestion();
    state = run(state, [{ type: "answer", answer: optionAnswer("opt-2", "Go B") }]);
    expect(state.phase).toBe("updatingIntent");
    expect(state.pendingAnswer?.selectedOptionId).toBe("opt-2");
  });

  it("survives an LLM failure + retry (identity is never lost while pending)", () => {
    let state = run(sessionWaitingOnQuestion(), [
      { type: "answer", answer: optionAnswer("opt-2", "Go B") },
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
    expect(state.pendingAnswer?.selectedOptionId).toBe("opt-2");

    state = run(state, [{ type: "retry" }]);
    expect(state.phase).toBe("updatingIntent");
    expect(state.pendingAnswer?.selectedOptionId).toBe("opt-2");
  });

  it("a foreign id is a hard rejection — no strip-and-continue, no silent conversion", () => {
    const problem = answerIntegrityProblem(optionAnswer("opt-9", "Go Z"), makeQuestion());
    expect(problem).toContain('selectedOptionId "opt-9"');
    expect(problem).toContain("not one of the current question's options");
  });
});

// ---------------------------------------------------------------------------
// AUQ-1.1 — option integrity: only verifiable answers enter updatingIntent
// ---------------------------------------------------------------------------

describe("AUQ-1.1 option integrity", () => {
  it("accepts an option answer whose id belongs to the current question", () => {
    expect(answerIntegrityProblem(optionAnswer("opt-1", "Go A"), makeQuestion())).toBeNull();
    let state = run(sessionWaitingOnQuestion(), [
      { type: "answer", answer: optionAnswer("opt-2", "Go B") },
    ]);
    expect(state.phase).toBe("updatingIntent");
    expect(state.pendingAnswer?.selectedOptionId).toBe("opt-2");
  });

  it("rejects a stale/foreign selectedOptionId — it never enters updatingIntent", () => {
    let state = run(sessionWaitingOnQuestion(), [
      { type: "answer", answer: optionAnswer("opt-9", "Go Z") },
    ]);
    expect(state.phase).toBe("error");
    expect(state.error?.code).toBe("invalid_answer");
    expect(state.error?.retryable).toBe(true);
    expect(state.error?.phaseToRetry).toBe("waitingForUser");
    expect(state.pendingAnswer).toBeNull();
    // Nothing is consumed: the question stays up, retry returns to it.
    expect(state.currentQuestion?.id).toBe("q1");
    state = run(state, [{ type: "retry" }]);
    expect(state.phase).toBe("waitingForUser");
    expect(state.error).toBeNull();
    expect(state.currentQuestion?.id).toBe("q1");
    // And a valid answer is still accepted afterwards.
    state = run(state, [{ type: "answer", answer: optionAnswer("opt-1", "Go A") }]);
    expect(state.phase).toBe("updatingIntent");
  });

  it("rejects an option answer without any selectedOptionId — existence is mandatory", () => {
    const problem = answerIntegrityProblem(
      { kind: "option", text: "Go A — First direction.", optionLabel: "Go A" },
      makeQuestion(),
    );
    expect(problem).toContain("require the selectedOptionId");

    const state = run(sessionWaitingOnQuestion(), [
      { type: "answer", answer: { kind: "option", text: "Go A", optionLabel: "Go A" } },
    ]);
    expect(state.phase).toBe("error");
    expect(state.error?.code).toBe("invalid_answer");
    expect(state.pendingAnswer).toBeNull();
  });

  it("rejects a custom answer carrying a selectedOptionId — the shapes stay disjoint", () => {
    const problem = answerIntegrityProblem(
      { kind: "custom", text: "Something else entirely", selectedOptionId: "opt-1" },
      makeQuestion(),
    );
    expect(problem).toContain("custom answers never carry a selectedOptionId");

    const state = run(sessionWaitingOnQuestion(), [
      {
        type: "answer",
        answer: { kind: "custom", text: "Something else entirely", selectedOptionId: "opt-1" },
      },
    ]);
    expect(state.phase).toBe("error");
    expect(state.error?.code).toBe("invalid_answer");
    expect(state.pendingAnswer).toBeNull();
  });

  it("rejects an id matching several options — the selection must stay unambiguous", () => {
    const ambiguousQuestion = makeQuestion({
      options: [
        { id: "dup", label: "First", description: "d" },
        { id: "dup", label: "Second", description: "d" },
      ],
    });
    expect(answerIntegrityProblem(optionAnswer("dup", "First"), ambiguousQuestion)).toContain(
      'matches 2 options',
    );

    // Direct reducer check too: questionOk refuses such questions, so build
    // the waiting state by hand to exercise the answer-side guard.
    const state = run(
      { ...sessionWaitingOnQuestion(), currentQuestion: ambiguousQuestion },
      [{ type: "answer", answer: optionAnswer("dup", "First") }],
    );
    expect(state.phase).toBe("error");
    expect(state.error?.code).toBe("invalid_answer");
  });

  it("an invalid answer commits nothing and leaves history/checkpoints untouched", () => {
    const state = run(sessionWaitingOnQuestion(), [
      { type: "answer", answer: optionAnswer("opt-9", "Go Z") },
    ]);
    expect(state.history).toHaveLength(0);
    expect(state.checkpoints).toHaveLength(0);
    expect(committedDecisions(state.history)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Commit lifecycle — pending only becomes committed at updateOk
// ---------------------------------------------------------------------------

describe("commit lifecycle", () => {
  it("waiting → answer → pending (uncommitted) → updateOk → committed", () => {
    let state = sessionWaitingOnQuestion();

    state = run(state, [{ type: "answer", answer: optionAnswer("opt-2", "Go B") }]);
    // Pending: nothing is committed yet — no history, no checkpoint, no commit.
    expect(state.phase).toBe("updatingIntent");
    expect(state.history).toHaveLength(0);
    expect(state.checkpoints).toHaveLength(0);
    expect(committedDecisions(state.history)).toEqual([]);

    state = run(state, [
      { type: "updateOk", intent: { ...emptyIntent(), goal: "Updated" } as never, gaps: gapsOpen, cap: 12 },
    ]);

    // Committed: the history record is the machine-queryable commit.
    expect(state.history).toHaveLength(1);
    const record = state.history[0];
    expect(record.commitId).toBeTruthy();
    expect(record.decisionId).toBe("d1");
    expect(record.decisionText).toBe("Which direction?");
    expect(record.answer.selectedOptionId).toBe("opt-2");
    expect(record.questionId).toBe("q1");

    const commits = committedDecisions(state.history);
    expect(commits).toHaveLength(1);
    expect(commits[0]).toMatchObject({
      commitId: record.commitId,
      decisionId: "d1",
      decisionText: "Which direction?",
      questionId: "q1",
      questionText: "Which direction should the work take?",
      committedAt: record.answeredAt,
    });
    expect(commits[0].answer.selectedOptionId).toBe("opt-2");
    expect(state.checkpoints).toHaveLength(1); // the pre-answer snapshot for Back
  });

  it("an updateIntent failure commits NOTHING; retry commits exactly once", () => {
    let state = run(sessionWaitingOnQuestion(), [
      { type: "answer", answer: optionAnswer("opt-1", "Go A") },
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
    expect(state.history).toHaveLength(0);
    expect(state.checkpoints).toHaveLength(0);
    expect(committedDecisions(state.history)).toEqual([]);

    state = run(state, [
      { type: "retry" },
      { type: "updateOk", intent: { ...emptyIntent(), goal: "Recovered" } as never, gaps: gapsOpen, cap: 12 },
    ]);
    expect(state.history).toHaveLength(1);
    expect(committedDecisions(state.history)).toHaveLength(1);
    expect(state.history[0].answer.selectedOptionId).toBe("opt-1");
  });

  it("snapshots the pre-answer candidate even when the LLM's new understanding drops it", () => {
    const state = run(sessionWaitingOnQuestion(), [
      { type: "answer", answer: optionAnswer("opt-1", "Go A") },
      {
        type: "updateOk",
        intent: { ...emptyIntent(), goal: "Updated" } as never,
        understanding: { workingTheory: "Rewritten by the model.", decisionFrontier: [] },
        gaps: gapsOpen,
        cap: 12,
      },
    ]);
    const record = state.history[0];
    expect(record.decisionId).toBe("d1");
    expect(record.commitId).toBeTruthy();
    // The candidate vanished from the RETURNED understanding, but the commit
    // snapshot comes from the pre-answer frontier the question was validated
    // against — the resolved decision keeps its identity and its text.
    expect(record.decisionText).toBe("Which direction?");
  });

  it("a custom answer commits the decision identity without any option id", () => {
    const state = run(sessionWaitingOnQuestion(), [
      { type: "answer", answer: { kind: "custom", text: "Actually neither — do C first." } },
      { type: "updateOk", intent: { ...emptyIntent(), goal: "Custom" } as never, gaps: gapsOpen, cap: 12 },
    ]);
    const record = state.history[0];
    expect(record.decisionId).toBe("d1");
    expect(record.commitId).toBeTruthy();
    expect(record.answer.kind).toBe("custom");
    expect(record.answer.selectedOptionId).toBeUndefined();
    expect(committedDecisions(state.history)[0].answer.text).toBe("Actually neither — do C first.");
  });
});

// ---------------------------------------------------------------------------
// Reshuffle — wording may change, the decision target may not
// ---------------------------------------------------------------------------

describe("reshuffle — decision identity is runtime-enforced", () => {
  it("accepts new wording/options/recommendation for the SAME decision", () => {
    let state = sessionWaitingOnQuestion();
    state = run(state, [{ type: "reshuffle" }]);
    expect(state.phase).toBe("questionGenerating");
    expect(state.currentQuestion?.id).toBe("q1"); // kept until the replacement lands

    state = run(state, [
      {
        type: "questionOk",
        question: makeQuestion({
          id: "q1-alt",
          question: "Completely different wording, same decision?",
          options: [
            { id: "alt-1", label: "Fresh A", description: "New framing." },
            { id: "alt-2", label: "Fresh B", description: "New framing." },
            { id: "alt-3", label: "Fresh C", description: "New framing." },
          ],
          recommendedOptionId: "alt-3",
          addressesDecision: "d1",
        }),
      },
    ]);
    expect(state.phase).toBe("waitingForUser");
    expect(state.currentQuestion?.id).toBe("q1-alt");
    expect(state.currentQuestion?.addressesDecision).toBe("d1");
  });

  it("rejects a replacement that drifts to a different frontier decision", () => {
    let state = sessionWaitingOnQuestion();
    state = run(state, [{ type: "reshuffle" }]);
    state = run(state, [
      { type: "questionOk", question: makeQuestion({ addressesDecision: "d2" }) },
    ]);
    invalidQuestionError(state);
    expect(state.error?.message).toContain("reshuffle changed the decision target");
    // The rejected question is NOT shown; the original stays for the retry.
    expect(state.currentQuestion?.id).toBe("q1");
    expect(state.currentQuestion?.addressesDecision).toBe("d1");
  });

  it("a replacement for an unbound legacy question must still bind a live frontier decision", () => {
    const problem = questionBindingProblem(makeQuestion(), {
      understanding,
      reshufflingFrom: makeQuestion({ addressesDecision: undefined }),
    });
    expect(problem).toBeNull(); // binding to any live candidate is fine

    const unbound = questionBindingProblem(makeQuestion({ addressesDecision: undefined }), {
      understanding,
      reshufflingFrom: makeQuestion({ addressesDecision: undefined }),
    });
    expect(unbound).toContain("no addressesDecision binding");
  });
});

// ---------------------------------------------------------------------------
// Back — a revoked commit leaves the active state and the active prompts
// ---------------------------------------------------------------------------

describe("back — commit revocation", () => {
  function sessionAfterFirstCommit(): { state: SessionState; commitId: string } {
    let state = sessionWaitingOnQuestion();
    state = run(state, [
      { type: "answer", answer: optionAnswer("opt-1", "Go A") },
      { type: "updateOk", intent: { ...emptyIntent(), goal: "Updated" } as never, gaps: gapsOpen, cap: 12 },
      { type: "questionOk", question: makeQuestion({ id: "q2", addressesDecision: "d2" }) },
    ]);
    expect(state.phase).toBe("waitingForUser");
    expect(state.history).toHaveLength(1);
    return { state, commitId: state.history[0].commitId! };
  }

  it("Back removes the commit from the active committed state", () => {
    const { state, commitId } = sessionAfterFirstCommit();
    expect(committedDecisions(state.history)).toHaveLength(1);

    const restored = run(state, [{ type: "back" }]);
    expect(restored.phase).toBe("waitingForUser");
    expect(restored.history).toHaveLength(0);
    expect(committedDecisions(restored.history)).toEqual([]);
    expect(JSON.stringify(restored)).not.toContain(commitId);
    expect(restored.currentQuestion?.addressesDecision).toBe("d1"); // the original question
  });

  it("a substitute answer produces a NEW commit (new commitId, same decision)", () => {
    const { state, commitId } = sessionAfterFirstCommit();
    let restored = run(state, [{ type: "back" }]);
    restored = run(restored, [
      { type: "answer", answer: optionAnswer("opt-2", "Go B") },
      { type: "updateOk", intent: { ...emptyIntent(), goal: "Revised" } as never, gaps: gapsOpen, cap: 12 },
    ]);
    expect(restored.history).toHaveLength(1);
    const commits = committedDecisions(restored.history);
    expect(commits).toHaveLength(1);
    expect(commits[0].commitId).toBeTruthy();
    expect(commits[0].commitId).not.toBe(commitId);
    expect(commits[0].decisionId).toBe("d1");
    expect(commits[0].answer.selectedOptionId).toBe("opt-2");
  });

  it("the revoked commit never enters the next active update prompt", () => {
    const { state } = sessionAfterFirstCommit();
    const restored = run(state, [{ type: "back" }]);
    // The hook builds the update payload from the restored state only —
    // checkpoints and revisingAnswer are never sent.
    const prompt = buildIntentUpdatePrompt({
      originalIdea: restored.originalIdea!,
      intent: restored.intent!,
      understanding: restored.understanding,
      gaps: restored.gapAssessment!,
      history: restored.history,
      question: restored.currentQuestion!,
      answer: optionAnswer("opt-2", "Go B"),
    });
    expect(prompt).not.toContain("Go A — First direction."); // the discarded ANSWER text
    expect(prompt).toContain("Complete clarification history BEFORE the current answer (JSON):\n(none)");
    // The restored question legitimately re-presents the same choice space
    // (labels included) — that is re-asking, not the old commit surviving.
    expect(prompt).toContain("decision id: d1");
  });
});

// ---------------------------------------------------------------------------
// Prompt protocol — the update LLM is TOLD the decision it is resolving
// ---------------------------------------------------------------------------

describe("intent-update prompt protocol", () => {
  it("names the decision and the selected option explicitly for option answers", () => {
    const prompt = buildIntentUpdatePrompt({
      originalIdea: "A vague idea",
      intent: emptyIntent(),
      understanding,
      gaps: gapsOpen,
      history: [],
      question: makeQuestion(),
      answer: optionAnswer("opt-2", "Go B"),
    });
    expect(prompt).toContain("Decision being resolved by this answer");
    expect(prompt).toContain("decision id: d1");
    expect(prompt).toContain('selected option: opt-2 — "Go B"');
    expect(INTENT_UPDATE_SYSTEM).toContain("NEVER reassign which decision the answer resolves");
  });

  it("marks custom answers as authoritative free-form evidence with no option", () => {
    const prompt = buildIntentUpdatePrompt({
      originalIdea: "A vague idea",
      intent: emptyIntent(),
      understanding,
      gaps: gapsOpen,
      history: [],
      question: makeQuestion(),
      answer: { kind: "custom", text: "Neither — do C." },
    });
    expect(prompt).toContain("decision id: d1");
    expect(prompt).toContain("custom free-form answer");
    expect(prompt).not.toContain("selected option:");
  });
});

// ---------------------------------------------------------------------------
// Persistence — additive fields load old sessions and round-trip new ones
// ---------------------------------------------------------------------------

describe("persistence compatibility", () => {
  it("pre-AUQ-1 records load unchanged and are not fabricated into commits", () => {
    const parsed = sessionSchema.parse({
      phase: "waitingForUser",
      attempt: 6,
      originalIdea: "An old persisted idea",
      intent: { ...emptyIntent(), goal: "Old goal" },
      currentQuestion: makeQuestion({ id: "q2" }),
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
    expect(committedDecisions(parsed.history)).toEqual([]);

    // The next answer still creates exactly one commit for its own turn.
    let state = run(parsed, [
      { type: "answer", answer: optionAnswer("opt-1", "Go A") },
      { type: "updateOk", intent: { ...emptyIntent(), goal: "New goal" } as never, gaps: gapsOpen, cap: 12 },
    ]);
    expect(committedDecisions(state.history)).toHaveLength(1);
  });

  it("commit fields round-trip through the answer record schema", () => {
    const record = {
      questionId: "q1",
      questionText: "Which direction?",
      answer: optionAnswer("opt-2", "Go B"),
      answeredAt: "2026-09-08T00:00:00.000Z",
      commitId: "c-123",
      decisionId: "d1",
      decisionText: "Which direction?",
    };
    const parsed = answerRecordSchema.parse(record);
    expect(parsed.commitId).toBe("c-123");
    expect(parsed.decisionId).toBe("d1");
    expect(committedDecisions([parsed])[0].decisionText).toBe("Which direction?");
  });
});
