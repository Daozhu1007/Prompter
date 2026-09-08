import { describe, expect, it } from "vitest";
import { runMockOperation } from "@/lib/llm/mock";
import {
  emptyIntent,
  normalizeAgentReadyArtifact,
  normalizeAnalysisResult,
  normalizeQuestionResult,
  wireArtifactResultSchema,
} from "@/lib/schemas";
import type {
  AnswerRecord,
  ClarificationQuestion,
  GapAssessment,
  IntentState,
  UnderstandingState,
} from "@/lib/schemas";

const IDEA = "I want to build a tool that helps students manage their study materials.";

async function analyze(idea: string) {
  const result = await runMockOperation("analyzeIdea", { idea });
  return normalizeAnalysisResult(result);
}

async function ask(input: {
  originalIdea: string;
  intent: IntentState;
  understanding: UnderstandingState | null;
  gaps: GapAssessment;
  history: AnswerRecord[];
}, reshuffle = false) {
  const result = await runMockOperation("generateQuestion", { ...input, reshuffle });
  return normalizeQuestionResult(result);
}

async function answer(input: {
  originalIdea: string;
  intent: IntentState;
  understanding: UnderstandingState | null;
  gaps: GapAssessment;
  history: AnswerRecord[];
  question: ClarificationQuestion;
}, userAnswer: { kind: "option" | "custom"; text: string; optionLabel?: string; selectedOptionId?: string }) {
  const result = await runMockOperation("updateIntent", { ...input, answer: userAnswer });
  return normalizeAnalysisResult(result);
}

describe("mock analyzeIdea", () => {
  it("preserves the original evidence and seeds one generic decision", async () => {
    const { intent, understanding, gaps } = await analyze(IDEA);
    // Evidence preservation, not keyword-parsed fields (§12: the offline mock
    // must not pretend to understand the domain).
    expect(intent.goal).toBe(IDEA);
    expect(understanding.workingTheory).toContain("study materials");
    expect(understanding.decisionFrontier).toHaveLength(1);
    expect(gaps.sufficientlyClear).toBe(false);
    expect(gaps.remainingGaps).toHaveLength(1);
    expect(gaps.remainingCriticalDimensions?.length).toBeGreaterThan(0);
  });

  it("is semantic-neutral: the same generic decision for vague and detailed input", async () => {
    const vague = await analyze(IDEA);
    const detailed = await analyze(
      "I want a local CLI tool that scans my courses folder each morning, indexes every PDF and note by course and week, " +
        "lets me search with fuzzy matching, keeps an index cache between runs, and exports a daily digest as markdown — " +
        "no GUI is needed and it must run offline on Windows without any external services or accounts.",
    );
    // Input length/detail must NOT change the mock's judgment (no length
    // heuristic masquerading as understanding).
    expect(detailed.gaps.sufficientlyClear).toBe(vague.gaps.sufficientlyClear);
    expect(detailed.understanding.decisionFrontier[0].id).toBe(
      vague.understanding.decisionFrontier[0].id,
    );
  });

  it("requests research only for the scripted [research] marker", async () => {
    // Default: the offline mock never asks for research.
    const plain = await analyze(IDEA);
    expect(plain.researchNeed?.needed).toBe(false);

    // The literal marker scripts the semantic decision; queries come from
    // the idea text (the schema caps them at two).
    const scripted = await analyze(
      "Pick a note storage backend. [research] markdown vs sqlite for notes; note apps 2026",
    );
    expect(scripted.researchNeed?.needed).toBe(true);
    expect(scripted.researchNeed?.queries).toEqual([
      "markdown vs sqlite for notes",
      "note apps 2026",
    ]);

    // More than two segments still clamps to the alpha cap.
    const clamped = await analyze("[research] a; b; c; d");
    expect(clamped.researchNeed?.queries).toHaveLength(2);
  });
});

