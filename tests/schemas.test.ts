import { describe, expect, it } from "vitest";
import {
  clarificationQuestionSchema,
  emptyIntent,
  gapAssessmentSchema,
  intentSchema,
  normalizeAgentReadyArtifact,
  normalizeClarificationQuestion,
  normalizeGapAssessment,
  normalizeIntent,
  normalizeQuestionResult,
  wireAgentReadyArtifactSchema,
  wireClarificationQuestionSchema,
  wireGapAssessmentSchema,
  wireIntentSchema,
  wireQuestionResultSchema,
  sessionSchema,
  userAnswerSchema,
} from "@/lib/schemas";

const validIntent = {
  schemaVersion: "1",
  goal: "Build a study-material manager",
  context: null,
  requirements: ["Organize materials by course"],
  constraints: [],
  preferences: [],
  environment: null,
  integrations: [],
  acceptanceCriteria: [],
  decisions: [],
  unresolvedQuestions: ["Target platform?"],
};

describe("intent schema (app layer)", () => {
  it("accepts a fully valid intent state", () => {
    const parsed = intentSchema.parse(validIntent);
    expect(parsed.goal).toBe("Build a study-material manager");
  });

  it("rejects an intent with an array field holding non-strings", () => {
    expect(() => intentSchema.parse({ ...validIntent, requirements: [42] })).toThrow();
  });

  it("rejects an intent missing required keys", () => {
    const { requirements, ...incomplete } = validIntent;
    void requirements;
    expect(() => intentSchema.parse(incomplete)).toThrow();
  });
});

describe("wire intent schema + normalization", () => {
  it("accepts a model response that omits fields and fills safe defaults", () => {
    const raw = wireIntentSchema.parse({ goal: "Something vague" });
    const intent = normalizeIntent(raw);
    expect(intent.goal).toBe("Something vague");
    expect(intent.schemaVersion).toBe("1");
    expect(intent.requirements).toEqual([]);
    expect(intent.context).toBeNull();
  });

  it("keeps unknown information unknown instead of inventing it", () => {
    const intent = normalizeIntent(wireIntentSchema.parse({}));
    expect(intent.goal).toBeNull();
    expect(intent.decisions).toEqual([]);
  });
});

describe("clarification question validation", () => {
  const option = (id: string) => ({ id, label: `Label ${id}` });

  const question = {
    id: "q1",
    question: "What matters most?",
    options: [option("a"), option("b"), option("c")],
    recommendedOptionId: "b",
  };

  it("accepts a valid question with a recommendation pointing at an existing option", () => {
    expect(clarificationQuestionSchema.parse(question)).toBeTruthy();
  });

  it("rejects fewer than 2 options at the wire layer", () => {
    expect(() =>
      wireClarificationQuestionSchema.parse({ ...question, options: [option("a")] }),
    ).toThrow();
  });

  it("rejects more than 5 options at the wire layer", () => {
    const six = ["a", "b", "c", "d", "e", "f"].map(option);
    expect(() => wireClarificationQuestionSchema.parse({ ...question, options: six })).toThrow();
  });

  it("rejects a recommendation that references a non-existent option", () => {
    expect(() =>
      clarificationQuestionSchema.parse({ ...question, recommendedOptionId: "nope" }),
    ).toThrow();
  });

  it("normalization drops an invalid recommendation instead of failing the whole question", () => {
    const normalized = normalizeClarificationQuestion(
      wireClarificationQuestionSchema.parse({ ...question, recommendedOptionId: "nope" }),
    );
    expect(normalized.recommendedOptionId).toBeUndefined();
    expect(normalized.options).toHaveLength(3);
  });

  it("normalization trims empty descriptions to undefined", () => {
    const normalized = normalizeClarificationQuestion(
      wireClarificationQuestionSchema.parse({
        ...question,
        options: [
          { id: "a", label: "A", description: "  " },
          { id: "b", label: "B" },
        ],
      }),
    );
    expect(normalized.options[0].description).toBeUndefined();
    expect(normalized.options[1].description).toBeUndefined();
  });
});

describe("wire envelope contract for question results", () => {
  const option = (id: string) => ({ id, label: `Label ${id}` });

  const appQuestion = {
    id: "q1",
    question: "What matters most?",
    options: [option("a"), option("b"), option("c")],
    recommendedOptionId: "b",
  };

  it("keeps `question` a string at the application layer — a nested object is rejected", () => {
    expect(() =>
      clarificationQuestionSchema.parse({ ...appQuestion, question: { text: "What?" } }),
    ).toThrow();
  });

  it("requires `question` to be an object at the wire envelope layer — a bare flat question is rejected", () => {
    // The envelope slot and the inner field share the name `question`; the
    // app-level flat shape can therefore never satisfy the wire schema. This
    // is what made the unwrapped server response fail client-side validation
    // with `path: ["question"], expected object, received string`.
    expect(() => wireQuestionResultSchema.parse(appQuestion)).toThrow();
    const issues = wireQuestionResultSchema.safeParse(appQuestion).error?.issues ?? [];
    expect(issues).toEqual([
      expect.objectContaining({ path: ["question"], code: "invalid_type", expected: "object" }),
    ]);
  });

  it("re-validates and re-normalizes an already-normalized envelope idempotently", () => {
    // Server path: normalizeQuestionResult(model output) → { question } →
    // client path: normalizeQuestionResult(API response) again. The second
    // pass must be a no-op, not a failure.
    const once = normalizeQuestionResult({ question: appQuestion });
    const twice = normalizeQuestionResult({ question: once });
    expect(twice).toEqual(once);
    expect(clarificationQuestionSchema.parse(twice)).toBeTruthy();
  });
});

