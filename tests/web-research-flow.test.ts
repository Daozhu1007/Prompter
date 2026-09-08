import { describe, expect, it } from "vitest";
import { resolveWebSearch } from "@/lib/config";
import { sessionReducer, type SessionAction } from "@/lib/engine/reducer";
import { runWebSearch, selectAutoProviders } from "@/lib/search";
import type { SearchFetch } from "@/lib/search/types";
import { WEB_SEARCH_FAILED_NOTICE, DEFAULT_QUESTION_CAP } from "@/lib/constants";
import { renderArtifact } from "@/lib/compiler/render";
import {
  llmConfigSchema,
  normalizeAnalysisResult,
  normalizeArtifactResult,
  normalizeQuestionResult,
  sessionSchema,
  wireClarificationQuestionSchema,
  type ResearchNeed,
  type SearchEvidence,
} from "@/lib/schemas";
import { emptySession } from "@/lib/types";
import type { LlmConfig, SessionState } from "@/lib/types";

/**
 * v0.8 research augmentation flow (spec §12 A–E, I, J, K): the pure reducer
 * owns all state while this driver plays the effect layer exactly like
 * useSessionMachine — async phase → LLM call (scripted analyses, so the
 * research decision and the theory revision are controlled inputs) or the
 * REAL Prompter search layer (mocked fetch; CI never touches live endpoints).
 * Proves the one-pass loop guard, the non-fatal failure path, provenance
 * separation, and persistence/back behavior.
 */

const IDEA = "I want to know the details of GPT-6 Astra and create an AI capability ranking.";
const SESSION = "flow-session-1";

// The live Exa wire shape (SSE framing), scripted GPT-6 Astra evidence.
function exaSseOk(): Response {
  const text = [
    "Title: OpenAI Launches GPT-6 Astra — Bloomberg",
    "URL: https://www.bloomberg.com/gpt6-astra",
    "Published: 2026-09-03",
    "Highlights:",
    "GPT-6 Astra rolled out to business users; a safeguarded version ships to paid ChatGPT users.",
  ].join("\n");
  return new Response(
    `event: message\ndata: ${JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      result: { content: [{ type: "text", text }] },
    })}\n\n`,
    { status: 200, headers: { "content-type": "text/event-stream" } },
  );
}

function mockSearchFetch(): { fetch: SearchFetch; calls: string[] } {
  const calls: string[] = [];
  const fetch = (async (input: RequestInfo | URL) => {
    calls.push(typeof input === "string" ? input : String(input));
    return exaSseOk();
  }) as SearchFetch;
  return { fetch, calls };
}

// ---------------------------------------------------------------------------
// Scripted Intent Analysis envelopes (the LLM is NOT under test here).
// ---------------------------------------------------------------------------

const THEORY_A = "Working theory A: the user wants a ranking of current frontier AI models anchored on the newly released GPT-6 Astra.";
const THEORY_B = "Working theory B: the evidence shows GPT-6 Astra is a released frontier model with documented capability tiers — the user wants a capability comparison against other 2026 frontier models.";

function frontier(decisions: Array<{ id: string; decision: string }>) {
  return decisions.map((entry) => ({
    id: entry.id,
    decision: entry.decision,
    whyItMatters: "A different choice changes the artifact's success definition.",
    competingDirections: ["Direction one", "Direction two", "Direction three"],
  }));
}

function analysisEnvelope(options: {
  theory: string;
  decisions: Array<{ id: string; decision: string }>;
  researchNeed: ResearchNeed | null;
  goal?: string;
}): unknown {
  return {
    intent: {
      schemaVersion: "1",
      goal: options.goal ?? IDEA,
      context: null,
      requirements: [],
      constraints: [],
      preferences: [],
      environment: null,
      integrations: [],
      acceptanceCriteria: [],
      decisions: [],
      unresolvedQuestions: [],
    },
    understanding: {
      workingTheory: options.theory,
      decisionFrontier: frontier(options.decisions),
    },
    gaps: {
      sufficientlyClear: options.decisions.length === 0,
      remainingGaps: options.decisions.map((entry) => entry.decision),
      remainingCriticalDimensions: options.decisions.length > 0 ? ["goal"] : [],
    },
    ...(options.researchNeed ? { researchNeed: options.researchNeed } : {}),
  };
}

