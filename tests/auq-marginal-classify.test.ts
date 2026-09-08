import { describe, expect, it } from "vitest";
import {
  classifyDecisionFate,
  classifyMarginalGain,
  commitsOf,
  diffArtifacts,
  isDelegatedHit,
  newCommitsBetween,
  shapeOf,
  snapshotAt,
} from "@/lib/eval/marginal-ask";
import { emptySession } from "@/lib/types";
import type {
  AgentReadyArtifact,
  AnswerRecord,
  DecisionCandidate,
  DecisionCommit,
  ExpertDefault,
} from "@/lib/schemas";

/*
 * AUQ-3.3 deterministic layer (CI): the marginal-ask diff / pre-classification
 * / decision-fate rules must behave identically without any model. The live
 * harness reuses exactly these functions over real artifacts.
 */

function artifact(overrides: Partial<AgentReadyArtifact>): AgentReadyArtifact {
  return {
    schemaVersion: "3",
    objective: "Build a tool for students.",
    context: "",
    requirements: [],
    constraints: [],
    acceptanceCriteria: [],
    deliverables: [],
    decisions: [],
    prompterInterpretation: "A study helper.",
    executionStrategy: [],
    expertDefaults: [],
    unresolvedItems: [],
    ...overrides,
  };
}

function candidate(overrides: Partial<DecisionCandidate>): DecisionCandidate {
  return {
    id: "cand",
    decision: "Where should financial data live?",
    whyItMatters: "Forks the architecture.",
    userMustDecideBecause: "Trust decision.",
    competingDirections: ["Local-first desktop app", "Cloud service"],
    ...overrides,
  };
}

function record(commitId: string, decisionId: string, questionText: string, answerText: string): AnswerRecord {
  return {
    questionId: `q-${commitId}`,
    questionText,
    answer: { kind: "option", text: answerText, selectedOptionId: "opt-1" },
    answeredAt: "2026-09-09T00:00:00.000Z",
    commitId,
    decisionId,
    decisionText: questionText,
  };
}

function commit(commitId: string, decisionId: string, questionText: string, answerText: string): DecisionCommit {
  return {
    commitId,
    decisionId,
    decisionText: questionText,
    questionId: `q-${commitId}`,
    questionText,
    answer: { kind: "option", text: answerText, selectedOptionId: "opt-1" },
    committedAt: "2026-09-09T00:00:00.000Z",
  };
}

const defaults: ExpertDefault[] = [];

describe("marginal-ask snapshots", () => {
  it("captures compilable state deep-cloned from the session", () => {
    const state = emptySession();
    expect(snapshotAt(state, 0, "idea")).toBeNull();

    state.intent = {
      schemaVersion: "1",
      goal: "g",
      context: null,
      requirements: ["r1"],
      constraints: [],
      preferences: [],
      environment: null,
      integrations: [],
      acceptanceCriteria: [],
      decisions: [],
      unresolvedQuestions: [],
    };
    state.gapAssessment = { sufficientlyClear: true, remainingGaps: [] };
    const snap = snapshotAt(state, 0, "idea");
    expect(snap).not.toBeNull();
    expect(snap!.k).toBe(0);
    expect(snap!.origin).toBe("after-analysis");
    // Deep clone: mutating the session afterwards must not touch the snapshot.
    state.intent.requirements.push("r2");
    expect(snap!.intent.requirements).toEqual(["r1"]);
  });

  it("keys new commits by commitId", () => {
    const make = (commitId: string) => {
      const state = emptySession();
      state.intent = {
        schemaVersion: "1",
        goal: null,
        context: null,
        requirements: [],
        constraints: [],
        preferences: [],
        environment: null,
        integrations: [],
        acceptanceCriteria: [],
        decisions: [],
        unresolvedQuestions: [],
      };
      state.gapAssessment = { sufficientlyClear: true, remainingGaps: [] };
      state.history = [record(commitId, "d1", "Q1?", "A1")];
      return snapshotAt(state, 1, "idea")!;
    };
    const from = make("c-1");
    const to = make("c-1");
    const to2 = {
      ...to,
      history: [
        ...to.history,
        record("c-2", "d2", "Q2?", "A2"),
      ],
    };
    expect(commitsOf(from)).toHaveLength(1);
    expect(newCommitsBetween(from, to)).toHaveLength(0);
    expect(newCommitsBetween(from, to2).map((c) => c.commitId)).toEqual(["c-2"]);
  });
});

