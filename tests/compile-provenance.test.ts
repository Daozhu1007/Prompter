import { describe, expect, it } from "vitest";
import { buildCompilationPrompt, COMMIT_AUTHORITY_RULES } from "@/lib/llm/prompts/compilation";
import { COMPILATION_SYSTEM } from "@/lib/llm/prompts/compilation";
import {
  isCommitReversal,
  isCommitUnsupported,
  negatedTokens,
  reconcileArtifact,
} from "@/lib/compiler/reconcile";
import {
  committedDecisions,
  emptyIntent,
  type AgentReadyArtifact,
  type AnswerRecord,
  type ClarificationQuestion,
  type DecisionCommit,
  type IntentState,
  type UserAnswer,
} from "@/lib/schemas";
import { sessionReducer, type SessionAction } from "@/lib/engine/reducer";
import { emptySession } from "@/lib/types";

/*
 * AUQ-2 Compile Provenance — engine-verified decision commits must reach the
 * compiler explicitly, back the user-confirmed provenance of committed
 * decisions directly (no lexical-traceability dependency), and make it
 * impossible for a candidate artifact to present a reversed user decision as
 * user-confirmed. Legacy sessions without commit fields keep the exact
 * pre-existing compilation/reconcile path.
 */

// ---------------------------------------------------------------------------
// Fixtures — a realistic local-vs-cloud decision, committed through AUQ-1
// ---------------------------------------------------------------------------

const IDEA = "I need a tool that helps me manage my study materials.";

const STORAGE_QUESTION: ClarificationQuestion = {
  id: "q-storage",
  question: "Where should study data be stored?",
  options: [
    { id: "opt-local", label: "Local storage", description: "Everything stays on this device." },
    { id: "opt-cloud", label: "Cloud storage", description: "Synced through a cloud server." },
  ],
  recommendedOptionId: "opt-local",
  addressesDecision: "d-storage",
};

const DECISION_TEXT = "Storage location for study data";

function optionAnswer(id: string, label: string, description: string): UserAnswer {
  return {
    kind: "option",
    text: `${label} — ${description}`,
    optionLabel: label,
    optionDescription: description,
    selectedOptionId: id,
  };
}

/** The AUQ-1 record the engine writes at updateOk for the LOCAL choice. */
function localCommitRecord(overrides: Partial<AnswerRecord> = {}): AnswerRecord {
  return {
    questionId: STORAGE_QUESTION.id,
    questionText: STORAGE_QUESTION.question,
    answer: optionAnswer(
      "opt-local",
      STORAGE_QUESTION.options[0].label,
      STORAGE_QUESTION.options[0].description!,
    ),
    answeredAt: "2026-09-08T00:00:00.000Z",
    commitId: "commit-local-1",
    decisionId: "d-storage",
    decisionText: DECISION_TEXT,
    ...overrides,
  };
}

function intentWithCommit(): IntentState {
  return {
    ...emptyIntent(),
    goal: "A private study-material manager",
    // The update pass mirrored the committed decision into the intent — the
    // AUQ-0 lexical trap: a contradicting candidate shares these tokens.
    constraints: ["Do not upload study data"],
  };
}

function candidateWith(requirements: string[]): AgentReadyArtifact {
  return {
    schemaVersion: "1",
    objective: "Build a study-material manager",
    context: "",
    requirements,
    constraints: [],
    acceptanceCriteria: [],
    deliverables: ["The study-material manager"],
    decisions: [],
    prompterInterpretation: "A local-first manager is assumed.",
    executionStrategy: ["Clarify the storage boundary before implementing sync."],
    expertDefaults: [],
    unresolvedItems: [],
  };
}

function reconcileWithCommits(candidate: AgentReadyArtifact, history: AnswerRecord[]) {
  return reconcileArtifact(candidate, intentWithCommit(), IDEA, null, history);
}

// ---------------------------------------------------------------------------
// Prompt protocol — the compiler is TOLD the authoritative commits
// ---------------------------------------------------------------------------