const NEED_CURRENT = (queries: string[]): ResearchNeed => ({
  needed: true,
  reason: "The ranking hinges on facts about a model released days ago.",
  queries,
  freshness: "current",
});

const NO_NEED: ResearchNeed = { needed: false, reason: null, queries: [], freshness: null };

const CRITERIA = { id: "criteria", decision: "Which criteria should anchor the ranking?" };
const AUDIENCE = { id: "audience", decision: "Who is the ranking for?" };

function firstPass(options?: {
  needed?: boolean;
  queries?: string[];
  goal?: string;
  decisions?: Array<{ id: string; decision: string }>;
}): unknown {
  const needed = options?.needed ?? true;
  return analysisEnvelope({
    theory: THEORY_A,
    decisions: options?.decisions ?? [CRITERIA, AUDIENCE],
    researchNeed: needed ? NEED_CURRENT(options?.queries ?? ["GPT-6 Astra capabilities benchmarks"]) : NO_NEED,
    goal: options?.goal,
  });
}

/** The SECOND (authoritative) pass: theory B — the evidence contradicted A. */
function secondPass(needed: boolean, decisions: Array<{ id: string; decision: string }> = []): unknown {
  return analysisEnvelope({
    theory: THEORY_B,
    decisions,
    researchNeed: needed ? NEED_CURRENT(["why would you search again"]) : NO_NEED,
  });
}

// ---------------------------------------------------------------------------
// Effect-layer driver (mirrors useSessionMachine's research wiring verbatim).
// ---------------------------------------------------------------------------

interface DriverOptions {
  config: LlmConfig;
  fetch: SearchFetch;
  calls: string[];
  analyzePayloads: Array<{ webEvidence: SearchEvidence[]; researchStatus: string }>;
  /** Override for the FIRST analysis only (test B's not-needed scenario). */
  firstEnvelope?: unknown;
  /** Override for the SECOND (post-research) analysis envelope. */
  secondEnvelope?: unknown;
}