describe("marginal-ask artifact diff", () => {
  it("is empty for identical and reordered artifacts", () => {
    const a = artifact({
      requirements: ["Sync local todo.txt to GitHub", "Keep task order stable"],
      decisions: ["Deletion mirrors local removals"],
    });
    const b = artifact({
      requirements: ["Keep task order stable", "Sync local todo.txt to GitHub"],
      decisions: ["Deletion mirrors local removals"],
    });
    const diff = diffArtifacts(a, b);
    expect(diff.material).toBe(false);
    expect(diff.changedItems).toBe(0);
  });

  it("records real additions and removals per section", () => {
    const a = artifact({ requirements: ["Sync todo.txt"], unresolvedItems: ["old gap"] });
    const b = artifact({ requirements: ["Sync todo.txt", "Offline-first cache"], unresolvedItems: [] });
    const diff = diffArtifacts(a, b);
    expect(diff.material).toBe(true);
    expect(diff.sections).toContainEqual({
      section: "requirements",
      added: ["Offline-first cache"],
      removed: [],
    });
    expect(diff.sections).toContainEqual({
      section: "unresolvedItems",
      added: [],
      removed: ["old gap"],
    });
    expect(diff.changedItems).toBe(2);
  });

  it("treats near-paraphrase rewrites as unchanged", () => {
    const a = artifact({
      prompterInterpretation:
        "The user wants an offline-first study helper for university students revising for exams.",
    });
    const b = artifact({
      prompterInterpretation:
        "The user wants an offline-first study helper for university students revising for exams.",
    });
    expect(diffArtifacts(a, b).material).toBe(false);
  });

  it("reports scalar rewrites beyond paraphrase", () => {
    const a = artifact({ objective: "Build a tool for students." });
    const b = artifact({
      objective: "Build a K-12 math tutoring assistant with curriculum-aligned answers.",
    });
    const diff = diffArtifacts(a, b);
    expect(diff.material).toBe(true);
    expect(diff.scalarChanges.map((c) => c.section)).toEqual(["objective"]);
  });

  it("diffs expert default statements", () => {
    const a = artifact({ expertDefaults: [{ statement: "Use localStorage", rationale: "Local input." }] });
    const b = artifact({ expertDefaults: [{ statement: "Use IndexedDB", rationale: "Local input." }] });
    const diff = diffArtifacts(a, b);
    expect(diff.sections).toContainEqual({
      section: "expertDefaults",
      added: ["Use IndexedDB"],
      removed: ["Use localStorage"],
    });
  });
});

describe("marginal-ask classification", () => {
  it("REDUNDANT when nothing stable changed", () => {
    const assessment = classifyMarginalGain({
      fromK: 0,
      toK: 1,
      diff: diffArtifacts(artifact({}), artifact({})),
      newCommits: [],
    });
    expect(assessment.preClass).toBe("REDUNDANT");
    expect(assessment.manualReviewRequired).toBe(false);
  });

  it("HIGH when a new commit carries privacy/trust delta evidence", () => {
    const before = artifact({ decisions: [] });
    const after = artifact({ decisions: ["Where financial data lives — Local-only, everything stays on this device"] });
    const assessment = classifyMarginalGain({
      fromK: 0,
      toK: 1,
      diff: diffArtifacts(before, after),
      newCommits: [commit("c-1", "deployment-model", "Where should financial data live?", "Local-only — everything stays on this device")],
    });
    expect(assessment.preClass).toBe("HIGH");
    expect(assessment.highTopicHits.length).toBeGreaterThan(0);
  });

  it("MEDIUM + manual review when a new commit is only low-impact specificity", () => {
    const before = artifact({});
    const after = artifact({ requirements: ["Manage state with a library"] });
    const assessment = classifyMarginalGain({
      fromK: 1,
      toK: 2,
      diff: diffArtifacts(before, after),
      newCommits: [commit("c-2", "state-library", "Which state management library?", "Use a library")],
    });
    expect(assessment.preClass).toBe("MEDIUM");
    expect(assessment.manualReviewRequired).toBe(true);
    expect(assessment.lowTopicHits.length).toBeGreaterThan(0);
  });

  it("LOW when only Prompter-authored sections moved", () => {
    const before = artifact({ executionStrategy: ["Step 1"], prompterInterpretation: "Old." });
    const after = artifact({
      executionStrategy: ["Step 1", "Verify with a dry run"],
      prompterInterpretation: "Old, now with priorities.",
      unresolvedItems: ["frontier leftover"],
    });
    const assessment = classifyMarginalGain({
      fromK: 2,
      toK: 3,
      diff: diffArtifacts(before, after),
      newCommits: [],
    });
    expect(assessment.preClass).toBe("LOW");
  });

  it("HIGH when the objective is rewritten with a new commit", () => {
    const before = artifact({ objective: "Build a tool for students." });
    const after = artifact({
      objective: "Build a K-12 math tutoring assistant with curriculum-aligned answers.",
      decisions: ["Subject scope — math/STEM first"],
    });
    const assessment = classifyMarginalGain({
      fromK: 0,
      toK: 1,
      diff: diffArtifacts(before, after),
      newCommits: [commit("c-3", "subject-scope", "Which subjects first?", "Math/STEM")],
    });
    expect(assessment.preClass).toBe("HIGH");
    expect(assessment.reasons.join(" ")).toContain("objective");
  });
});