describe("compilation prompt — authoritative decision commits", () => {
  it("carries an explicit engine-verified commit block with the identity fields", () => {
    const prompt = buildCompilationPrompt({
      intent: intentWithCommit(),
      understanding: null,
      history: [localCommitRecord()],
      gaps: undefined,
      originalIdea: IDEA,
    });
    expect(prompt).toContain("Authoritative user decision commits (engine-verified, JSON):");
    expect(prompt).toContain('"decisionId": "d-storage"');
    expect(prompt).toContain('"decisionText": "Storage location for study data"');
    expect(prompt).toContain('"questionId": "q-storage"');
    expect(prompt).toContain('"selectedOptionId": "opt-local"');
    expect(prompt).toContain('"kind": "option"');
    expect(COMMIT_AUTHORITY_RULES).toContain("Never reverse a committed decision");
    expect(prompt).toContain("NOT user rejections");
    expect(COMPILATION_SYSTEM).toContain("engine-verified records of what the user explicitly decided");
  });

  it("marks custom-answer commits without inventing an option identity", () => {
    const record: AnswerRecord = {
      questionId: "q-cloud",
      questionText: "Should study data sync through the cloud?",
      answer: { kind: "custom", text: "No, keep everything local." },
      answeredAt: "2026-09-08T00:00:01.000Z",
      commitId: "commit-custom-1",
      decisionId: "d-cloud",
      decisionText: "Whether study data may be stored in the cloud",
    };
    const prompt = buildCompilationPrompt({
      intent: intentWithCommit(),
      understanding: null,
      history: [record],
      gaps: undefined,
      originalIdea: IDEA,
    });
    expect(prompt).toContain('"kind": "custom"');
    expect(prompt).toContain("No, keep everything local.");
    expect(prompt).not.toContain("selectedOptionId");
  });

  it("legacy history without commit fields produces no commit block", () => {
    const legacy: AnswerRecord = {
      questionId: "q1",
      questionText: "Earlier question?",
      answer: { kind: "custom", text: "an old answer" },
      answeredAt: "2026-09-01T00:00:00.000Z",
    };
    const prompt = buildCompilationPrompt({
      intent: intentWithCommit(),
      understanding: null,
      history: [legacy],
      gaps: undefined,
      originalIdea: IDEA,
    });
    expect(prompt).not.toContain("Authoritative user decision commits");
  });
});

// ---------------------------------------------------------------------------
// Reconcile consumes commits — Phase 7 conflict regression (AUQ-0 sealed)
// ---------------------------------------------------------------------------

describe("conflict regression — commits cannot be reversed by the candidate artifact", () => {
  it("AUQ-0 fixture sealed: a negated commitment kills its lexical inversion outright", () => {
    // The user's own answer words: "No — do not upload study data."
    const history = [
      localCommitRecord({
        answer: {
          kind: "option",
          text: "Local storage — No, do not upload study data.",
          optionLabel: "Local storage",
          optionDescription: "Everything stays on this device.",
          selectedOptionId: "opt-local",
        },
      }),
    ];
    const artifact = reconcileWithCommits(
      candidateWith(["Upload study data to a public server"]),
      history,
    );
    // Not user-confirmed — in fact not present anywhere normative at all.
    expect(artifact.requirements).toEqual([]);
    // The only constraint is the user's OWN authoritative intent constraint,
    // restored verbatim by the existing authority-restore path.
    expect(artifact.constraints).toEqual(["Do not upload study data"]);
    expect(artifact.decisions).not.toContain("Upload study data to a public server");
    expect(artifact.expertDefaults).toEqual([]); // reversals are dropped, not laundered
    // And the committed decision itself stands in the artifact.
    expect(artifact.decisions.some((d) => d.includes("do not upload study data"))).toBe(true);
  });

  it("user chooses local / candidate claims cloud: claimed cloud is not user-confirmed", () => {
    const artifact = reconcileWithCommits(
      candidateWith(["Sync study data to a cloud server for backup"]),
      [localCommitRecord()],
    );
    expect(artifact.requirements).toEqual([]);
    // Demoted, visible, and honestly labelled — never user-confirmed.
    expect(
      artifact.expertDefaults.some(
        (entry) =>
          entry.statement === "Sync study data to a cloud server for backup" &&
          entry.rationale.includes("Not supported by your committed decision"),
      ),
    ).toBe(true);
    expect(artifact.decisions.some((d) => d.includes("Local storage"))).toBe(true);
  });

  it("user chooses MVP simplicity / candidate claims advanced configurability", () => {
    const history = [
      localCommitRecord({
        questionId: "q-config",
        questionText: "How configurable should the first version be?",
        decisionText: "Configuration depth of the first version",
        answer: optionAnswer(
          "opt-minimal",
          "Keep it minimal",
          "Ship the simplest working MVP",
        ),
      }),
    ];
    const artifact = reconcileWithCommits(
      candidateWith(["Provide advanced configurability for power users"]),
      history,
    );
    expect(artifact.requirements).toEqual([]);
    expect(artifact.expertDefaults.some((entry) => entry.statement.includes("advanced configurability"))).toBe(
      true,
    );
  });

  it("option A selected / candidate claims the decision with the other option's meaning", () => {
    const history = [
      localCommitRecord({
        questionId: "q-editing",
        questionText: "How should the material library behave?",
        decisionText: "Editability of the study-material library",
        answer: optionAnswer(
          "opt-archive",
          "Read-only archive",
          "Nothing in the library ever gets modified",
        ),
      }),
    ];
    const artifact = reconcileWithCommits(
      candidateWith(["Materials stay fully editable with live rewrites"]),
      history,
    );
    expect(artifact.requirements).toEqual([]);
  });

  it("a faithful rephrase of the committed choice stays user-confirmed", () => {
    const artifact = reconcileWithCommits(
      candidateWith(["All study data stays on the local device"]),
      [localCommitRecord()],
    );
    expect(artifact.requirements).toEqual(["All study data stays on the local device"]);
    expect(artifact.expertDefaults).toEqual([]);
  });

  it("items unrelated to any committed decision topic pass untouched", () => {
    const artifact = reconcileWithCommits(
      candidateWith(["Tag study materials by course and week"]),
      [localCommitRecord()],
    );
    expect(artifact.requirements).toEqual(["Tag study materials by course and week"]);
  });

  it("explicit rejection rides a custom commit into the artifact (no rejection type needed)", () => {
    const history: AnswerRecord[] = [
      {
        questionId: "q-cloud",
        questionText: "Should study data sync through the cloud?",
        answer: { kind: "custom", text: "No, keep everything local." },
        answeredAt: "2026-09-08T00:00:01.000Z",
        commitId: "commit-custom-1",
        decisionId: "d-cloud",
        decisionText: "Whether study data may be stored in the cloud",
      },
    ];
    const artifact = reconcileWithCommits(
      candidateWith(["Store study data in cloud storage"]),
      history,
    );
    // The rejected direction is not user-confirmed...
    expect(artifact.requirements).toEqual([]);
    // ...and the user's explicit rejection IS in the artifact, verbatim.
    expect(
      artifact.decisions.some((d) => d.includes("No, keep everything local.")),
    ).toBe(true);
  });

  it("unselected options are never auto-promoted to rejections", () => {
    // The commit records ONLY the local choice; nothing in the artifact may
    // claim the user rejected cloud sync (they merely did not choose it).
    const artifact = reconcileWithCommits(candidateWith([]), [localCommitRecord()]);
    const rendered = JSON.stringify(artifact);
    expect(rendered).not.toContain("rejected");
    expect(rendered.toLowerCase()).not.toContain("no cloud");
  });
});