async function driverAction(state: SessionState, options: DriverOptions): Promise<SessionAction> {
  switch (state.phase) {
    case "analyzing": {
      const webEvidence = state.researchStatus === "ok" ? state.researchEvidence : [];
      options.analyzePayloads.push({ webEvidence, researchStatus: state.researchStatus });
      const envelope =
        webEvidence.length > 0
          ? (options.secondEnvelope ?? secondPass(false))
          : (options.firstEnvelope ?? firstPass());
      const normalized = normalizeAnalysisResult(envelope);
      return {
        type: "analysisOk",
        intent: normalized.intent,
        understanding: normalized.understanding,
        gaps: normalized.gaps,
        cap: DEFAULT_QUESTION_CAP,
        researchNeed: normalized.researchNeed,
        webSearchEnabled: resolveWebSearch(options.config).enabled,
      };
    }
    case "researching": {
      const outcome = await runWebSearch({
        queries: state.researchNeed?.queries ?? [],
        provider: resolveWebSearch(options.config).provider,
        sessionId: SESSION,
        fetchImpl: options.fetch,
      });
      return {
        type: "researchOk",
        status: outcome.status,
        evidence: outcome.status === "ok" ? outcome.evidence : [],
        cap: DEFAULT_QUESTION_CAP,
        notice:
          outcome.status === "failed"
            ? `${WEB_SEARCH_FAILED_NOTICE} (${outcome.reason})`
            : undefined,
      };
    }
    case "questionGenerating": {
      const candidate = state.understanding?.decisionFrontier[0] ?? CRITERIA;
      const question = wireClarificationQuestionSchema.parse({
        id: `q-${candidate.id}`,
        question: candidate.decision,
        options: [
          { id: "o1", label: "Direction one", description: "The first direction." },
          { id: "o2", label: "Direction two", description: "The second direction." },
        ],
        recommendedOptionId: "o1",
        addressesDecision: candidate.id,
      });
      return { type: "questionOk", question: normalizeQuestionResult({ question }) };
    }
    case "updatingIntent": {
      // Scripted update: the answer resolves the addressed decision; the
      // theory extends. Enough structure to exercise the loop and Back.
      const remaining = (state.understanding?.decisionFrontier ?? []).filter(
        (entry) => entry.id !== state.currentQuestion?.addressesDecision,
      );
      const intent = structuredClone(state.intent!);
      intent.decisions.push(`Resolved: ${state.pendingAnswer?.text ?? ""}`);
      return {
        type: "updateOk",
        intent,
        understanding: {
          workingTheory: `${state.understanding?.workingTheory ?? THEORY_A} The user resolved one direction.`,
          decisionFrontier: remaining,
        },
        gaps: {
          sufficientlyClear: remaining.length === 0,
          remainingGaps: remaining.map((entry) => entry.decision),
          remainingCriticalDimensions: remaining.length > 0 ? ["goal"] : [],
        },
        cap: DEFAULT_QUESTION_CAP,
      };
    }
    case "compiling": {
      const artifact = normalizeArtifactResult({
        artifact: {
          schemaVersion: "3",
          objective: state.intent!.goal ?? IDEA,
          context: null,
          requirements: null,
          constraints: null,
          acceptanceCriteria: null,
          deliverables: null,
          decisions: null,
          prompterInterpretation: state.understanding?.workingTheory ?? "Interpretation.",
          executionStrategy: ["Step one.", "Step two."],
          expertDefaults: null,
          unresolvedItems: null,
        },
      });
      return { type: "compileOk", artifact, markdown: renderArtifact(artifact, state.sources) };
    }
    default:
      throw new Error(`Driver cannot act in phase ${state.phase}`);
  }
}

async function runFlow(
  options: DriverOptions,
  idea: string = IDEA,
): Promise<{ state: SessionState; phases: string[] }> {
  let state = sessionReducer(emptySession(), { type: "start", idea });
  const phases: string[] = [state.phase];
  let rounds = 0;
  while (state.phase !== "done" && state.phase !== "error") {
    rounds += 1;
    expect(rounds).toBeLessThan(15);
    const action =
      state.phase === "waitingForUser" && state.currentQuestion
        ? ({
            type: "answer",
            answer: {
              kind: "option",
              text: state.currentQuestion.options[0]!.label,
              optionLabel: state.currentQuestion.options[0]!.label,
              selectedOptionId: state.currentQuestion.options[0]!.id,
            },
          } as SessionAction)
        : await driverAction(state, options);
    state = sessionReducer(state, action);
    phases.push(state.phase);
  }
  return { state, phases };
}

function researchConfig(provider: LlmConfig["provider"]): LlmConfig {
  return llmConfigSchema.parse({
    provider,
    model: provider === "anthropic" ? "claude-sonnet-4-5" : "gpt-5.5",
    apiKey: "k",
    webSearch: { enabled: true, provider: "auto" },
  }) as LlmConfig;
}