describe("mock question generation", () => {
  it("produces a valid question with 2–5 options and a recommendation", async () => {
    const first = await analyze(IDEA);
    const question = await ask({
      originalIdea: IDEA,
      intent: first.intent,
      understanding: first.understanding,
      gaps: first.gaps,
      history: [],
    });
    expect(question.question.length).toBeGreaterThan(0);
    expect(question.options.length).toBeGreaterThanOrEqual(2);
    expect(question.options.length).toBeLessThanOrEqual(5);
    expect(question.recommendedOptionId).toBeDefined();
    expect(question.addressesDecision).toBe(first.understanding.decisionFrontier[0].id);
  });

  it("does not repeat a decision the user already resolved", async () => {
    const first = await analyze(IDEA);
    const q1 = await ask({
      originalIdea: IDEA,
      intent: first.intent,
      understanding: first.understanding,
      gaps: first.gaps,
      history: [],
    });
    const updated = await answer(
      {
        originalIdea: IDEA,
        intent: first.intent,
        understanding: first.understanding,
        gaps: first.gaps,
        history: [],
        question: q1,
      },
      { kind: "option", text: q1.options[0].label, optionLabel: q1.options[0].label, selectedOptionId: q1.options[0].id },
    );
    expect(updated.understanding.decisionFrontier.map((d) => d.id)).not.toContain(q1.addressesDecision);
    expect(updated.understanding.decisionFrontier).toHaveLength(0);
    expect(updated.gaps.sufficientlyClear).toBe(true);
  });

  it("reshuffle returns different options while the decision is unchanged", async () => {
    const first = await analyze(IDEA);
    const context = {
      originalIdea: IDEA,
      intent: first.intent,
      understanding: first.understanding,
      gaps: first.gaps,
      history: [] as AnswerRecord[],
    };
    const q1 = await ask(context);
    const alt = await ask(context, true);
    expect(alt.addressesDecision).toBe(q1.addressesDecision);
    expect(alt.options.map((o) => o.label)).not.toEqual(q1.options.map((o) => o.label));
  });
});

describe("mock intent update", () => {
  it("records the decision, extends the theory, and clears the frontier", async () => {
    const first = await analyze(IDEA);
    const question = await ask({
      originalIdea: IDEA,
      intent: first.intent,
      understanding: first.understanding,
      gaps: first.gaps,
      history: [],
    });
    const updated = await answer(
      {
        originalIdea: IDEA,
        intent: first.intent,
        understanding: first.understanding,
        gaps: first.gaps,
        history: [],
        question,
      },
      { kind: "custom", text: "It should mainly organize PDFs by course" },
    );
    expect(updated.intent.decisions).toHaveLength(1);
    expect(updated.intent.decisions[0]).toContain("organize PDFs by course");
    // The chosen direction is user-established; the theory stays provisional.
    expect(updated.understanding.workingTheory).toContain("organize PDFs by course");
    expect(updated.gaps.remainingGaps).not.toContain(question.addressesGap);
    expect(updated.gaps.remainingCriticalDimensions).toEqual([]);
  });
});

describe("mock full loop", () => {
  it("resolves the frontier decision and compiles a valid artifact with vNext provenance", async () => {
    const first = await analyze(IDEA);
    const question = await ask({
      originalIdea: IDEA,
      intent: first.intent,
      understanding: first.understanding,
      gaps: first.gaps,
      history: [],
    });
    const updated = await answer(
      {
        originalIdea: IDEA,
        intent: first.intent,
        understanding: first.understanding,
        gaps: first.gaps,
        history: [],
        question,
      },
      { kind: "option", text: question.options[0].label, optionLabel: question.options[0].label, selectedOptionId: question.options[0].id },
    );

    // The deterministic loop terminates: no unresolved decision left to ask.
    expect(updated.understanding.decisionFrontier).toHaveLength(0);
    expect(updated.gaps.sufficientlyClear).toBe(true);

    const compiled = await runMockOperation("compileArtifact", {
      intent: updated.intent,
      understanding: updated.understanding,
      history: [
        {
          questionId: question.id,
          questionText: question.question,
          answer: { kind: "option", text: question.options[0].label, optionLabel: question.options[0].label, selectedOptionId: question.options[0].id },
          answeredAt: "2026-09-04T00:00:00.000Z",
        },
      ],
      gaps: updated.gaps,
      originalIdea: IDEA,
    });
    const artifact = normalizeAgentReadyArtifact(wireArtifactResultSchema.parse(compiled).artifact);
    expect(artifact.objective).toBe(IDEA);
    expect(artifact.prompterInterpretation).toBe(updated.understanding.workingTheory);
    expect(artifact.executionStrategy.length).toBeGreaterThanOrEqual(2);
    expect(artifact.decisions).toHaveLength(1);
    // Every fronted decision was answered → nothing left unresolved.
    expect(artifact.unresolvedItems).toHaveLength(0);
  });

  it("keeps genuinely open items when the user stops early (Done)", async () => {
    const first = await analyze(IDEA);
    // Done from the question screen: the frontier was never resolved.
    const question = await ask({
      originalIdea: IDEA,
      intent: first.intent,
      understanding: first.understanding,
      gaps: first.gaps,
      history: [],
    });
    const compiled = await runMockOperation("compileArtifact", {
      intent: first.intent,
      understanding: first.understanding,
      history: [],
      gaps: first.gaps,
      originalIdea: IDEA,
    });
    const artifact = normalizeAgentReadyArtifact(wireArtifactResultSchema.parse(compiled).artifact);
    expect(artifact.unresolvedItems).toContain(first.understanding.decisionFrontier[0].decision);
    expect(question.addressesDecision).toBeDefined();
  });
});

describe("mock testConnection", () => {
  it("answers without network", async () => {
    const result = await runMockOperation("testConnection", {});
    expect(result.message).toContain("Mock");
  });
});