describe("marginal-ask decision fate", () => {
  it("explicit-unresolved is the designed fate via the frontier projection", () => {
    const cand = candidate({});
    const art = artifact({
      unresolvedItems: ["Where should financial data live?"],
    });
    const fate = classifyDecisionFate(cand, art);
    expect(fate.primaryFate).toBe("explicit-unresolved");
    expect(fate.leakIntoUserConfirmed).toBe(false);
  });

  it("flags a silent-assumption leak into user-confirmed sections", () => {
    const cand = candidate({
      decision: "Where should financial data live?",
      competingDirections: ["Local-first desktop app", "Cloud service with accounts"],
    });
    const art = artifact({
      requirements: ["A local-first desktop app with encrypted sync"],
      unresolvedItems: [],
    });
    const fate = classifyDecisionFate(cand, art);
    expect(fate.primaryFate).toBe("silently-assumed");
    expect(fate.leakIntoUserConfirmed).toBe(true);
  });

  it("expert-default fate for defaulted candidates", () => {
    const cand = candidate({ decision: "Which currency format should amounts use?" });
    const art = artifact({
      expertDefaults: [{ statement: "Use USD currency format", rationale: "Common default." }],
    });
    const fate = classifyDecisionFate(cand, art);
    expect(fate.primaryFate).toBe("expert-default");
  });

  it("downstream-agent-choice fate for delegated strategy items", () => {
    const cand = candidate({ decision: "Which polling interval should the watcher use?" });
    const art = artifact({
      executionStrategy: [
        "Pick a polling interval at the implementing agent's discretion; either approach works.",
      ],
    });
    const fate = classifyDecisionFate(cand, art);
    expect(fate.primaryFate).toBe("downstream-agent-choice");
    expect(fate.hits.some((h) => isDelegatedHit(h))).toBe(true);
  });

  it("absent when the artifact dropped the candidate entirely", () => {
    const cand = candidate({ decision: "Which quantum entropy source should be used?" });
    const fate = classifyDecisionFate(cand, artifact({}));
    expect(fate.primaryFate).toBe("absent");
    expect(fate.hits).toHaveLength(0);
  });
});

describe("marginal-ask artifact shape", () => {
  it("counts sections for the convergence curve", () => {
    const shape = shapeOf(
      artifact({
        decisions: ["d1", "d2"],
        requirements: ["r1"],
        expertDefaults: defaults.concat([{ statement: "s", rationale: "r" }]),
        unresolvedItems: ["u1", "u2", "u3"],
        executionStrategy: ["e1", "e2"],
        objective: "12345",
        prompterInterpretation: "1234567",
      }),
    );
    expect(shape).toEqual({
      decisions: 2,
      requirements: 1,
      constraints: 0,
      acceptanceCriteria: 0,
      expertDefaults: 1,
      unresolvedItems: 3,
      executionStrategy: 2,
      objectiveChars: 5,
      interpretationChars: 7,
    });
  });
});