describe("web research flow (spec §12)", () => {
  it("B: no research — ResearchNeed=false means zero search requests", async () => {
    const { fetch, calls } = mockSearchFetch();
    const { state, phases } = await runFlow(
      {
        config: researchConfig("openai"),
        fetch,
        calls,
        analyzePayloads: [],
        firstEnvelope: firstPass({ needed: false }),
      },
      "Add dark mode to my website.",
    );
    expect(calls).toHaveLength(0);
    expect(state.phase).toBe("done");
    expect(phases).not.toContain("researching");
    expect(state.researchStatus).toBe("none");
    expect(state.researchEvidence).toHaveLength(0);
  });

  it("C: current factual request — search occurs, evidence enters the second analysis, clarification waits for it", async () => {
    const { fetch, calls } = mockSearchFetch();
    const analyzePayloads: DriverOptions["analyzePayloads"] = [];
    // The second pass keeps one decision so a question is actually generated
    // after the augmented understanding exists.
    const { state, phases } = await runFlow({
      config: researchConfig("anthropic"),
      fetch,
      calls,
      analyzePayloads,
      secondEnvelope: secondPass(false, [CRITERIA]),
    });
    // One Exa MCP call for the single query, before any question.
    expect(calls).toHaveLength(1);
    expect(phases.indexOf("researching")).toBe(1);
    expect(phases.indexOf("analyzing", 1)).toBe(2);
    expect(phases.indexOf("questionGenerating")).toBeGreaterThan(2);
    expect(state.researchStatus).toBe("ok");
    expect(state.researchEvidence.length).toBeGreaterThan(0);
    expect(state.researchEvidence[0]!.provider).toBe("exa");
    // The FIRST analyze saw no evidence; the SECOND carried it.
    expect(analyzePayloads[0]).toMatchObject({ researchStatus: "none", webEvidence: [] });
    expect(analyzePayloads[1]!.researchStatus).toBe("ok");
    expect(analyzePayloads[1]!.webEvidence.length).toBeGreaterThan(0);
  });

  it("D: the second (authoritative) analysis replaces the first working theory", async () => {
    const { fetch } = mockSearchFetch();
    const { state } = await runFlow({
      config: researchConfig("openai"),
      fetch,
      calls: [],
      analyzePayloads: [],
    });
    expect(state.understanding?.workingTheory).toBe(THEORY_B);
    expect(state.understanding?.workingTheory).not.toContain("Working theory A");
  });

  it("E: loop guard — a research-needing second analysis never triggers another cycle", async () => {
    const { fetch, calls } = mockSearchFetch();
    const options: DriverOptions = { config: researchConfig("openai"), fetch, calls, analyzePayloads: [] };
    let state = sessionReducer(emptySession(), { type: "start", idea: IDEA });
    const phases: string[] = [state.phase];
    let rounds = 0;
    while (state.phase !== "done" && state.phase !== "error") {
      rounds += 1;
      expect(rounds).toBeLessThan(15);
      let action: SessionAction;
      if (state.phase === "waitingForUser" && state.currentQuestion) {
        action = { type: "answer", answer: { kind: "option", text: "x", optionLabel: "x", selectedOptionId: state.currentQuestion.options[0]!.id } };
      } else if (state.phase === "analyzing" && state.researchStatus === "ok") {
        // The second pass STILL asks for research (fresh queries) — the
        // engine must ignore it.
        const normalized = normalizeAnalysisResult(secondPass(true));
        action = {
          type: "analysisOk",
          intent: normalized.intent,
          understanding: normalized.understanding,
          gaps: normalized.gaps,
          cap: DEFAULT_QUESTION_CAP,
          researchNeed: normalized.researchNeed,
          webSearchEnabled: resolveWebSearch(options.config).enabled,
        };
      } else {
        action = await driverAction(state, options);
      }
      state = sessionReducer(state, action);
      phases.push(state.phase);
    }
    // Exactly one research cycle: one search call, one researching phase —
    // the second pass's needed=true did NOT re-arm it.
    expect(calls).toHaveLength(1);
    expect(phases.filter((phase) => phase === "researching")).toHaveLength(1);
    expect(state.researchStatus).toBe("ok");
    expect(state.understanding?.workingTheory).toBe(THEORY_B);
  });

  it("I: complete search failure is non-fatal — clarification continues from the first understanding", async () => {
    const calls: string[] = [];
    const fetch = (async (input: RequestInfo | URL) => {
      calls.push(typeof input === "string" ? input : String(input));
      return new Response(JSON.stringify({}), { status: 500 });
    }) as SearchFetch;
    const analyzePayloads: DriverOptions["analyzePayloads"] = [];
    const { state, phases } = await runFlow({
      config: researchConfig("anthropic"),
      fetch,
      calls,
      analyzePayloads,
    });
    expect(calls.length).toBeGreaterThanOrEqual(2); // primary + one fallback
    expect(phases[1]).toBe("researching");
    expect(state.phase).toBe("done");
    expect(state.researchStatus).toBe("failed");
    expect(state.researchEvidence).toHaveLength(0);
    expect(state.notice).toContain(WEB_SEARCH_FAILED_NOTICE);
    // The first-pass understanding survived and drove clarification (the
    // scripted updates extend it, but it never becomes the second theory).
    expect(state.understanding?.workingTheory.startsWith(THEORY_A)).toBe(true);
    // No analysis ever ran with evidence.
    expect(analyzePayloads.every((payload) => payload.webEvidence.length === 0)).toBe(true);
  });

  it("J: web evidence keeps web-search provenance — never user intent, never a user source", async () => {
    const { fetch } = mockSearchFetch();
    const { state } = await runFlow({
      config: researchConfig("openai"),
      fetch,
      calls: [],
      analyzePayloads: [],
      secondEnvelope: secondPass(false, [CRITERIA]),
    });
    expect(state.researchEvidence.length).toBeGreaterThan(0);
    for (const evidence of state.researchEvidence) {
      expect(["exa", "parallel"]).toContain(evidence.provider);
      expect(evidence.url).toMatch(/^https?:\/\//);
      expect(evidence.query.length).toBeGreaterThan(0);
    }
    // Evidence influenced the INTERPRETATION only: intent stays exactly what
    // the analysis returned (no code-injected requirements), and the
    // user-source list never absorbed web results.
    expect(state.intent?.requirements).toEqual([]);
    expect(state.intent?.decisions).toEqual(["Resolved: Direction one"]);
    expect(state.sources).toHaveLength(0);
  });

  it("K1: old sessions without research fields load with safe defaults", () => {
    const legacy = {
      phase: "waitingForUser",
      attempt: 3,
      originalIdea: "older idea",
      sources: [],
      intent: null,
      understanding: null,
      currentQuestion: null,
      pendingAnswer: null,
      history: [],
      checkpoints: [],
      revisingAnswer: null,
      gapAssessment: null,
      artifact: null,
      artifactMarkdown: null,
      reshuffleCount: 0,
      error: null,
      noDeltaStreak: 0,
      notice: null,
    };
    const parsed = sessionSchema.safeParse(legacy);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.researchNeed).toBeNull();
    expect(parsed.data.researchStatus).toBe("none");
    expect(parsed.data.researchEvidence).toEqual([]);
  });

  it("K2: research state survives a persistence round-trip", async () => {
    const { fetch, calls } = mockSearchFetch();
    const { state } = await runFlow({
      config: researchConfig("openai"),
      fetch,
      calls,
      analyzePayloads: [],
    });
    const restored = sessionSchema.parse(JSON.parse(JSON.stringify(state)));
    expect(restored.researchStatus).toBe("ok");
    expect(restored.researchEvidence).toEqual(state.researchEvidence);
    expect(restored.researchNeed?.queries).toEqual(state.researchNeed?.queries);
  });

  it("K3: Back restores the pre-answer state without re-running research", async () => {
    const { fetch, calls } = mockSearchFetch();
    const options: DriverOptions = {
      config: researchConfig("openai"),
      fetch,
      calls,
      analyzePayloads: [],
      secondEnvelope: secondPass(false, [CRITERIA, AUDIENCE]),
    };
    let state = sessionReducer(emptySession(), { type: "start", idea: IDEA });
    let rounds = 0;
    while (state.phase !== "done" && state.phase !== "error") {
      rounds += 1;
      expect(rounds).toBeLessThan(15);
      if (state.phase === "waitingForUser" && state.checkpoints.length >= 1) {
        // Stop at the SECOND question and go back instead of answering.
        state = sessionReducer(state, { type: "back" });
        expect(state.phase).toBe("waitingForUser");
        break;
      }
      const action =
        state.phase === "waitingForUser" && state.currentQuestion
          ? ({ type: "answer", answer: { kind: "option", text: "x", optionLabel: "x", selectedOptionId: state.currentQuestion.options[0]!.id } } as SessionAction)
          : await driverAction(state, options);
      state = sessionReducer(state, action);
    }
    expect(calls).toHaveLength(1); // the single research pass — never again
    expect(state.researchStatus).toBe("ok");
    expect(state.researchEvidence.length).toBeGreaterThan(0);
    expect(state.checkpoints).toHaveLength(0); // popped by back
    // The restored question is back with the discarded answer preselected.
    expect(state.currentQuestion?.id).toContain("criteria");
    expect(state.revisingAnswer).not.toBeNull();
  });

  it("A: the search layer behaves identically for Anthropic, OpenAI, and OpenAI-compatible configs", async () => {
    const runs = [];
    for (const provider of ["anthropic", "openai", "openai-compatible"] as const) {
      const { fetch, calls } = mockSearchFetch();
      const { state } = await runFlow({
        config: researchConfig(provider),
        fetch,
        calls,
        analyzePayloads: [],
      });
      runs.push({
        provider,
        calls: calls.length,
        status: state.researchStatus,
        evidence: state.researchEvidence,
        theory: state.understanding?.workingTheory,
      });
    }
    expect(runs[0]!.calls).toEqual(runs[1]!.calls);
    expect(runs[0]!.calls).toEqual(runs[2]!.calls);
    expect(runs[0]!.status).toBe("ok");
    expect(runs.map((run) => run.evidence)).toEqual([
      runs[0]!.evidence,
      runs[0]!.evidence,
      runs[0]!.evidence,
    ]);
    expect(runs.every((run) => run.theory === THEORY_B)).toBe(true);
  });

  it("the research gate stays shut when Web Search is disabled or no query survived", () => {
    const disabledConfig = llmConfigSchema.parse({
      provider: "openai",
      model: "gpt-5.5",
      apiKey: "k",
      webSearch: { enabled: false, provider: "auto" },
    }) as LlmConfig;
    const { fetch, calls } = mockSearchFetch();
    let state = sessionReducer(emptySession(), { type: "start", idea: IDEA });
    const first = normalizeAnalysisResult(firstPass());
    state = sessionReducer(state, {
      type: "analysisOk",
      intent: first.intent,
      understanding: first.understanding,
      gaps: first.gaps,
      cap: DEFAULT_QUESTION_CAP,
      researchNeed: first.researchNeed,
      webSearchEnabled: resolveWebSearch(disabledConfig).enabled,
    });
    expect(state.phase).toBe("questionGenerating");
    expect(calls).toHaveLength(0);

    // needed=true but both queries empty → no search possible.
    const { fetch: fetch2, calls: calls2 } = mockSearchFetch();
    let state2 = sessionReducer(emptySession(), { type: "start", idea: IDEA });
    const emptyQueries = normalizeAnalysisResult(firstPass({ queries: ["  ", ""] }));
    state2 = sessionReducer(state2, {
      type: "analysisOk",
      intent: emptyQueries.intent,
      understanding: emptyQueries.understanding,
      gaps: emptyQueries.gaps,
      cap: DEFAULT_QUESTION_CAP,
      researchNeed: emptyQueries.researchNeed,
      webSearchEnabled: true,
    });
    expect(state2.phase).toBe("questionGenerating");
    expect(calls2).toHaveLength(0);
    void fetch;
    void fetch2;
  });
});
