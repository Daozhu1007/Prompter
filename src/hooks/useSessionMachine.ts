"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { resolveQuestionCap, resolveVisionCapability, resolveWebSearch } from "@/lib/config";
import { VISION_OFF_NOTICE, WEB_SEARCH_FAILED_NOTICE } from "@/lib/constants";
import { renderArtifact } from "@/lib/compiler/render";
import { prepareRestore, sessionReducer, type SessionAction } from "@/lib/engine/reducer";
import { callLlmStream, LlmError } from "@/lib/llm/client";
import { runWebSearch } from "@/lib/search";
import { blobToDataUrl } from "@/lib/sources/imageUtils";
import { deleteIdeaImages, getIdeaImage } from "@/lib/sources/imageStore";
import {
  initialSourceRefs,
  selectAnalyzeImageIds,
  sourceNotesForCompile,
  type IdeaAttachment,
} from "@/lib/sources/refs";
import {
  normalizeAnalysisResult,
  normalizeArtifactResult,
  normalizeQuestionResult,
} from "@/lib/schemas";
import type { SessionsStore, StoredSession, SessionRun } from "@/lib/schemas";
import {
  endSessionRun as endSessionRunInStore,
  interruptSessionRun as interruptSessionRunInStore,
  isMeaningfulSession,
  loadSessionsStore,
  newSessionId,
  patchSessionMeta as patchSessionMetaInStore,
  removeSession,
  saveSessionsStore,
  upsertSession,
} from "@/lib/persistence/storage";
import { emptySession } from "@/lib/types";
import type { LlmConfig, OperationKind, Phase, SourceRef } from "@/lib/types";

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

/** F5: one visible notice when url sources could not be read; never blocking. */
function fetchFailureNotice(sources: SourceRef[] | undefined): string | undefined {
  const failedUrls = (sources ?? []).filter((s) => s.kind === "url" && s.status === "failed");
  if (failedUrls.length === 0) return undefined;
  if (failedUrls.length === 1) {
    return `One linked source could not be read — ${failedUrls[0].label}: ${failedUrls[0].reason ?? "unavailable"}. The run continued without it.`;
  }
  const labels = failedUrls.map((s) => s.label).join(", ");
  return `${failedUrls.length} linked sources could not be read (${labels}). The run continued without them.`;
}

/**
 * v0.8.2 no-mystery-restarts — effect-run bookkeeping.
 *
 * Every effect re-fire is classified against the CURRENT run key:
 * - SAME key → RE-ADOPT: the in-flight physical request keeps running. React
 *   re-fires effects for reasons that mean "nothing logical changed" —
 *   StrictMode mount double-invocation, Fast Refresh, config-identity churn —
 *   and the previous design ABORTED the request in cleanup and early-returned,
 *   silently killing the operation. Adoption instead revives the surviving
 *   continuation (a pending teardown abort is cancelled, `cancelled` is
 *   cleared) so results keep landing.
 * - NEW key → SUPERSEDE: the previous run is marked cancelled and aborted
 *   immediately. A new key comes only from a terminal transition or an
 *   explicit user action (start / open a different session / retry), so this
 *   is the ONE place in-flight work may be discarded — and it is never
 *   re-issued for the same logical operation behind the user's back.
 *
 * The abort on teardown is DEFERRED by one tick: React always runs cleanup
 * before the next setup, so a same-key re-adopt cancels the pending abort,
 * while a real leave (unmount, reset, session switch) lets it fire.
 */
interface ActiveRun {
  key: string;
  controller: AbortController;
  cancelled: boolean;
  teardownTimer?: ReturnType<typeof setTimeout>;
}

function beginRun(
  activeRunRef: { current: ActiveRun | null },
  key: string,
): { run: ActiveRun; adopted: boolean } {
  const previous = activeRunRef.current;
  if (previous && previous.key === key && !previous.controller.signal.aborted) {
    if (previous.teardownTimer !== undefined) {
      clearTimeout(previous.teardownTimer);
      previous.teardownTimer = undefined;
    }
    previous.cancelled = false;
    if (process.env.NODE_ENV !== "production") {
      console.debug(`[prompter-run] re-adopted in-flight run ${key}`);
    }
    return { run: previous, adopted: true };
  }
  if (previous) {
    previous.cancelled = true;
    if (previous.teardownTimer !== undefined) clearTimeout(previous.teardownTimer);
    if (process.env.NODE_ENV !== "production") {
      console.debug(`[prompter-run] superseded run ${previous.key} -> ${key}`);
    }
    previous.controller.abort();
  }
  const run: ActiveRun = { key, controller: new AbortController(), cancelled: false };
  activeRunRef.current = run;
  if (process.env.NODE_ENV !== "production") {
    console.debug(`[prompter-run] dispatched run ${key}`);
  }
  return { run, adopted: false };
}