describe("gap assessment + artifact schemas", () => {
  it("validates a gap assessment", () => {
    const gaps = gapAssessmentSchema.parse({
      sufficientlyClear: false,
      remainingGaps: ["Objective?", "Platform?"],
    });
    expect(gaps.remainingGaps).toHaveLength(2);
  });

  it("normalizes completeness into [0,1] and keeps critical dimensions optional", () => {
    const padded = normalizeGapAssessment(
      wireGapAssessmentSchema.parse({
        sufficientlyClear: false,
        remainingGaps: ["Scope?"],
        remainingCriticalDimensions: ["scope"],
        completeness: 1.7,
      }),
    );
    expect(padded.completeness).toBe(1);
    expect(padded.remainingCriticalDimensions).toEqual(["scope"]);

    // Omission ≠ "no critical dimensions": the field must stay undefined so
    // termination falls back to the remainingGaps behavior.
    const omitted = normalizeGapAssessment(
      wireGapAssessmentSchema.parse({ sufficientlyClear: false, remainingGaps: ["Scope?"] }),
    );
    expect(omitted.remainingCriticalDimensions).toBeUndefined();
    expect(omitted.completeness).toBeUndefined();

    const empty = normalizeGapAssessment(
      wireGapAssessmentSchema.parse({
        sufficientlyClear: false,
        remainingGaps: ["Color?"],
        remainingCriticalDimensions: [],
      }),
    );
    expect(empty.remainingCriticalDimensions).toEqual([]);
  });

  it("drops blank entries from remainingCriticalDimensions", () => {
    const gaps = normalizeGapAssessment(
      wireGapAssessmentSchema.parse({
        sufficientlyClear: false,
        remainingGaps: [],
        remainingCriticalDimensions: ["goal", "  "],
      }),
    );
    expect(gaps.remainingCriticalDimensions).toEqual(["goal"]);
  });

  it("requires a non-empty objective in the artifact", () => {
    expect(() =>
      wireAgentReadyArtifactSchema.parse({
        objective: "",
        requirements: [],
      }),
    ).toThrow();
  });

  it("normalizes an artifact that omits list fields", () => {
    const artifact = normalizeAgentReadyArtifact(
      wireAgentReadyArtifactSchema.parse({
        objective: "Do the thing",
        prompterInterpretation: "The task is to do the thing safely.",
        executionStrategy: ["Inspect the current state.", "Verify the result."],
      }),
    );
    expect(artifact.objective).toBe("Do the thing");
    expect(artifact.expertDefaults).toEqual([]);
    expect(artifact.unresolvedItems).toEqual([]);
  });

  it("normalizes expert defaults: trims fields and drops a blank dimension", () => {
    const artifact = normalizeAgentReadyArtifact(
      wireAgentReadyArtifactSchema.parse({
        objective: "Do the thing",
        prompterInterpretation: "The task is to do the thing safely.",
        executionStrategy: ["Inspect the current state.", "Verify the result."],
        expertDefaults: [
          {
            dimension: "  edge-cases  ",
            statement: "  Retry failed saves once.  ",
            rationale: " Data loss is the main failure mode. ",
          },
          { statement: "  ", rationale: "empty statement must not crash normalization" },
        ],
      }),
    );
    expect(artifact.expertDefaults).toHaveLength(1);
    expect(artifact.expertDefaults[0]).toEqual({
      dimension: "edge-cases",
      statement: "Retry failed saves once.",
      rationale: "Data loss is the main failure mode.",
    });
  });

  it("rejects an expert default without a rationale at the wire layer", () => {
    expect(() =>
      wireAgentReadyArtifactSchema.parse({
        objective: "Do the thing",
        prompterInterpretation: "The task is to do the thing safely.",
        executionStrategy: ["Inspect the current state.", "Verify the result."],
        expertDefaults: [{ statement: "Some default" }],
      }),
    ).toThrow();
  });
});

describe("session schema", () => {
  it("round-trips a persisted session", () => {
    const session = {
      phase: "waitingForUser",
      attempt: 3,
      originalIdea: "An idea",
      intent: validIntent,
      currentQuestion: {
        id: "q1",
        question: "What matters most?",
        options: [
          { id: "a", label: "A" },
          { id: "b", label: "B" },
        ],
      },
      pendingAnswer: null,
      history: [
        {
          questionId: "q0",
          questionText: "Earlier question?",
          answer: { kind: "custom" as const, text: "My answer" },
          answeredAt: "2026-08-31T00:00:00.000Z",
        },
      ],
      gapAssessment: { sufficientlyClear: false, remainingGaps: ["Platform?"] },
      artifact: null,
      artifactMarkdown: null,
      reshuffleCount: 1,
      error: null,
    };
    expect(sessionSchema.parse(session)).toBeTruthy();
  });

  it("rejects an invalid answer kind", () => {
    expect(() => userAnswerSchema.parse({ kind: "voice", text: "hello" })).toThrow();
  });
});
