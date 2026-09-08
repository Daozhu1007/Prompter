import { describe, expect, it } from "vitest";
import { renderArtifact } from "@/lib/compiler/render";
import { DEFAULT_QUESTION_CAP } from "@/lib/constants";
import { sessionReducer } from "@/lib/engine/reducer";
import { runLlmOperationStream } from "@/lib/llm/streaming";
import { normalizeAnalysisResult, normalizeArtifactResult, normalizeQuestionResult } from "@/lib/schemas";
import { emptySession } from "@/lib/types";
import type { LlmConfig, SessionState } from "@/lib/types";
import type { SessionAction } from "@/lib/engine/reducer";

const config: LlmConfig = { provider: "mock", model: "mock", apiKey: "" };
const IDEA = "I want to build a tool that helps students manage their study materials.";

/**
 * Full-loop regression (Intent Core vNext acceptance): the pure reducer owns
 * all state while this driver plays the effect layer — async phase → LLM
 * operation (mock provider) → normalized result dispatched back — exactly
 * like useSessionMachine, plus a scripted user answer at waitingForUser.
 */
async function drivePhase(state: SessionState): Promise<SessionAction> {
  switch (state.phase) {
    case "analyzing": {
      const result = await runLlmOperationStream("analyzeIdea", { idea: state.originalIdea! }, config);
      const normalized = normalizeAnalysisResult(result);
      return { type: "analysisOk", ...normalized, cap: DEFAULT_QUESTION_CAP };
    }
    case "questionGenerating": {
      const result = await runLlmOperationStream(
        "generateQuestion",
        {
          originalIdea: state.originalIdea!,
          intent: state.intent!,
          understanding: state.understanding,
          gaps: state.gapAssessment!,
          history: state.history,
          reshuffle: state.currentQuestion !== null,
          ...(state.currentQuestion ? { currentQuestion: state.currentQuestion } : {}),
        },
        config,
      );
      return { type: "questionOk", question: normalizeQuestionResult(result) };
    }
    case "updatingIntent": {
      const result = await runLlmOperationStream(
        "updateIntent",
        {
          originalIdea: state.originalIdea!,
          intent: state.intent!,
          understanding: state.understanding,
          gaps: state.gapAssessment!,
          history: state.history,
          question: state.currentQuestion!,
          answer: state.pendingAnswer!,
        },
        config,
      );
      const normalized = normalizeAnalysisResult(result);
      return { type: "updateOk", ...normalized, cap: DEFAULT_QUESTION_CAP };
    }
    case "compiling": {
      const result = await runLlmOperationStream(
        "compileArtifact",
        {
          intent: state.intent!,
          understanding: state.understanding,
          history: state.history,
          gaps: state.gapAssessment ?? undefined,
          originalIdea: state.originalIdea,
        },
        config,
      );
      const artifact = normalizeArtifactResult(result);
      return { type: "compileOk", artifact, markdown: renderArtifact(artifact) };
    }
    default:
      throw new Error(`Unexpected phase: ${state.phase}`);
  }
}

describe("mock flow end-to-end", () => {
  it("runs start → clarification → done with vNext state and provenance rendering", async () => {
    let state = sessionReducer(emptySession(), { type: "start", idea: IDEA });
    expect(state.phase).toBe("analyzing");

    let rounds = 0;
    while (state.phase !== "done" && state.phase !== "error") {
      rounds += 1;
      expect(rounds).toBeLessThan(10);
      // waitingForUser is a stable phase: simulate the user picking option 1.
      const action =
        state.phase === "waitingForUser" && state.currentQuestion
          ? {
              type: "answer" as const,
              answer: {
                kind: "option" as const,
                text: state.currentQuestion.options[0].label,
                optionLabel: state.currentQuestion.options[0].label,
                selectedOptionId: state.currentQuestion.options[0].id,
              },
            }
          : await drivePhase(state);
      state = sessionReducer(state, action as SessionAction);
    }

    expect(state.phase).toBe("done");
    // vNext state is populated and the decision loop resolved the frontier.
    expect(state.understanding).not.toBeNull();
    expect(state.understanding!.decisionFrontier).toHaveLength(0);
    expect(state.history).toHaveLength(1);
    expect(state.intent!.decisions).toHaveLength(1);

    // Provenance sections render distinctly. The semantic-neutral mock never
    // fabricates requirements, so that empty section is correctly omitted.
    expect(state.artifactMarkdown).toContain("## Working Understanding (Prompter interpretation)");
    expect(state.artifactMarkdown).toContain("## Recommended Execution Strategy (Prompter recommendation)");
    expect(state.artifactMarkdown).toContain("## Decisions (user-confirmed)");
    expect(state.artifactMarkdown).not.toContain("## Requirements (user-confirmed)");
    expect(state.artifact!.prompterInterpretation).toBe(state.understanding!.workingTheory);
  });

  it("old sessions without understanding still load and fall back to gap logic", () => {
    const oldSession = {
      ...emptySession(),
      understanding: null,
      phase: "waitingForUser" as const,
      intent: null,
      currentQuestion: null,
      pendingAnswer: null,
      history: [],
      gapAssessment: null,
      artifact: null,
      artifactMarkdown: null,
    };
    const restored = sessionReducer(oldSession, { type: "rehydrate", state: oldSession });
    expect(restored.understanding).toBeNull();
    expect(restored.phase).toBe("waitingForUser");
  });
});
