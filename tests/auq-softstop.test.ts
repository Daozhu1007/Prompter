import { describe, expect, it } from "vitest";
import {
  blockingFrontierCandidates,
  decideNextAfterGaps,
  decideNextAfterUpdate,
  decideNextAfterUnderstanding,
  isBlockingCandidate,
  questionBindingProblem,
  sessionReducer,
} from "@/lib/engine/reducer";
import { reconcileArtifact } from "@/lib/compiler/reconcile";
import {
  AUQ_ASK_POLICY,
} from "@/lib/llm/prompts/ask-policy";
import { COMPILATION_SYSTEM } from "@/lib/llm/prompts/compilation";
import { QUESTION_GENERATION_SYSTEM } from "@/lib/llm/prompts/question-generation";
import {
  INTENT_ANALYSIS_SYSTEM,
} from "@/lib/llm/prompts/intent-analysis";
import { INTENT_UPDATE_SYSTEM } from "@/lib/llm/prompts/intent-update";
import {
  normalizeAnalysisResult,
  wireAnalysisResultSchema,
  type ClarificationQuestion,
  type DecisionCandidate,
  type GapAssessment,
  type IntentState,
  type UnderstandingState,
} from "@/lib/schemas";
import { emptyIntent } from "@/lib/schemas";
import { emptySession } from "@/lib/types";

/*
 * AUQ-3.4 SOFT STOP POLICY — engine-level regressions.
 *
 * The minimal contract: every frontier candidate carries a stopClass
 * ("must-ask" | "defaultable" | "deferable"), and the engine's ask/compile
 * decision reads ONLY the blocking frontier — must-ask candidates (plus,
 * unconditionally, conflict candidates) keep the loop asking; once only
 * defaultable/deferable candidates remain, the loop compiles and those
 * candidates take their labeled fate at the compile boundary. There is no
 * numeric score, no completeness threshold, no ask-count logic, and no
 * dependency graph anywhere in this contract.
 *
 * Legacy compatibility: absence of stopClass is read as "must-ask", so a
 * model (or persisted session) that never emits the field behaves exactly
 * as before AUQ-3.4 — it can only under-stop, never over-stop.
 */

function candidate(
  id: string,
  decision: string,
  stopClass?: DecisionCandidate["stopClass"],
  conflictWithConfirmed?: string,
): DecisionCandidate {
  return {
    id,
    decision,
    whyItMatters: `${decision} — forks the artifact.`,
    userMustDecideBecause: "A genuine user call with no stated answer.",
    ...(stopClass ? { stopClass } : {}),
    ...(conflictWithConfirmed ? { conflictWithConfirmed } : {}),
    competingDirections: ["Direction one", "Direction two"],
  };
}

function understanding(frontier: DecisionCandidate[]): UnderstandingState {
  return { workingTheory: "Scripted theory.", decisionFrontier: frontier };
}

const gaps: GapAssessment = { sufficientlyClear: false, remainingGaps: ["x"] };