// ---------------------------------------------------------------------------
// Commit guard semantics (unit level)
// ---------------------------------------------------------------------------

describe("commit guard primitives", () => {
  const noUserContent: string[] = [];
  it("negation scoping marks only what follows the cue", () => {
    const negated = negatedTokens("No — do not upload study data anywhere.");
    expect(negated.has("upload")).toBe(true);
    expect(negated.has("study")).toBe(true);
    expect(negated.has("data")).toBe(true);
    expect(negatedTokens("Local storage — everything stays on this device.").size).toBe(0);
  });

  it("topic-anchored without positive-choice overlap is unsupported; choice overlap excuses it", () => {
    const guard = {
      topic: tokenSetOf("Storage location for study data Where should study data be stored?"),
      choicePositive: tokenSetOf("Local storage Everything stays on this device"),
      choiceNegated: new Set<string>(),
    };
    expect(isCommitUnsupported("Sync study data to a cloud server", guard, noUserContent)).toBe(true);
    expect(isCommitUnsupported("All study data stays on this device", guard, noUserContent)).toBe(false);
    expect(isCommitReversal("Sync study data to a cloud server", guard, noUserContent)).toBe(false);
  });

  it("independently grounded topic-adjacent items stay user-confirmed", () => {
    const guard = {
      topic: tokenSetOf("Storage location for study data Where should study data be stored?"),
      choicePositive: tokenSetOf("Local storage Everything stays on this device"),
      choiceNegated: new Set<string>(),
    };
    const userContent = ["I need a tool that helps me manage my study materials."];
    expect(
      isCommitUnsupported("Tag study materials by course and week", guard, userContent),
    ).toBe(false);
    // Without that independent evidence, the same shape is unsupported.
    expect(isCommitUnsupported("Tag study materials by course and week", guard, noUserContent)).toBe(
      true,
    );
  });

  it("negated choice vocabulary with no positive overlap is a reversal", () => {
    const guard = {
      topic: tokenSetOf("Storage location for study data Where should study data be stored?"),
      choicePositive: tokenSetOf("Local storage Everything stays on this device"),
      choiceNegated: negatedTokens("No, do not upload study data."),
    };
    expect(isCommitReversal("Upload study data to a public server", guard, noUserContent)).toBe(true);
    expect(isCommitReversal("All study data stays on this device", guard, noUserContent)).toBe(false);
  });

  it("empty or off-topic items are never flagged", () => {
    const guard = {
      topic: tokenSetOf("Storage location for study data"),
      choicePositive: tokenSetOf("Local storage"),
      choiceNegated: new Set<string>(),
    };
    expect(isCommitUnsupported("", guard, noUserContent)).toBe(false);
    expect(isCommitUnsupported("Totally unrelated wording here", guard, noUserContent)).toBe(false);
  });
});