function teardownRun(run: ActiveRun): void {
  run.cancelled = true;
  if (run.teardownTimer !== undefined) clearTimeout(run.teardownTimer);
  run.teardownTimer = setTimeout(() => {
    run.teardownTimer = undefined;
    run.controller.abort();
  }, 0);
}

/** Real leave from the async phase: kill the run now, forget the key. */
function abandonRun(activeRunRef: { current: ActiveRun | null }): void {
  const previous = activeRunRef.current;
  activeRunRef.current = null;
  if (!previous) return;
  previous.cancelled = true;
  if (previous.teardownTimer !== undefined) {
    clearTimeout(previous.teardownTimer);
    previous.teardownTimer = undefined;
  }
  previous.controller.abort();
}

/** §10: the search failure is non-fatal; the concrete reason stays compact. */
function searchFailureNotice(reason: string): string {
  const trimmed = reason.length > 180 ? `${reason.slice(0, 180).trimEnd()}…` : reason;
  return `${WEB_SEARCH_FAILED_NOTICE} (${trimmed})`;
}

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
 *
 * v0.8.2 no-mystery-restarts: the run key no longer only guards DUPLICATES —
 * it also decides whether an effect re-fire may touch the in-flight request
 * at all. A same-key re-fire re-adopts the running request (StrictMode, Fast
 * Refresh, config churn); a new key supersedes it, which only ever happens on
 * terminal transitions or explicit user actions. Re-opening the active
 * session is a no-op (openSession guard), so a clarification operation can
 * never be silently aborted-and-restarted behind the user's back; a genuine
 * post-reload self-heal carries a visible restore notice instead.
 */
