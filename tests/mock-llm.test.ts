import { describe, expect, it } from "vitest";
import { runMockOperation } from "@/lib/llm/mock";
import { DEFAULT_QUESTION_CAP } from "@/lib/constants";
import {
  normalizeAgentReadyArtifact,
  normalizeAnalysisResult,
  normalizeQuestionResult,
  wireArtifactResultSchema,
} from "@/lib/schemas";
import { emptyIntent } from "@/lib/schemas";
import type { ClarificationQuestion, GapAssessment, IntentState } from "@/lib/schemas";

const IDEA = "I want to build a tool that helps students manage their study materials.";

async function analyze(idea: string) {
  const result = await runMockOperation("analyzeIdea", { idea });
  return normalizeAnalysisResult(result);
}

async function ask(intent: IntentState, gaps: GapAssessment, asked: string[], reshuffle = false) {
  const result = await runMockOperation("generateQuestion", {
    intent,
    gaps,
    askedQuestions: asked,
    reshuffle,
  });
  return normalizeQuestionResult(result);
}

async function answer(
  intent: IntentState,
  question: ClarificationQuestion,
  answer: { kind: "option" | "custom"; text: string; optionLabel?: string },
) {
  const result = await runMockOperation("updateIntent", { intent, question, answer });
  return normalizeAnalysisResult(result);
}

describe("mock analyzeIdea", () => {
  it("creates an intent state with the goal and seeded gaps", async () => {
    const { intent, gaps } = await analyze(IDEA);
    expect(intent.goal).toContain("study materials");
    expect(gaps.sufficientlyClear).toBe(false);
    expect(gaps.remainingGaps.length).toBeGreaterThanOrEqual(3);
    expect(intent.unresolvedQuestions).toEqual(gaps.remainingGaps);
    // Completeness-driven termination fields (D2).
    expect(gaps.remainingCriticalDimensions?.length).toBeGreaterThan(0);
    expect(gaps.completeness).toBeLessThan(0.5);
  });

  it("marks a long, detailed idea as sufficiently clear", async () => {
    const { intent, gaps } = await analyze(
      "I want a local CLI tool that scans my courses folder each morning, indexes every PDF and note by course and week, " +
        "lets me search with fuzzy matching, keeps an index cache between runs, and exports a daily digest as markdown — " +
        "no GUI is needed and it must run offline on Windows without any external services or accounts.",
    );
    expect(gaps.sufficientlyClear).toBe(true);
    expect(gaps.remainingGaps).toHaveLength(0);
    expect(gaps.remainingCriticalDimensions).toEqual([]);
    // No contradiction between gaps and the intent's own open questions (D3).
    expect(intent.unresolvedQuestions).toHaveLength(0);
  });
});

describe("mock question generation", () => {
  it("produces a valid question with 2–5 options and a recommendation", async () => {
    const { intent, gaps } = await analyze(IDEA);
    const question = await ask(intent, gaps, []);
    expect(question.question.length).toBeGreaterThan(0);
    expect(question.options.length).toBeGreaterThanOrEqual(2);
    expect(question.options.length).toBeLessThanOrEqual(5);
    expect(question.recommendedOptionId).toBeDefined();
    expect(question.addressesGap).toBeDefined();
  });

  it("rotates to the next gap after each answer and never repeats", async () => {
    const { intent, gaps } = await analyze(IDEA);
    const q1 = await ask(intent, gaps, []);
    const update1 = await answer(intent, q1, {
      kind: "option",
      text: "Organize and structure",
      optionLabel: "Organize and structure",
    });
    const q2 = await ask(update1.intent, update1.gaps, [q1.question]);
    expect(q2.question).not.toBe(q1.question);
    expect(q2.addressesGap).not.toBe(q1.addressesGap);
  });

  it("reshuffle returns different options while the gap is unchanged", async () => {
    const { intent, gaps } = await analyze(IDEA);
    const q1 = await ask(intent, gaps, []);
    const alt = await ask(intent, gaps, [], true);
    expect(alt.addressesGap).toBe(q1.addressesGap);
    expect(alt.options.map((o) => o.label)).not.toEqual(q1.options.map((o) => o.label));
  });
});

describe("mock intent update", () => {
  it("records the decision and resolves the addressed gap", async () => {
    const { intent, gaps } = await analyze(IDEA);
    const question = await ask(intent, gaps, []);
    const updated = await answer(intent, question, {
      kind: "custom",
      text: "It should mainly organize PDFs by course",
    });
    expect(updated.intent.decisions.length).toBe(1);
    expect(updated.intent.decisions[0]).toContain("organize PDFs by course");
    expect(updated.intent.unresolvedQuestions).not.toContain(question.addressesGap);
    expect(updated.gaps.remainingGaps).not.toContain(question.addressesGap);
    expect(updated.gaps.remainingCriticalDimensions).not.toContain(
      gaps.remainingCriticalDimensions?.[0],
    );
  });
});

describe("mock full loop", () => {
  it(
    "stops after all gaps are resolved and compiles a valid artifact",
    async () => {
      const first = await analyze(IDEA);
      let intent = first.intent;
      let gaps = first.gaps;
      const asked: string[] = [];

      while (!gaps.sufficientlyClear) {
        // Sanity: the completeness-driven loop must stay under the safety cap.
        expect(asked.length).toBeLessThan(DEFAULT_QUESTION_CAP);
        const question = await ask(intent, gaps, asked);
        asked.push(question.question);
        const updated = await answer(intent, question, {
          kind: "option",
          text: question.options[0].label,
          optionLabel: question.options[0].label,
        });
        intent = updated.intent;
        gaps = updated.gaps;
      }

      expect(gaps.remainingGaps).toHaveLength(0);
      expect(gaps.remainingCriticalDimensions).toEqual([]);
      expect(asked.length).toBeGreaterThan(5); // the mock library now spans >5 critical dimensions

      const compiled = await runMockOperation("compileArtifact", { intent });
      const artifact = normalizeAgentReadyArtifact(wireArtifactResultSchema.parse(compiled).artifact);
      expect(artifact.objective.length).toBeGreaterThan(0);
      expect(artifact.expertDefaults.length).toBeGreaterThan(0);
      expect(artifact.unresolvedItems).toHaveLength(0);
    },
    15000, // 7 mock round-trips at ~350ms each exceed the 5s default
  );

  it("keeps genuinely open items when the user stops early (Done)", async () => {
    const first = await analyze(IDEA);
    const q1 = await ask(first.intent, first.gaps, []);
    const updated = await answer(first.intent, q1, {
      kind: "option",
      text: q1.options[0].label,
      optionLabel: q1.options[0].label,
    });
    const compiled = await runMockOperation("compileArtifact", { intent: updated.intent });
    const artifact = normalizeAgentReadyArtifact(wireArtifactResultSchema.parse(compiled).artifact);
    expect(artifact.unresolvedItems.length).toBeGreaterThan(0);
  });
});

describe("mock testConnection", () => {
  it("answers without network", async () => {
    const result = await runMockOperation("testConnection", {});
    expect(result.message).toContain("Mock");
  });
});