function tokenSetOf(text: string): Set<string> {
  return new Set(text.toLowerCase().split(/\s+/));
}

// ---------------------------------------------------------------------------
// Commit injection — authoritative without the lexical gate
// ---------------------------------------------------------------------------

describe("commit injection", () => {
  it("a committed decision appears in decisions even when the candidate omitted it", () => {
    const artifact = reconcileWithCommits(candidateWith([]), [localCommitRecord()]);
    expect(artifact.decisions).toEqual([
      `${DECISION_TEXT} — Local storage — Everything stays on this device.`,
    ]);
  });

  it("a candidate item equal to the commit does not duplicate it", () => {
    const artifact = reconcileWithCommits(
      { ...candidateWith([]), decisions: [`${DECISION_TEXT} — Local storage — Everything stays on this device.`] },
      [localCommitRecord()],
    );
    expect(artifact.decisions).toHaveLength(1);
  });

  it("the injected item is never demoted by the traceability gate", () => {
    // decisionText vocabulary (Prompter-authored framing) alone would fail
    // isTraceable against userContent — the commit makes it authoritative.
    const commits = committedDecisions([localCommitRecord()]);
    expect(commits).toHaveLength(1);
    const artifact = reconcileWithCommits(candidateWith([]), [localCommitRecord()]);
    expect(artifact.decisions[0]).toContain(DECISION_TEXT);
  });
});

// ---------------------------------------------------------------------------
// Back / recompile — a revoked commit loses compile authority entirely
// ---------------------------------------------------------------------------

