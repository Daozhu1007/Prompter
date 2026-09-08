import { describe, expect, it } from "vitest";
import {
  collectCommittedDecisionIds,
  sessionReducer,
  stripCommittedFrontierCandidates,
} from "@/lib/engine/reducer";
import { emptyIntent } from "@/lib/schemas";
import { emptySession } from "@/lib/types";
import type {
  ClarificationQuestion,
  DecisionCandidate,
  GapAssessment,
  SessionState,
  UnderstandingState,
  UserAnswer,
} from "@/lib/schemas";

/*
 * AUQ-3 NO RE-ASK GUARD — engine-level regressions. Decision identity is the
 * machine-verifiable join (AUQ-1 commit bindings): once a decision is
 * committed, no analysis or update result may resurrect its id into the
 * frontier, and the just-resolved decision counts as committed in the same
 * turn. Back/revision must keep working: truncation removes the commit, so
 * the candidate legitimately returns.
 */

function candidate(id: string, decision: string): DecisionCandidate {
  return {
    id,
    decision,
    whyItMatters: `${decision} — forks the artifact.`,
    userMustDecideBecause: "A genuine preference with no stated answer and no safe default.",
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

function optionAnswer(): UserAnswer {
  return {
    kind: "option",
    text: "First — First direction.",
    optionLabel: "First",
    optionDescription: "First direction.",
    selectedOptionId: "opt-1",
  };
}

function run(state: SessionState, actions: Parameters<typeof sessionReducer>[1][]): SessionState {
  return actions.reduce(sessionReducer, state);
}

function analyzingState(): SessionState {
  return run(emptySession(), [{ type: "start", idea: "A local-only desktop app." }]);
}

describe("stripCommittedFrontierCandidates (unit)", () => {
  it("strips committed ids and keeps genuinely new candidates", () => {
    const input = understanding([candidate("deployment-model", "Local or cloud?"), candidate("fresh-topic", "Which audience?")]);
    const output = stripCommittedFrontierCandidates(input, new Set(["deployment-model"]));
    expect(output?.decisionFrontier.map((c) => c.id)).toEqual(["fresh-topic"]);
  });

  it("returns the identical object when nothing is stripped", () => {
    const input = understanding([candidate("fresh-topic", "Which audience?")]);
    expect(stripCommittedFrontierCandidates(input, new Set(["other"]))).toBe(input);
  });

  it("passes null/undefined through untouched", () => {
    expect(stripCommittedFrontierCandidates(null, new Set(["x"]))).toBeNull();
    expect(stripCommittedFrontierCandidates(undefined, new Set(["x"]))).toBeUndefined();
  });

  it("collectCommittedDecisionIds includes the just-resolved decision", () => {
    const ids = collectCommittedDecisionIds([], "deployment-model");
    expect(ids.has("deployment-model")).toBe(true);
  });
});

describe("updateOk — a model that re-emits the just-answered decision", () => {
  it("never produces a follow-up question for it (compiles instead)", () => {
    let state = analyzingState();
    state = run(state, [
      {
        type: "analysisOk",
        intent: emptyIntent(),
        understanding: understanding([candidate("deployment-model", "Local or cloud?")]),
        gaps,
      },
      { type: "questionOk", question: questionFor("q1", "deployment-model") },
      { type: "answer", answer: optionAnswer() },
    ]);
    expect(state.phase).toBe("updatingIntent");

    // Buggy policy: the recomputed frontier re-emits the SAME decision id.
    state = run(state, [
      {
        type: "updateOk",
        intent: emptyIntent(),
        understanding: understanding([
          candidate("deployment-model", "Local or cloud? (re-emit)"),
          candidate("fresh-topic", "Which audience?"),
        ]),
        gaps,
      },
    ]);

    // The re-emitted id is stripped; the fresh candidate survives; the loop
    // asks the fresh one, never the answered decision.
    expect(state.understanding?.decisionFrontier.map((c) => c.id)).toEqual(["fresh-topic"]);
    expect(state.phase).toBe("questionGenerating");
    state = run(state, [
      { type: "questionOk", question: questionFor("q2", "fresh-topic") },
    ]);
    expect(state.currentQuestion?.addressesDecision).toBe("fresh-topic");
  });

  it("compiles immediately when the re-emission was the only candidate", () => {
    let state = analyzingState();
    state = run(state, [
      {
        type: "analysisOk",
        intent: emptyIntent(),
        understanding: understanding([candidate("deployment-model", "Local or cloud?")]),
        gaps,
      },
      { type: "questionOk", question: questionFor("q1", "deployment-model") },
      { type: "answer", answer: optionAnswer() },
      {
        type: "updateOk",
        intent: emptyIntent(),
        understanding: understanding([candidate("deployment-model", "Local or cloud? (re-emit)")]),
        gaps,
      },
    ]);
    // Nothing genuinely open remains → the loop terminates instead of
    // re-asking the answered decision (the AUQ-3 Phase-5 guarantee).
    expect(state.phase).toBe("compiling");
    expect(state.understanding?.decisionFrontier).toHaveLength(0);
    expect(state.history).toHaveLength(1);
  });
});

describe("analysisOk — a restored session's committed decisions", () => {
  it("are stripped from a freshly analyzed frontier", () => {
    const prior = run(analyzingState(), [
      {
        type: "analysisOk",
        intent: emptyIntent(),
        understanding: understanding([candidate("deployment-model", "Local or cloud?")]),
        gaps,
      },
      { type: "questionOk", question: questionFor("q1", "deployment-model") },
      { type: "answer", answer: optionAnswer() },
      { type: "updateOk", intent: emptyIntent(), understanding: understanding([]), gaps },
    ]);
    expect(prior.history).toHaveLength(1);
    const committedId = prior.history[0].decisionId;
    expect(committedId).toBe("deployment-model");

    // A later (hypothetical) re-analysis that re-emits the committed id.
    const reanalyzed = run(prior, [
      {
        type: "analysisOk",
        intent: emptyIntent(),
        understanding: understanding([candidate("deployment-model", "Local or cloud again?")]),
        gaps,
      },
    ]);
    expect(reanalyzed.understanding?.decisionFrontier).toHaveLength(0);
    expect(reanalyzed.phase).toBe("compiling");
  });
});

describe("back + re-answer — revision legitimately restores the decision", () => {
  it("re-opens the committed candidate after truncation", () => {
    // Turn 1 commits deployment-model; the scripted update contributes a
    // fresh candidate so a second question is genuinely open.
    let state = analyzingState();
    state = run(state, [
      {
        type: "analysisOk",
        intent: emptyIntent(),
        understanding: understanding([candidate("deployment-model", "Local or cloud?")]),
        gaps,
      },
      { type: "questionOk", question: questionFor("q1", "deployment-model") },
      { type: "answer", answer: optionAnswer() },
      {
        type: "updateOk",
        intent: emptyIntent(),
        understanding: understanding([candidate("fresh-topic", "Which audience?")]),
        gaps,
      },
    ]);
    expect(state.phase).toBe("questionGenerating");
    state = run(state, [{ type: "questionOk", question: questionFor("q2", "fresh-topic") }]);
    expect(state.phase).toBe("waitingForUser");
    expect(state.history).toHaveLength(1);

    // Back pops the LAST answered turn: the commit record leaves the active
    // history and the pre-answer frontier (deployment-model included) is
    // restored verbatim.
    state = run(state, [{ type: "back" }]);
    expect(state.phase).toBe("waitingForUser");
    expect(state.history).toHaveLength(0);
    expect(state.understanding?.decisionFrontier.map((c) => c.id)).toEqual([
      "deployment-model",
    ]);
    expect(state.currentQuestion?.addressesDecision).toBe("deployment-model");

    // The replacement answer is evaluated against the truncated history: the
    // strip set is recomputed live, so the restored candidate is asked-able
    // again and the revision commits a NEW identity for the same decision.
    state = run(state, [{ type: "answer", answer: optionAnswer() }]);
    expect(state.phase).toBe("updatingIntent");
    state = run(state, [
      {
        type: "updateOk",
        intent: emptyIntent(),
        understanding: understanding([]),
        gaps: { sufficientlyClear: true, remainingGaps: [] },
      },
    ]);
    expect(state.phase).toBe("compiling");
    expect(state.history).toHaveLength(1);
    expect(state.history[0].decisionId).toBe("deployment-model");
    expect(state.history[0].commitId).toBeDefined();
  });
});

describe("identity-based strip boundary (honest scope)", () => {
  it("does not drop a NEW id that semantically restates an answered topic", () => {
    // The engine's guarantee is identity-based, never text similarity. A
    // model that renames an answered decision with a fresh id slips past the
    // strip by design — preventing that is the prompts' semantic job
    // ("ANSWERED means ASKED NEVER AGAIN") and the eval's real-model layer.
    let state = analyzingState();
    state = run(state, [
      {
        type: "analysisOk",
        intent: emptyIntent(),
        understanding: understanding([candidate("deployment-model", "Local or cloud?")]),
        gaps,
      },
      { type: "questionOk", question: questionFor("q1", "deployment-model") },
      { type: "answer", answer: optionAnswer() },
      {
        type: "updateOk",
        intent: emptyIntent(),
        understanding: understanding([
          candidate("deployment-choice-v2", "Where should data live — local or cloud?"),
        ]),
        gaps,
      },
    ]);
    expect(state.phase).toBe("questionGenerating");
  });
});
