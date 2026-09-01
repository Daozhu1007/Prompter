"use client";

import { useEffect, useReducer, useRef } from "react";
import { resolveQuestionCap } from "@/lib/config";
import { renderArtifact } from "@/lib/compiler/render";
import { sessionReducer, type SessionAction } from "@/lib/engine/reducer";
import { callLlm, LlmError } from "@/lib/llm/client";
import {
  normalizeAnalysisResult,
  normalizeArtifactResult,
  normalizeQuestionResult,
} from "@/lib/schemas";
import { loadSession, saveSession } from "@/lib/persistence/storage";
import { emptySession } from "@/lib/types";
import type { LlmConfig, OperationKind, Phase } from "@/lib/types";

const OPERATION_FOR_PHASE: Partial<Record<Phase, OperationKind>> = {
  analyzing: "analyzeIdea",
  questionGenerating: "generateQuestion",
  updatingIntent: "updateIntent",
  compiling: "compileArtifact",
};

const PHASE_TO_RETRY: Partial<Record<Phase, Phase>> = {
  analyzing: "analyzing",
  questionGenerating: "questionGenerating",
  updatingIntent: "updatingIntent",
  compiling: "compiling",
};

/**
 * Runs the clarification state machine: a pure reducer owns all state, this
 * hook only maps async phases to LLM operations and dispatches their results
 * back as events. The UI never performs LLM orchestration itself.
 *
 * Each async phase entry gets a unique `${phase}:${attempt}` run key (the
 * reducer bumps `attempt` on every entry), which makes the effect idempotent
 * under React StrictMode double-invocation and enables clean retries.
 */
export function useSessionMachine(config: LlmConfig | null) {
  const [state, dispatch] = useReducer(sessionReducer, undefined, emptySession);
  const lastRunKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const restored = loadSession();
    if (restored) dispatch({ type: "rehydrate", state: restored });
  }, []);

  useEffect(() => {
    saveSession(state);
  }, [state]);

  useEffect(() => {
    const phase = state.phase;
    const operation = OPERATION_FOR_PHASE[phase];
    if (!operation || !config) {
      // Leaving an async phase (reset, rehydrate, error, done, …) invalidates
      // the recorded run key: `reset` returns `attempt` to 0, so a later
      // `start` would otherwise reproduce a stale `${phase}:${attempt}` key
      // and be skipped as a duplicate, hanging the new session.
      lastRunKeyRef.current = null;
      return;
    }

    const runKey = `${phase}:${state.attempt}`;
    if (lastRunKeyRef.current === runKey) return;
    lastRunKeyRef.current = runKey;

    let cancelled = false;
    const fail = (message: string, code: string, retryable: boolean) => {
      if (cancelled) return;
      const action: SessionAction = {
        type: "llmFailed",
        operation,
        phaseToRetry: PHASE_TO_RETRY[phase] ?? phase,
        code,
        message,
        retryable,
      };
      dispatch(action);
    };

    void (async () => {
      try {
        switch (phase) {
          case "analyzing": {
            if (!state.originalIdea) throw new Error("Missing original idea.");
            const result = await callLlm("analyzeIdea", { idea: state.originalIdea }, config);
            const normalized = normalizeAnalysisResult(result);
            if (!cancelled) {
              dispatch({
                type: "analysisOk",
                intent: normalized.intent,
                gaps: normalized.gaps,
                // Cap resolution at decision time (C1): the currently
                // configured cap rides with the result into the reducer.
                cap: resolveQuestionCap(config),
              });
            }
            break;
          }

          case "questionGenerating": {
            if (!state.intent || !state.gapAssessment) throw new Error("Missing intent state.");
            // A pending question means this entry regenerates alternatives
            // (Reshuffle); the normal loop always clears the question first.
            const reshuffle = state.currentQuestion !== null;
            const result = await callLlm(
              "generateQuestion",
              {
                intent: state.intent,
                gaps: state.gapAssessment,
                askedQuestions: state.history.map((entry) => entry.questionText),
                reshuffle,
              },
              config,
            );
            const question = normalizeQuestionResult(result);
            if (!cancelled) dispatch({ type: "questionOk", question });
            break;
          }

          case "updatingIntent": {
            if (!state.intent || !state.currentQuestion || !state.pendingAnswer) {
              throw new Error("Missing answer context.");
            }
            const result = await callLlm(
              "updateIntent",
              {
                intent: state.intent,
                question: state.currentQuestion,
                answer: state.pendingAnswer,
              },
              config,
            );
            const normalized = normalizeAnalysisResult(result);
            if (!cancelled) {
              dispatch({
                type: "updateOk",
                intent: normalized.intent,
                gaps: normalized.gaps,
                cap: resolveQuestionCap(config),
              });
            }
            break;
          }

          case "compiling": {
            if (!state.intent) throw new Error("Missing intent state.");
            // C5: the compile payload carries the current gap assessment (so
            // Expert Defaults target judged-uncovered dimensions) and the
            // original idea (D3-consistent objective fallback in reconcile).
            const result = await callLlm(
              "compileArtifact",
              {
                intent: state.intent,
                gaps: state.gapAssessment,
                originalIdea: state.originalIdea,
              },
              config,
            );
            const artifact = normalizeArtifactResult(result);
            const markdown = renderArtifact(artifact);
            if (!cancelled) dispatch({ type: "compileOk", artifact, markdown });
            break;
          }
        }
      } catch (error) {
        if (error instanceof LlmError) {
          fail(error.message, error.code, error.retryable);
        } else {
          fail(error instanceof Error ? error.message : String(error), "internal", true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, config]);

  return {
    state,
    actions: {
      start: (idea: string) => dispatch({ type: "start", idea }),
      selectOption: (option: { id: string; label: string; description?: string }) =>
        dispatch({
          type: "answer",
          answer: {
            kind: "option",
            text: option.description ? `${option.label} — ${option.description}` : option.label,
            optionLabel: option.label,
            optionDescription: option.description,
          },
        }),
      submitCustom: (text: string) =>
        dispatch({ type: "answer", answer: { kind: "custom", text } }),
      reshuffle: () => dispatch({ type: "reshuffle" }),
      finish: () => dispatch({ type: "finish" }),
      retry: () => dispatch({ type: "retry" }),
      reset: () => dispatch({ type: "reset" }),
      editArtifact: (markdown: string) => dispatch({ type: "artifactEdited", markdown }),
    },
  };
}