describe("Back / re-answer — revoked commits never reach the compile provenance", () => {
  const gapsOpen = {
    sufficientlyClear: false,
    remainingGaps: ["Direction?"],
    remainingCriticalDimensions: ["goal"],
  };
  const understanding = {
    workingTheory: "A provisional working theory.",
    decisionFrontier: [
      {
        id: "d-storage",
        decision: DECISION_TEXT,
        whyItMatters: "It changes the outcome.",
        competingDirections: ["Local", "Cloud"],
      },
    ],
  };
  // AUQ-3 no-re-ask: after the storage decision commits, the scripted update
  // contributes a FRESH open decision for the next question to bind (the old
  // fixture re-asked d-storage, which the engine now strips).
  const understandingAfterStorage = {
    workingTheory: "Storage resolved; the export question opens.",
    decisionFrontier: [
      {
        id: "d-export",
        decision: "How should exports work?",
        whyItMatters: "It decides the output layer.",
        competingDirections: ["Markdown", "JSON"],
      },
    ],
  };
  const question: ClarificationQuestion = STORAGE_QUESTION;
  const nextQuestion: ClarificationQuestion = {
    ...STORAGE_QUESTION,
    id: "q-next",
    question: "How should exports work?",
    addressesDecision: "d-export",
  };

  function run(state: ReturnType<typeof emptySession>, actions: SessionAction[]) {
    return actions.reduce(sessionReducer, state);
  }

  function answer(id: string, label: string, description: string): UserAnswer {
    return optionAnswer(id, label, description);
  }

  it("commit A → compile payload → Back → commit B → only B is authoritative", () => {
    let state = run(emptySession(), [
      { type: "start", idea: IDEA },
      {
        type: "analysisOk",
        intent: intentWithCommit(),
        understanding,
        gaps: gapsOpen,
      },
      { type: "questionOk", question },
    ]);
    state = run(state, [
      { type: "answer", answer: answer("opt-local", "Local storage", "Everything stays on this device.") },
      {
        type: "updateOk",
        intent: intentWithCommit(),
        understanding: understandingAfterStorage,
        gaps: gapsOpen,
        cap: 12,
      },
      // The loop asks the NEXT fresh decision — Back is only valid from
      // waitingForUser.
      { type: "questionOk", question: nextQuestion },
    ]);
    const commitA = committedDecisions(state.history);
    expect(commitA).toHaveLength(1);
    expect(commitA[0].answer.selectedOptionId).toBe("opt-local");

    // The pre-Back compile payload carries A.
    const promptA = buildCompilationPrompt({
      intent: state.intent!,
      understanding: state.understanding,
      history: state.history,
      gaps: undefined,
      originalIdea: IDEA,
    });
    expect(promptA).toContain('"selectedOptionId": "opt-local"');

    // Back → replacement answer → NEW commit for the same decision.
    state = run(state, [{ type: "back" }]);
    state = run(state, [
      { type: "answer", answer: answer("opt-cloud", "Cloud storage", "Synced through a cloud server.") },
      { type: "updateOk", intent: intentWithCommit(), gaps: gapsOpen, cap: 12 },
    ]);
    const commits = committedDecisions(state.history);
    expect(commits).toHaveLength(1);
    expect(commits[0].answer.selectedOptionId).toBe("opt-cloud");
    expect(commits[0].commitId).not.toBe(commitA[0].commitId);

    // The post-Back compile payload: B in, A structurally gone.
    const promptB = buildCompilationPrompt({
      intent: state.intent!,
      understanding: state.understanding,
      history: state.history,
      gaps: undefined,
      originalIdea: IDEA,
    });
    expect(promptB).toContain('"selectedOptionId": "opt-cloud"');
    expect(promptB).not.toContain('"opt-local"');
    expect(promptB).not.toContain(commitA[0].commitId);
    expect(promptB).not.toContain("Everything stays on this device");

    // And the reconciled artifact backs CLOUD, not LOCAL.
    const artifact = reconcileArtifact(
      candidateWith([]),
      state.intent!,
      IDEA,
      state.understanding,
      state.history,
    );
    expect(artifact.decisions.some((d) => d.includes("Cloud storage"))).toBe(true);
    expect(artifact.decisions.some((d) => d.includes("Local storage"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Legacy compatibility — no commit fields, no behavioral change
// ---------------------------------------------------------------------------

describe("legacy compatibility", () => {
  it("pre-commit history keeps the existing reconcile path (no guards, no injection)", () => {
    const legacy: AnswerRecord = {
      questionId: "q1",
      questionText: "Earlier question?",
      answer: { kind: "custom", text: "an old answer" },
      answeredAt: "2026-09-01T00:00:00.000Z",
    };
    const candidate = candidateWith(["Upload study data to a public server"]);
    const artifact = reconcileArtifact(candidate, intentWithCommit(), IDEA, null, [legacy]);
    // The AUQ-0 lexical hole is intentionally preserved for legacy sessions —
    // additive migration, no fabricated commits.
    expect(artifact.requirements).toEqual(["Upload study data to a public server"]);
    expect(artifact.decisions).toEqual([]);
    expect(artifact.expertDefaults).toEqual([]);
  });

  it("undefined history behaves exactly as before", () => {
    const artifact = reconcileArtifact(
      candidateWith(["Manage study materials by course and week"]),
      { ...emptyIntent(), goal: "G" },
      IDEA,
      null,
      undefined,
    );
    expect(artifact.requirements).toEqual(["Manage study materials by course and week"]);
    expect(artifact.decisions).toEqual([]);
  });

  it("authority layers are untouched: working theory stays interpretation, expert defaults stay defaults", () => {
    const understanding = {
      workingTheory: "The user wants local-first study tooling.",
      decisionFrontier: [],
    };
    const candidate: AgentReadyArtifact = {
      ...candidateWith(["All study data stays on the local device"]),
      prompterInterpretation: "Candidate interpretation",
      expertDefaults: [
        { statement: "Use SQLite for storage", rationale: "Zero-config default." },
      ],
      executionStrategy: ["Profile before optimizing."],
    };
    const artifact = reconcileArtifact(
      candidate,
      intentWithCommit(),
      IDEA,
      understanding,
      [localCommitRecord()],
    );
    // The freshest working theory owns prompterInterpretation — a commit does
    // not promote it, and it never leaks into user-confirmed sections.
    expect(artifact.prompterInterpretation).toBe("The user wants local-first study tooling.");
    expect(artifact.requirements.every((r) => !r.includes("local-first study tooling"))).toBe(true);
    expect(artifact.expertDefaults.some((d) => d.statement === "Use SQLite for storage")).toBe(true);
    expect(artifact.executionStrategy).toEqual(["Profile before optimizing."]);
  });
});