export function useSessionMachine(config: LlmConfig | null) {
  const [state, dispatch] = useReducer(sessionReducer, undefined, emptySession);
  const [sessions, setSessions] = useState<StoredSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [runEpoch, setRunEpoch] = useState(0);
  const [thinking, setThinking] = useState("");
  // v0.8.2: the live effect run (key + abort controller + cancellation flag).
  // Replaces the bare lastRunKeyRef: the key alone could only PREVENT a
  // duplicate dispatch, while the effect cleanup still aborted the in-flight
  // request on every re-fire — see ActiveRun above.
  const activeRunRef = useRef<ActiveRun | null>(null);
  // v0.6.1 sidebar v3: workspace anchor for a session started from a project
  // group's [+] (spec §6.2 prefill). Metadata only — the state machine and
  // ignite-time binding are untouched.
  const pendingAnchorRef = useRef<string | null>(null);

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
    const anchor = pendingAnchorRef.current;
    if (anchor) pendingAnchorRef.current = null;
    const { store } = loadSessionsStore();
    const base = { ...store, activeSessionId: activeId };
    const next = anchor
      ? patchSessionMetaInStore(upsertSession(base, activeId, state), activeId, {
          workspacePath: anchor,
        })
      : upsertSession(base, activeId, state);
    saveSessionsStore(next);
    setSessions(next.sessions);
  }, [state, activeId]);

  useEffect(() => {
    const phase = state.phase;

    // v0.8 RESEARCH PASS — a Prompter-owned capability, not an LLM operation:
    // the search goes directly from this client to the anonymous hosted MCP
    // endpoints (never through Prompter's Next.js server, never through the
    // LLM provider). It NEVER fails fatally: every outcome — including a
    // thrown error — resolves through `researchOk`, which continues the loop
    // from the first-pass understanding. Search transport lives entirely
    // outside the v0.7.2 LLM timeout/recovery system.
    if (phase === "researching" && config) {
      if (!state.researchNeed) {
        // Degenerate guard: cannot search without the persisted queries.
        abandonRun(activeRunRef);
        setThinking("");
        return;
      }
      const runKey = `${runEpoch}:${phase}:${state.attempt}`;
      const { run, adopted } = beginRun(activeRunRef, runKey);
      if (adopted) return () => teardownRun(run);

      setThinking("");
      const queries = state.researchNeed.queries;
      setThinking(
        `Deciding whether current information is needed — yes: ${state.researchNeed.reason ?? "the understanding depends on facts that may have changed"}.\nChecking current web sources…\n`,
      );

      void (async () => {
        try {
          const settings = resolveWebSearch(config);
          const outcome = await runWebSearch({
            queries,
            provider: settings.provider,
            sessionId: activeId ?? "session",
            signal: run.controller.signal,
          });
          if (run.cancelled) return;
          if (outcome.status === "ok") {
            setThinking((current) => `${current}Found ${outcome.evidence.length} usable result(s) via ${outcome.provider} — updating understanding…\n`);
          }
          dispatch({
            type: "researchOk",
            status: outcome.status,
            evidence: outcome.status === "ok" ? outcome.evidence : [],
            cap: resolveQuestionCap(config),
            notice: outcome.status === "failed" ? searchFailureNotice(outcome.reason) : undefined,
          });
        } catch (error) {
          // Belt and braces — the search layer never throws, but the research
          // pass must never enter the fatal error state regardless.
          if (run.cancelled) return;
          dispatch({
            type: "researchOk",
            status: "failed",
            evidence: [],
            cap: resolveQuestionCap(config),
            notice: searchFailureNotice(
              error instanceof Error ? error.message : String(error),
            ),
          });
        }
      })();

      return () => teardownRun(run);
    }

    const operation = OPERATION_FOR_PHASE[phase];
    if (!operation || !config) {
      // Leaving an async phase (reset, rehydrate, error, done, …) is a real
      // leave: kill the run and invalidate the recorded key — `reset` returns
      // `attempt` to 0, so a later `start` would otherwise reproduce a stale
      // key and be skipped as a duplicate, hanging the new session.
      abandonRun(activeRunRef);
      setThinking("");
      return;
    }

    const runKey = `${runEpoch}:${phase}:${state.attempt}`;
    const { run, adopted } = beginRun(activeRunRef, runKey);
    if (adopted) return () => teardownRun(run);

    setThinking("");

    // v0.7.1 transparent recovery: server repair/regeneration notices ride
    // the same thinking stream as their own lines (plain language only).
    // The session itself stays in the current async phase while the server
    // recovers — only terminal result/error events change it.
    const streamHandlers = {
      onReasoning: (delta: string) => {
        if (!run.cancelled) setThinking((current) => current + delta);
      },
      onStatus: (message: string) => {
        if (!run.cancelled) setThinking((current) => `${current}\n${message}\n`);
      },
      signal: run.controller.signal,
      // v0.8.2 observability: the logical run key rides to the server so each
      // physical upstream generation can be attributed to it in the trace.
      runKey: `${activeId ?? "session"}:${runKey}`,
    };

    const fail = (message: string, code: string, retryable: boolean) => {
      if (run.cancelled) return;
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
            // v0.5 (F2/F4): image bytes load from IndexedDB by ref id and
            // ride as data URLs; a vision-incapable provider (or a missing
            // blob) simply sends no image — never blocks the start.
            const imageIds = selectAnalyzeImageIds(state.sources, resolveVisionCapability(config));
            const images: string[] = [];
            for (const id of imageIds) {
              const blob = await getIdeaImage(id);
              if (blob) images.push(await blobToDataUrl(blob));
            }
            // v0.8: on the SECOND (authoritative) analysis pass — entered
            // after a successful research pass — the normalized web evidence
            // rides in the payload so the prompt can fold it in.
            const webEvidence =
              state.researchStatus === "ok" ? state.researchEvidence : [];
            const result = await callLlmStream(
              "analyzeIdea",
              {
                idea: state.originalIdea,
                ...(state.sources.length > 0
                  ? {
                      sources: state.sources.map(({ id, kind, label }) => ({ id, kind, label })),
                    }
                  : {}),
                ...(images.length > 0 ? { images } : {}),
                ...(webEvidence.length > 0 ? { webEvidence } : {}),
              },
              config,
              streamHandlers,
            );
            const normalized = normalizeAnalysisResult(result);
            const sources = (result as { sources?: SourceRef[] }).sources;
            if (!run.cancelled) {
              dispatch({
                type: "analysisOk",
                intent: normalized.intent,
                understanding: normalized.understanding,
                gaps: normalized.gaps,
                // Cap resolution at decision time (C1): the currently
                // configured cap rides with the result into the reducer.
                cap: resolveQuestionCap(config),
                sources,
                // F5: a failed url fetch leaves a visible notice; the loop
                // continues without that source. (Image-vision failures
                // already carry the start-time vision notice.)
                notice: fetchFailureNotice(sources),
                // v0.8: the semantic research decision + the live Web Search
                // setting — the reducer's one-shot research gate consumes
                // both; every later pass is inert via researchStatus.
                researchNeed: normalized.researchNeed,
                webSearchEnabled: resolveWebSearch(config).enabled,
              });
            }
            break;
          }

          case "questionGenerating": {
            if (!state.originalIdea || !state.intent || !state.gapAssessment) {
              throw new Error("Missing question-generation context.");
            }
            // A pending question means this entry regenerates alternatives
            // (Reshuffle); the normal loop always clears the question first.
            const reshuffle = state.currentQuestion !== null;
            const sourceNotes = sourceNotesForCompile(state.sources);
            const result = await callLlmStream(
              "generateQuestion",
              {
                originalIdea: state.originalIdea,
                intent: state.intent,
                understanding: state.understanding,
                gaps: state.gapAssessment,
                history: state.history,
                reshuffle,
                ...(state.currentQuestion ? { currentQuestion: state.currentQuestion } : {}),
                ...(sourceNotes.length > 0 ? { sources: sourceNotes } : {}),
              },
              config,
              streamHandlers,
            );
            const question = normalizeQuestionResult(result);
            if (!run.cancelled) dispatch({ type: "questionOk", question });
            break;
          }

          case "updatingIntent": {
            if (
              !state.originalIdea ||
              !state.intent ||
              !state.gapAssessment ||
              !state.currentQuestion ||
              !state.pendingAnswer
            ) {
              throw new Error("Missing answer context.");
            }
            const sourceNotes = sourceNotesForCompile(state.sources);
            const result = await callLlmStream(
              "updateIntent",
              {
                originalIdea: state.originalIdea,
                intent: state.intent,
                understanding: state.understanding,
                gaps: state.gapAssessment,
                history: state.history,
                question: state.currentQuestion,
                answer: state.pendingAnswer,
                ...(sourceNotes.length > 0 ? { sources: sourceNotes } : {}),
              },
              config,
              streamHandlers,
            );
            const normalized = normalizeAnalysisResult(result);
            if (!run.cancelled) {
              dispatch({
                type: "updateOk",
                intent: normalized.intent,
                understanding: normalized.understanding,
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
            // v0.5: cited-background source NOTES so a rationale may cite a
            // source — never raw fetched text.
            const sourceNotes = sourceNotesForCompile(state.sources);
            const result = await callLlmStream(
              "compileArtifact",
              {
                intent: state.intent,
                understanding: state.understanding,
                history: state.history,
                gaps: state.gapAssessment,
                originalIdea: state.originalIdea,
                ...(sourceNotes.length > 0 ? { sources: sourceNotes } : {}),
              },
              config,
              streamHandlers,
            );
            const artifact = normalizeArtifactResult(result);
            const markdown = renderArtifact(artifact, state.sources);
            if (!run.cancelled) dispatch({ type: "compileOk", artifact, markdown });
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

    // v0.8.2: cleanup DEFERS the abort one tick — a same-key re-fire
    // (StrictMode, Fast Refresh, config churn) re-adopts the run and cancels
    // it; a real leave or unmount lets it fire and kills the request.
    return () => teardownRun(run);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, config, runEpoch, activeId]);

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
      /**
       * Starts a NEW session from the home view; it appears in the sidebar.
       * v0.6.1: `anchorWorkspacePath` pre-anchors the session to a workspace
       * when started from a project group's [+] (grouping only — ignite still
       * owns the final workspace choice).
       */
      start: (idea: string, attachments: IdeaAttachment[] = [], anchorWorkspacePath?: string) => {
        pendingAnchorRef.current = anchorWorkspacePath ?? null;
        // v0.5 (F4): images on a vision-incapable provider start as failed
        // refs with a visible notice — the run proceeds TEXT-ONLY.
        const visionCapable = resolveVisionCapability(config);
        const hasImages = attachments.some((attachment) => attachment.kind === "image");
        setActiveId(newSessionId());
        setRunEpoch((epoch) => epoch + 1);
        setThinking("");
        dispatch({
          type: "start",
          idea,
          sources: initialSourceRefs(attachments, visionCapable),
          notice: hasImages && !visionCapable ? VISION_OFF_NOTICE : undefined,
        });
      },
      /**
       * Opens a history entry; an interrupted transient phase self-heals.
       * v0.8.2: opening the ALREADY-ACTIVE session is a no-op. Re-hydrating it
       * would bump the attempt on the persisted mid-flight phase, abort the
       * in-flight request, wipe the thinking panel and re-issue the SAME
       * logical operation from scratch — the silent restart class. The
       * sidebar row / context menu / drawer locate-fallbacks all funnel
       * through here, so one guard covers every entry point.
       */
      openSession: (id: string) => {
        if (id === activeId) return;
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
        // v0.5 (F2): deleting a session deletes its image blobs — refs live
        // in the store entry; bytes live in IndexedDB keyed by ref id.
        const entry = store.sessions.find((session) => session.id === id);
        if (entry) {
          const imageIds = (entry.state.sources ?? [])
            .filter((source) => source.kind === "image")
            .map((source) => source.id);
          void deleteIdeaImages(imageIds).catch(() => {
            // Best-effort cleanup — the session is removed regardless.
          });
        }
        const next = removeSession(store, id);
        saveSessionsStore(next);
        setSessions(next.sessions);
        if (activeId === id) goHome();
      },
      /** Back to the "New Idea" home view without deleting any history. */
      goHome,
      /**
       * v0.6 (S2/S6): attach the workspace anchor / run bookkeeping to a
       * stored session without touching its state machine.
       */
      setSessionMeta: (id: string, patch: { workspacePath?: string; run?: SessionRun }) => {
        const { store } = loadSessionsStore();
        const next = patchSessionMetaInStore(store, id, patch);
        saveSessionsStore(next);
        setSessions(next.sessions);
      },
      /** v0.6 (S6): record a run's natural exit; an explicit Stop is kept. */
      endSessionRun: (id: string) => {
        const { store } = loadSessionsStore();
        const next = endSessionRunInStore(store, id, new Date().toISOString());
        saveSessionsStore(next);
        setSessions(next.sessions);
      },
      /** v0.6 (S6): stale "running" after a restart → explicit [Re-ignite]. */
      interruptSessionRun: (id: string) => {
        const { store } = loadSessionsStore();
        const next = interruptSessionRunInStore(store, id);
        saveSessionsStore(next);
        setSessions(next.sessions);
      },
      /**
       * AUQ-1 first-class decision commit: the clicked option's id rides into
       * the answer so the committed record can identify the exact selection
       * (the reducer strips it again unless it belongs to the current
       * question; custom answers never carry one).
       */
      selectOption: (option: { id: string; label: string; description?: string }) =>
        dispatch({
          type: "answer",
          answer: {
            kind: "option",
            text: option.description ? `${option.label} — ${option.description}` : option.label,
            optionLabel: option.label,
            optionDescription: option.description,
            selectedOptionId: option.id,
          },
        }),
      submitCustom: (text: string) =>
        dispatch({ type: "answer", answer: { kind: "custom", text } }),
      reshuffle: () => dispatch({ type: "reshuffle" }),
      /**
       * v0.7.3 reversible clarification: return to the previous answered
       * question with its pre-answer state restored (checkpoint restore, not
       * LLM replay). Purely local — the machine stays in waitingForUser, so
       * no LLM call runs until the user submits the replacement answer.
       */
      back: () => dispatch({ type: "back" }),
      finish: () => dispatch({ type: "finish" }),
      retry: () => dispatch({ type: "retry" }),
      reset: goHome,
      editArtifact: (markdown: string) => dispatch({ type: "artifactEdited", markdown }),
      /** §22 Recompile: re-run the compiler on the unchanged intent. */
      recompile: () => dispatch({ type: "recompile" }),
    },
  };
}