function questionFor(id: string, decisionId: string): ClarificationQuestion {
  return {
    id: `q-${id}`,
    question: "Decide something.",
    options: [
      { id: "opt-1", label: "First", description: "First direction." },
      { id: "opt-2", label: "Second", description: "Second direction." },
    ],
    recommendedOptionId: "opt-1",
    addressesDecision: decisionId,
    addressesGap: decisionId,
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

function run(state: Parameters<typeof sessionReducer>[0], actions: Parameters<typeof sessionReducer>[1][]): ReturnType<typeof sessionReducer> {
  return actions.reduce(sessionReducer, state);
}

function analyzingState(): ReturnType<typeof sessionReducer> {
  return run(emptySession(), [{ type: "start", idea: "A local-only desktop app." }]);
}

// ---------------------------------------------------------------------------
// Phase 1 + 4 — the stop-class contract and the soft-stop rule
// ---------------------------------------------------------------------------

describe("isBlockingCandidate / blockingFrontierCandidates", () => {
  it("treats absent stopClass as blocking (legacy-compatible)", () => {
    expect(isBlockingCandidate(candidate("legacy", "Local or cloud?"))).toBe(true);
  });

  it("treats must-ask as blocking and defaultable/deferable as non-blocking", () => {
    expect(isBlockingCandidate(candidate("m", "A?", "must-ask"))).toBe(true);
    expect(isBlockingCandidate(candidate("d", "B?", "defaultable"))).toBe(false);
    expect(isBlockingCandidate(candidate("f", "C?", "deferable"))).toBe(false);
  });

  it("a conflict candidate blocks regardless of its stopClass (engine override)", () => {
    const mislabeled = candidate(
      "conflict",
      "Keep REST or relax for board ops?",
      "defaultable",
      "Confirmed: REST API. Known fact: board management is GraphQL-only.",
    );
    expect(isBlockingCandidate(mislabeled)).toBe(true);
  });

  it("blockingFrontierCandidates filters in order and tolerates null/undefined", () => {
    const u = understanding([
      candidate("d", "Defaultable?", "defaultable"),
      candidate("m", "Must ask?"),
    ]);
    expect(blockingFrontierCandidates(u).map((c) => c.id)).toEqual(["m"]);
    expect(blockingFrontierCandidates(null)).toEqual([]);
    expect(blockingFrontierCandidates(undefined)).toEqual([]);
  });
});

describe("decideNextAfterUnderstanding — the soft-stop rule", () => {
  it("asks while a must-ask candidate is open", () => {
    expect(
      decideNextAfterUnderstanding(understanding([candidate("m", "A?", "must-ask")]), gaps, 0),
    ).toBe("ask");
  });

  it("compiles once only defaultable/deferable candidates remain (soft stop)", () => {
    expect(
      decideNextAfterUnderstanding(understanding([candidate("d", "A?", "defaultable")]), gaps, 0),
    ).toBe("compile");
    expect(
      decideNextAfterUnderstanding(understanding([candidate("f", "A?", "deferable")]), gaps, 0),
    ).toBe("compile");
    const mixed = understanding([
      candidate("d", "A?", "defaultable"),
      candidate("f", "B?", "deferable"),
    ]);
    expect(decideNextAfterUnderstanding(mixed, gaps, 0)).toBe("compile");
  });

  it("asks with a mixed frontier — non-blocking candidates never mask a must-ask", () => {
    const mixed = understanding([
      candidate("d", "A?", "defaultable"),
      candidate("m", "B?", "must-ask"),
    ]);
    expect(decideNextAfterUnderstanding(mixed, gaps, 0)).toBe("ask");
  });

  it("asks a conflict candidate even when mislabeled defaultable (Phase 7)", () => {
    const mislabeled = understanding([
      candidate("c", "REST vs GraphQL?", "defaultable", "Confirmed: REST. Fact: GraphQL-only."),
    ]);
    expect(decideNextAfterUnderstanding(mislabeled, gaps, 0)).toBe("ask");
  });

  it("legacy candidates (no stopClass) still block, and empty still compiles", () => {
    expect(decideNextAfterUnderstanding(understanding([candidate("l", "A?")]), gaps, 0)).toBe("ask");
    expect(decideNextAfterUnderstanding(understanding([]), gaps, 0)).toBe("compile");
  });

  it("keeps the count cap as the final thermal ceiling over any frontier", () => {
    expect(
      decideNextAfterUnderstanding(understanding([candidate("m", "A?", "must-ask")]), gaps, 12),
    ).toBe("compile");
  });

  it("null understanding still falls back to the legacy gap path", () => {
    expect(decideNextAfterUnderstanding(null, null, 0)).toBe("compile");
    expect(
      decideNextAfterUnderstanding(null, { sufficientlyClear: false, remainingGaps: ["g"] }, 0),
    ).toBe("ask");
  });
});

describe("decideNextAfterUpdate — stall breaker under soft stop", () => {
  const noDelta = { noDeltaStreak: 2, answeredCount: 2, cap: "unlimited" as const };

  it("no-delta + open must-ask still forces the breaker compile WITH its notice", () => {
    const outcome = decideNextAfterUpdate({
      intentBefore: emptyIntent(),
      intentAfter: emptyIntent(),
      understandingBefore: understanding([candidate("m", "A?", "must-ask")]),
      understandingAfter: understanding([candidate("m", "A?", "must-ask")]),
      gaps,
      ...noDelta,
    });
    expect(outcome.decision).toBe("compile");
    expect(outcome.notice).not.toBeNull();
  });

  it("no-delta + defaultable-only frontier compiles WITHOUT the stall notice", () => {
    const u = understanding([candidate("d", "A?", "defaultable")]);
    const outcome = decideNextAfterUpdate({
      intentBefore: emptyIntent(),
      intentAfter: emptyIntent(),
      understandingBefore: u,
      understandingAfter: u,
      gaps,
      ...noDelta,
    });
    expect(outcome.decision).toBe("compile");
    expect(outcome.notice).toBeNull();
  });
});

describe("reducer end-to-end — analysis lands on a defaultable-only frontier", () => {
  it("compiles with zero questions and keeps the candidate for its compile fate", () => {
    let state = analyzingState();
    state = run(state, [
      {
        type: "analysisOk",
        intent: emptyIntent(),
        understanding: understanding([candidate("delete-vs-archive", "Delete or archive?", "defaultable")]),
        gaps,
      },
    ]);
    expect(state.phase).toBe("compiling");
    expect(state.history).toHaveLength(0);
    expect(state.currentQuestion).toBeNull();
    expect(state.understanding?.decisionFrontier.map((c) => c.id)).toEqual([
      "delete-vs-archive",
    ]);
  });

  it("legacy frontier without stopClass still asks (pre-3.4 behavior)", () => {
    let state = analyzingState();
    state = run(state, [
      {
        type: "analysisOk",
        intent: emptyIntent(),
        understanding: understanding([candidate("deployment-model", "Local or cloud?")]),
        gaps,
      },
    ]);
    expect(state.phase).toBe("questionGenerating");
  });
});

// ---------------------------------------------------------------------------
// Phase 5 — the question module may bind only to blocking candidates
// ---------------------------------------------------------------------------

describe("questionBindingProblem — must-ask-only binding", () => {
  it("accepts a question bound to a must-ask candidate", () => {
    const u = understanding([
      candidate("m", "Core fork?", "must-ask"),
      candidate("d", "Breadth?", "defaultable"),
    ]);
    expect(questionBindingProblem(questionFor("q", "m"), { understanding: u, reshufflingFrom: null })).toBeNull();
  });

  it("rejects a question bound to a defaultable/deferable candidate", () => {
    const u = understanding([
      candidate("m", "Core fork?", "must-ask"),
      candidate("d", "Breadth?", "defaultable"),
      candidate("f", "Internals?", "deferable"),
    ]);
    const problem = questionBindingProblem(questionFor("q", "d"), { understanding: u, reshufflingFrom: null });
    expect(problem).toContain("non-blocking");
    const problem2 = questionBindingProblem(questionFor("q2", "f"), { understanding: u, reshufflingFrom: null });
    expect(problem2).toContain("non-blocking");
  });

  it("still rejects an id outside the frontier", () => {
    const u = understanding([candidate("m", "Core fork?", "must-ask")]);
    const problem = questionBindingProblem(questionFor("q", "ghost"), { understanding: u, reshufflingFrom: null });
    expect(problem).toContain("not in the current decision frontier");
  });

  it("keeps the legacy bind-to-frontier rule when no blocking candidate exists", () => {
    const u = understanding([candidate("d", "Breadth?", "defaultable")]);
    expect(questionBindingProblem(questionFor("q", "d"), { understanding: u, reshufflingFrom: null })).toBeNull();
    expect(
      questionBindingProblem(questionFor("q2", "ghost"), { understanding: u, reshufflingFrom: null }),
    ).toContain("not in the current decision frontier");
  });
});

describe("reducer end-to-end — a question bound to a defaultable candidate", () => {
  it("never reaches the user (retryable invalid_question)", () => {
    let state = analyzingState();
    state = run(state, [
      {
        type: "analysisOk",
        intent: emptyIntent(),
        understanding: understanding([
          candidate("m", "Core fork?", "must-ask"),
          candidate("d", "Breadth?", "defaultable"),
        ]),
        gaps,
      },
      { type: "questionOk", question: questionFor("q", "d") },
    ]);
    expect(state.phase).toBe("error");
    expect(state.error?.code).toBe("invalid_question");
    expect(state.error?.message).toContain("non-blocking");
    // Retry from the same state: the model must re-aim at the must-ask.
    state = run(state, [{ type: "retry" }, { type: "questionOk", question: questionFor("q2", "m") }]);
    expect(state.phase).toBe("waitingForUser");
    expect(state.currentQuestion?.addressesDecision).toBe("m");
  });
});

// ---------------------------------------------------------------------------
// Phase 7 — conflict class safety end-to-end
// ---------------------------------------------------------------------------

describe("reducer end-to-end — conflict candidate mislabeled defaultable", () => {
  it("is still asked, never soft-stopped (AUQ-3.3 A#3 regression)", () => {
    let state = analyzingState();
    state = run(state, [
      {
        type: "analysisOk",
        intent: emptyIntent(),
        understanding: understanding([
          candidate(
            "rest-vs-board-reality",
            "Keep the REST constraint or relax it for board operations?",
            "defaultable",
            "Confirmed: GitHub REST API. Known fact: Projects v2 board management is GraphQL-only.",
          ),
        ]),
        gaps,
      },
    ]);
    expect(state.phase).toBe("questionGenerating");
    state = run(state, [
      { type: "questionOk", question: questionFor("q", "rest-vs-board-reality") },
    ]);
    expect(state.phase).toBe("waitingForUser");
    state = run(state, [{ type: "answer", answer: optionAnswer() }, {
      type: "updateOk",
      intent: emptyIntent(),
      understanding: understanding([]),
      gaps: { sufficientlyClear: true, remainingGaps: [] },
    }]);
    expect(state.phase).toBe("compiling");
    expect(state.history[0].decisionId).toBe("rest-vs-board-reality");
  });
});

// ---------------------------------------------------------------------------
// Phase 6 — honest compile fate for non-blocking candidates
// ---------------------------------------------------------------------------

describe("compile fate — defaultable candidates", () => {
  const intent: IntentState = { ...emptyIntent(), goal: "A downloads cleaner CLI." };

  it("are projected into Remaining Uncertainty even when the model drops them", () => {
    const artifact = reconcileArtifact(
      {
        schemaVersion: "3",
        objective: "A downloads cleaner CLI.",
        context: "",
        requirements: [],
        constraints: [],
        acceptanceCriteria: [],
        deliverables: [],
        decisions: [],
        prompterInterpretation: "",
        executionStrategy: ["Inspect the folder.", "Apply the retention rule."],
        expertDefaults: [],
        unresolvedItems: [],
      },
      intent,
      "Build a small CLI that deletes files in my Downloads folder older than 30 days.",
      understanding([candidate("delete-vs-archive", "Should deletion be permanent or archive-first?", "defaultable")]),
      [],
    );
    expect(artifact.unresolvedItems.some((item) => item.includes("permanent or archive-first"))).toBe(true);
    expect(artifact.decisions).toHaveLength(0);
  });

  it("demote a model attempt to write the unasked resolution as a user decision", () => {
    const artifact = reconcileArtifact(
      {
        schemaVersion: "3",
        objective: "A downloads cleaner CLI.",
        context: "",
        // The user never answered the deletion question; the model tries to
        // ship the resolution as a user decision. Untraceable (no user
        // content shares its vocabulary) → demoted, never user-confirmed.
        requirements: ["Permanently purge quarantined attachments immediately."],
        constraints: [],
        acceptanceCriteria: [],
        deliverables: [],
        decisions: [],
        prompterInterpretation: "",
        executionStrategy: [],
        expertDefaults: [],
        unresolvedItems: [],
      },
      intent,
      "Build a small CLI that deletes files in my Downloads folder older than 30 days.",
      understanding([candidate("delete-vs-archive", "Should deletion be permanent or archive-first?", "defaultable")]),
      [],
    );
    expect(
      artifact.requirements.some((item) => item.includes("Permanently purge")),
    ).toBe(false);
    expect(
      artifact.expertDefaults.some((d) => d.statement.includes("Permanently purge")),
    ).toBe(true);
  });
});

describe("compile fate — unresolved conflict candidates", () => {
  it("carry the conflict statement into Remaining Uncertainty", () => {
    const artifact = reconcileArtifact(
      {
        schemaVersion: "3",
        objective: "todosync",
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
      },
      { ...emptyIntent(), goal: "todosync" },
      "Build a Rust CLI that syncs my todo.txt to a GitHub Projects board through the GitHub REST API.",
      understanding([
        candidate(
          "rest-vs-board-reality",
          "Keep the REST constraint or relax it for board operations?",
          "must-ask",
          "Confirmed: GitHub REST API. Known fact: Projects v2 board management is GraphQL-only.",
        ),
      ]),
      [],
    );
    const conflictItem = artifact.unresolvedItems.find((item) =>
      item.includes("unresolved conflict"),
    );
    expect(conflictItem).toBeDefined();
    expect(conflictItem).toContain("GraphQL-only");
  });
});

// ---------------------------------------------------------------------------
// Phase 8 — implication-dissolved candidates
// ---------------------------------------------------------------------------

describe("implication-dissolved candidate", () => {
  it("disappears safely without ever becoming a user decision", () => {
    let state = analyzingState();
    state = run(state, [
      {
        type: "analysisOk",
        intent: emptyIntent(),
        understanding: understanding([
          candidate("build-goal", "Prototype or product?", "must-ask"),
          candidate(
            "provisioning-context",
            "Who provisions and manages the tool — school, family, or both?",
            "must-ask",
          ),
        ]),
        gaps,
      },
      { type: "questionOk", question: questionFor("q1", "build-goal") },
      { type: "answer", answer: optionAnswer() },
      // The "quick personal prototype" answer renders the provisioning
      // question irrelevant; a policy-correct model dissolves it this round.
      {
        type: "updateOk",
        intent: emptyIntent(),
        understanding: understanding([]),
        gaps: { sufficientlyClear: true, remainingGaps: [] },
      },
    ]);
    // The loop compiles; the only commit is the question actually answered;
    // the engine fabricated no decision record for the dissolved candidate.
    expect(state.phase).toBe("compiling");
    expect(state.history).toHaveLength(1);
    expect(state.history[0].decisionId).toBe("build-goal");
    expect(
      state.understanding?.decisionFrontier.some((c) => c.id === "provisioning-context"),
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Wire contract — additive, legacy-tolerant
// ---------------------------------------------------------------------------

describe("stopClass / conflictWithConfirmed — additive wire contract", () => {
  it("survives normalization when present", () => {
    const parsed = normalizeAnalysisResult({
      intent: {},
      understanding: {
        workingTheory: "T",
        decisionFrontier: [
          {
            id: "d1",
            decision: "Delete or archive?",
            whyItMatters: "Reversibility.",
            userMustDecideBecause: "No default.",
            stopClass: "defaultable",
            conflictWithConfirmed: "Confirmed: X. Fact: Y.",
            competingDirections: ["Delete", "Archive"],
          },
        ],
      },
      gaps: { sufficientlyClear: false },
    });
    const front = parsed.understanding.decisionFrontier[0];
    expect(front.stopClass).toBe("defaultable");
    expect(front.conflictWithConfirmed).toBe("Confirmed: X. Fact: Y.");
  });

  it("stays absent when omitted (legacy outputs parse unchanged)", () => {
    const wire = wireAnalysisResultSchema.parse({
      intent: {},
      understanding: {
        workingTheory: "T",
        decisionFrontier: [
          {
            id: "d1",
            decision: "Local or cloud?",
            whyItMatters: "Forks the build.",
            competingDirections: ["Local", "Cloud"],
          },
        ],
      },
      gaps: { sufficientlyClear: false },
    });
    expect(wire.understanding.decisionFrontier[0].stopClass).toBeUndefined();
    const normalized = normalizeAnalysisResult({
      intent: {},
      understanding: {
        workingTheory: "T",
        decisionFrontier: [
          {
            id: "d1",
            decision: "Local or cloud?",
            whyItMatters: "Forks the build.",
            competingDirections: ["Local", "Cloud"],
          },
        ],
      },
      gaps: { sufficientlyClear: false },
    });
    expect(normalized.understanding.decisionFrontier[0].stopClass).toBeUndefined();
    expect(normalized.understanding.decisionFrontier[0].conflictWithConfirmed).toBeUndefined();
    // And the legacy candidate blocks, per the absence rule.
    expect(isBlockingCandidate(normalized.understanding.decisionFrontier[0])).toBe(true);
  });

  it("normalizes stopClass variants a provider may emit and fails safe on garbage", () => {
    const parse = (stopClass: unknown, conflictWithConfirmed?: unknown) =>
      normalizeAnalysisResult({
        intent: {},
        understanding: {
          workingTheory: "T",
          decisionFrontier: [
            {
              id: "d1",
              decision: "D?",
              whyItMatters: "W.",
              stopClass,
              conflictWithConfirmed,
              competingDirections: ["A", "B"],
            },
          ],
        },
        gaps: { sufficientlyClear: false },
      }).understanding.decisionFrontier[0];

    // Natural variants of the three classes normalize cleanly.
    expect(parse("MUST_ASK").stopClass).toBe("must-ask");
    expect(parse("Must Ask").stopClass).toBe("must-ask");
    expect(parse("defaultable").stopClass).toBe("defaultable");
    expect(parse("DEFER").stopClass).toBe("deferable");
    expect(parse("must-ask", "").conflictWithConfirmed).toBeUndefined();

    // Unrecognized values fall back to undefined = must-ask = blocking:
    // garbage can only ever under-stop, never over-stop.
    const garbage = parse("blocking");
    expect(garbage.stopClass).toBeUndefined();
    expect(isBlockingCandidate(garbage)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Prompt contracts (static)
// ---------------------------------------------------------------------------

describe("soft-stop prompt contracts", () => {
  it("the shared Ask Policy defines the three stop classes and the compile consequence", () => {
    expect(AUQ_ASK_POLICY).toContain("Soft Stop contract");
    expect(AUQ_ASK_POLICY).toContain('"must-ask"');
    expect(AUQ_ASK_POLICY).toContain('"defaultable"');
    expect(AUQ_ASK_POLICY).toContain('"deferable"');
    expect(AUQ_ASK_POLICY).toContain("COMPILES once only defaultable/deferable candidates are left");
    expect(AUQ_ASK_POLICY).toContain("LABELED EXPERT DEFAULT");
    expect(AUQ_ASK_POLICY).toContain("defaultable is NOT secretly deciding for the user");
  });

  it("the shared Ask Policy makes conflict resolution always must-ask", () => {
    expect(AUQ_ASK_POLICY).toContain("CONFLICT RESOLUTION IS ALWAYS MUST-ASK");
    expect(AUQ_ASK_POLICY).toContain("conflictWithConfirmed");
    expect(AUQ_ASK_POLICY).toContain("Never mark a conflict defaultable or deferable");
  });

  it("MUST-ASK coverage matches the seven contracted classes", () => {
    expect(AUQ_ASK_POLICY).toContain("objective or fundamental scope");
    expect(AUQ_ASK_POLICY).toContain("target user or outcome");
    expect(AUQ_ASK_POLICY).toContain("critical behavior");
    expect(AUQ_ASK_POLICY).toContain("success criteria");
    expect(AUQ_ASK_POLICY).toContain("trust, privacy, data residency, or irreversible behavior");
    expect(AUQ_ASK_POLICY).toContain("preference, authorization, or value judgment with no safe default");
  });

  it("analysis and update compose the policy verbatim and require stopClass", () => {
    expect(INTENT_ANALYSIS_SYSTEM).toContain(AUQ_ASK_POLICY);
    expect(INTENT_ANALYSIS_SYSTEM).toContain("a stopClass");
    expect(INTENT_UPDATE_SYSTEM).toContain(AUQ_ASK_POLICY);
    expect(INTENT_UPDATE_SYSTEM).toContain("a stopClass");
  });

  it("question generation is restricted to must-ask candidates", () => {
    expect(QUESTION_GENERATION_SYSTEM).toContain("MUST-ASK ONLY");
    expect(QUESTION_GENERATION_SYSTEM).toContain("conflictWithConfirmed");
    expect(QUESTION_GENERATION_SYSTEM).toContain("engine rejects any question bound to one");
  });

  it("the compilation prompt carries the honest-fate rules", () => {
    expect(COMPILATION_SYSTEM).toContain("Soft-stop fate rules");
    expect(COMPILATION_SYSTEM).toContain("never asked");
    expect(COMPILATION_SYSTEM).toContain("HONEST fate");
    expect(COMPILATION_SYSTEM).toContain("not secretly deciding for the user");
    expect(COMPILATION_SYSTEM).toContain("Unresolved conflicts");
    expect(COMPILATION_SYSTEM).toContain("conflictWithConfirmed");
    expect(COMPILATION_SYSTEM).toContain("Never silently pick a side");
  });
});
