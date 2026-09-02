"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { resolveQuestionCap } from "@/lib/config";
import { renderArtifact } from "@/lib/compiler/render";
import { prepareRestore, sessionReducer, type SessionAction } from "@/lib/engine/reducer";
import { callLlmStream, LlmError } from "@/lib/llm/client";
import {
  normalizeAnalysisResult,
  normalizeArtifactResult,
  normalizeQuestionResult,
} from "@/lib/schemas";
import type { SessionsStore, StoredSession } from "@/lib/schemas";
import {
  isMeaningfulSession,
  loadSessionsStore,
  newSessionId,
  removeSession,
  saveSessionsStore,
  upsertSession,
} from "@/lib/persistence/storage";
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
 * Runs the clarification state machine across a persistent session history:
 * a pure reducer owns all state, this hook only maps async phases to LLM
 * operations, dispatches their results back as events, and mirrors the state
 * into the sessions.v1 store for the sidebar. The UI never performs LLM
 * orchestration itself.
 *
 * Each async phase entry gets a unique `${epoch}:${phase}:${attempt}` run key
 * — the epoch increments on every session mount (new or restored), and the
 * reducer bumps `attempt` on every async entry and in prepareRestore() —
 * which makes the effect idempotent under React StrictMode double-invocation,
 * safe across session switches, and the carrier of SELF-HEALING: a restored
 * transient phase re-dispatches its interrupted call automatically.
 */
export function useSessionMachine(config: LlmConfig | null) {
  const [state, dispatch] = useReducer(sessionReducer, undefined, emptySession);
  const [sessions, setSessions] = useState<StoredSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [runEpoch, setRunEpoch] = useState(0);
  const [thinking, setThinking] = useState("");
  const lastRunKeyRef = useRef<string | null>(null);

  // Boot: load the workbench history for the sidebar. Deliberately NO auto
  // restore — a refresh always lands on the "New Idea" home view; opening a
  // session is an explicit click (§ Workbench).
  useEffect(() => {
    const { store } = loadSessionsStore();
    setSessions(store.sessions);
  }, []);

  // Persist the active session on every state change. Transient phases are
  // stored on purpose: they are what makes refresh-and-restore self-healing.
  useEffect(() => {
    if (!activeId || !isMeaningfulSession(state)) return;
    const { store } = loadSessionsStore();
    const next = upsertSession({ ...store, activeSessionId: activeId }, activeId, state);
    saveSessionsStore(next);
    setSessions(next.sessions);
  }, [state, activeId]);

  useEffect(() => {
    const phase = state.phase;
    const operation = OPERATION_FOR_PHASE[phase];
    if (!operation || !config) {
      // Leaving an async phase (reset, rehydrate, error, done, …) invalidates
      // the recorded run key: `reset` returns `attempt` to 0, so a later
      // `start` would otherwise reproduce a stale key and be skipped as a
      // duplicate, hanging the new session.
      lastRunKeyRef.current = null;
      setThinking("");
      return;
    }

    const runKey = `${runEpoch}:${phase}:${state.attempt}`;
    if (lastRunKeyRef.current === runKey) return;
    lastRunKeyRef.current = runKey;

    const controller = new AbortController();
    let cancelled = false;
    setThinking("");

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
            const result = await callLlmStream(
              "analyzeIdea",
              { idea: state.originalIdea },
              config,
              {
                onReasoning: (delta) => {
                  if (!cancelled) setThinking((current) => current + delta);
                },
                signal: controller.signal,
              },
            );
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
            const result = await callLlmStream(
              "generateQuestion",
              {
                intent: state.intent,
                gaps: state.gapAssessment,
                askedQuestions: state.history.map((entry) => entry.questionText),
                reshuffle,
              },
              config,
              {
                onReasoning: (delta) => {
                  if (!cancelled) setThinking((current) => current + delta);
                },
                signal: controller.signal,
              },
            );
            const question = normalizeQuestionResult(result);
            if (!cancelled) dispatch({ type: "questionOk", question });
            break;
          }

          case "updatingIntent": {
            if (!state.intent || !state.currentQuestion || !state.pendingAnswer) {
              throw new Error("Missing answer context.");
            }
            const result = await callLlmStream(
              "updateIntent",
              {
                intent: state.intent,
                question: state.currentQuestion,
                answer: state.pendingAnswer,
              },
              config,
              {
                onReasoning: (delta) => {
                  if (!cancelled) setThinking((current) => current + delta);
                },
                signal: controller.signal,
              },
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
            const result = await callLlmStream(
              "compileArtifact",
              {
                intent: state.intent,
                gaps: state.gapAssessment,
                originalIdea: state.originalIdea,
              },
              config,
              {
                onReasoning: (delta) => {
                  if (!cancelled) setThinking((current) => current + delta);
                },
                signal: controller.signal,
              },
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
      // Leaving the phase or switching sessions kills the physical request —
      // its result would be discarded anyway.
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, config, runEpoch]);

  const goHome = () => {
    setActiveId(null);
    setRunEpoch((epoch) => epoch + 1);
    setThinking("");
    // Bookkeeping only — the session itself stays in the history.
    const { store } = loadSessionsStore();
    saveSessionsStore({ ...store, activeSessionId: null });
    dispatch({ type: "reset" });
  };

  return {
    state,
    sessions,
    activeId,
    thinking,
    actions: {
      /** Starts a NEW session from the home view; it appears in the sidebar. */
      start: (idea: string) => {
        setActiveId(newSessionId());
        setRunEpoch((epoch) => epoch + 1);
        setThinking("");
        dispatch({ type: "start", idea });
      },
      /** Opens a history entry; an interrupted transient phase self-heals. */
      openSession: (id: string) => {
        const { store } = loadSessionsStore();
        const entry = store.sessions.find((session) => session.id === id);
        if (!entry) return;
        const next: SessionsStore = { ...store, activeSessionId: id };
        saveSessionsStore(next);
        setSessions(next.sessions);
        setActiveId(id);
        setRunEpoch((epoch) => epoch + 1);
        setThinking("");
        dispatch({ type: "rehydrate", state: prepareRestore(entry.state) });
      },
      deleteSession: (id: string) => {
        const { store } = loadSessionsStore();
        const next = removeSession(store, id);
        saveSessionsStore(next);
        setSessions(next.sessions);
        if (activeId === id) goHome();
      },
      /** Back to the "New Idea" home view without deleting any history. */
      goHome,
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
      reset: goHome,
      editArtifact: (markdown: string) => dispatch({ type: "artifactEdited", markdown }),
      /** §22 Recompile: re-run the compiler on the unchanged intent. */
      recompile: () => dispatch({ type: "recompile" }),
    },
  };
}
