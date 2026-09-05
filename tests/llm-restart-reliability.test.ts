// @vitest-environment jsdom
import { StrictMode, act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { emptySession } from "@/lib/types";
import type { LlmConfig } from "@/lib/types";
import { useSessionMachine } from "@/hooks/useSessionMachine";
import { sessionsStoreSchema } from "@/lib/schemas";

/*
 * v0.8.2 — no-mystery-restart reliability (the silent LLM restart class).
 *
 * Root cause under test (effect layer of useSessionMachine): any effect
 * re-fire whose run key changed re-issues the SAME logical operation as a
 * brand-new physical request, discarding in-flight work without any visible
 * interruption. The user-visible trigger: re-opening the ALREADY-ACTIVE
 * session in the sidebar while a clarification operation streams — the
 * persisted mid-flight phase rehydrates with a bumped attempt, the in-flight
 * request is aborted, the thinking panel wipes, and the model visibly starts
 * over from scratch. A config-identity change mid-flight has the sibling
 * failure: the request is aborted and never re-issued (silent hang).
 *
 * These tests run the REAL hook under REAL React 19 StrictMode semantics
 * (jsdom), with callLlmStream mocked at the client boundary so every
 * invocation is one physical browser→server request. Assertions count those
 * invocations and check whether the in-flight request was aborted.
 */

// ---------------------------------------------------------------------------
// callLlmStream mock — every invocation is one physical client request.
// analyzeIdea flights are held on a deferred the test controls; the follow-up
// operations resolve immediately so a delivered result flows to a terminal
// phase deterministically.
// ---------------------------------------------------------------------------

interface RecordedCall {
  operation: string;
  handlers: {
    onReasoning?: (delta: string) => void;
    onStatus?: (message: string) => void;
    signal?: AbortSignal;
  };
  /** Present only for held (analyzeIdea) flights. */
  deferred?: { resolve: (value: unknown) => void; settled: boolean };
}

const recorded = vi.hoisted(() => ({
  calls: [] as RecordedCall[],
  deferreds: [] as Array<{ resolve: (value: unknown) => void; settled: boolean }>,
  /** Set post-hoist: per-operation immediate responses for follow-up flights. */
  respond: null as null | ((operation: string) => unknown),
}));

vi.mock("@/lib/llm/client", () => {
  class LlmError extends Error {
    code: string;
    retryable: boolean;
    constructor(message: string, code: string, retryable: boolean) {
      super(message);
      this.name = "LlmError";
      this.code = code;
      this.retryable = retryable;
    }
  }
  return {
    LlmError,
    callLlmStream: (
      operation: string,
      _payload: unknown,
      _config: unknown,
      handlers?: RecordedCall["handlers"],
    ): Promise<unknown> => {
      const call: RecordedCall = { operation, handlers: handlers ?? {} };
      recorded.calls.push(call);
      const immediate = recorded.respond?.(operation);
      if (immediate !== undefined) return Promise.resolve(immediate);
      return new Promise<unknown>((resolve, reject) => {
        const deferred = { resolve, settled: false };
        call.deferred = deferred;
        recorded.deferreds.push(deferred);
        call.handlers.signal?.addEventListener("abort", () => {
          console.log("[debug] ABORT stack:", (new Error().stack ?? "").split("\n").slice(1, 6).join(" | "));
          if (deferred.settled) return;
          deferred.settled = true;
          reject(new LlmError("The request was cancelled.", "aborted", false));
        });
      });
    },
  };
});

// ---------------------------------------------------------------------------
// Fixtures (schema-valid shapes, reused from the wire contract).
// ---------------------------------------------------------------------------

const IDEA = "我想优化我的舞萌查分软件";

const CONFIG: LlmConfig = {
  provider: "openai-compatible",
  model: "deepseek-v4",
  apiKey: "sk-test",
  baseURL: "https://api.example.com/v1",
};

const ANALYSIS_ENVELOPE = {
  intent: {
    schemaVersion: "1",
    goal: IDEA,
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
    workingTheory: "The user wants to improve an existing maimai score checker.",
    decisionFrontier: [
      {
        id: "d1",
        decision: "Which improvement comes first?",
        whyItMatters: "It changes what the tool optimizes for.",
        competingDirections: ["Faster queries", "Better charts"],
      },
    ],
  },
  gaps: {
    sufficientlyClear: false,
    remainingGaps: ["Which improvement comes first?"],
    remainingCriticalDimensions: ["d1"],
  },
};

const QUESTION_ENVELOPE = {
  question: {
    id: "q1",
    question: "Which improvement matters most?",
    options: [
      { id: "o1", label: "Faster queries", description: "The first direction." },
      { id: "o2", label: "Better charts", description: "The second direction." },
    ],
    recommendedOptionId: "o1",
    addressesDecision: "d1",
  },
};

const ARTIFACT_ENVELOPE = {
  artifact: {
    schemaVersion: "3",
    objective: IDEA,
    context: null,
    requirements: null,
    constraints: null,
    acceptanceCriteria: null,
    deliverables: null,
    decisions: null,
    prompterInterpretation: "Interpretation.",
    executionStrategy: ["Step one.", "Step two."],
    expertDefaults: null,
    unresolvedItems: null,
  },
};

function immediateResponse(operation: string): unknown {
  switch (operation) {
    case "generateQuestion":
      return QUESTION_ENVELOPE;
    case "updateIntent":
      return ANALYSIS_ENVELOPE;
    case "compileArtifact":
      return ARTIFACT_ENVELOPE;
    default:
      // analyzeIdea (and anything unexpected) is held on a test-controlled deferred.
      return undefined;
  }
}

// Only analyzeIdea flights are held on test-controlled deferreds; follow-up
// operations resolve immediately so a delivered result flows to a stable phase.
recorded.respond = immediateResponse;

function analyzeCalls(): RecordedCall[] {
  return recorded.calls.filter((call) => call.operation === "analyzeIdea");
}

/** Resolves the pending analyzeIdea flight (analysis → question → waitingForUser). */
async function resolvePendingAnalysis(): Promise<void> {
  const call = recorded.calls.find(
    (entry) => entry.operation === "analyzeIdea" && entry.deferred && !entry.deferred.settled,
  );
  if (!call?.deferred) throw new Error("no pending analyzeIdea flight");
  call.deferred.settled = true;
  call.deferred.resolve(ANALYSIS_ENVELOPE);
}

const ASYNC_PHASES = new Set(["analyzing", "researching", "questionGenerating", "updatingIntent", "compiling"]);

/** Flushes the dispatch cascade (terminal result → next phase → its flight) deterministically. */
async function settleMachine(): Promise<void> {
  for (let i = 0; i < 10 && ASYNC_PHASES.has(machine().state.phase); i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

// ---------------------------------------------------------------------------
// React harness — the real hook, rendered under StrictMode like next dev.
// ---------------------------------------------------------------------------

type Machine = ReturnType<typeof useSessionMachine> & { setConfig: (next: LlmConfig) => void };

const harness: { current: Machine | null } = { current: null };

function Host({ initialConfig }: { initialConfig: LlmConfig }) {
  const [config, setConfig] = useState(initialConfig);
  const machine = useSessionMachine(config);
  harness.current = { ...machine, setConfig };
  return null;
}

let container: HTMLDivElement;
let root: Root | null = null;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  window.localStorage.clear();
  recorded.calls = [];
  recorded.deferreds = [];
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(() => {
  if (root) {
    act(() => root!.unmount());
    root = null;
  }
  container.remove();
  harness.current = null;
});

function mount(strictMode = true): void {
  root = createRoot(container);
  const host = createElement(Host, { initialConfig: CONFIG });
  act(() => {
    root!.render(strictMode ? createElement(StrictMode, null, host) : host);
  });
}

function machine(): Machine {
  if (!harness.current) throw new Error("harness not mounted");
  return harness.current;
}

/** Seeds the sessions store directly (schema-validated, like the app reads it). */
function seedStore(sessions: Array<{ id: string; state: unknown }>): void {
  const now = new Date().toISOString();
  const store = {
    schemaVersion: "1",
    activeSessionId: null,
    sessions: sessions.map((entry) => ({ id: entry.id, createdAt: now, updatedAt: now, state: entry.state })),
  };
  window.localStorage.setItem(
    "intent-compiler.sessions.v1",
    JSON.stringify(sessionsStoreSchema.parse(store)),
  );
}

// ---------------------------------------------------------------------------
// The incident: re-opening the ACTIVE session mid-flight must never restart
// the physical request.
// ---------------------------------------------------------------------------

describe("no mystery restarts — effect layer (real React semantics)", () => {
  it("re-opening the already-active session mid-flight does NOT abort or restart the request", async () => {
    mount();
    await act(async () => {
      machine().actions.start(IDEA);
    });
    expect(analyzeCalls().length).toBe(1);
    const first = analyzeCalls()[0];

    // The user clicks the active session's sidebar row while reasoning streams.
    await act(async () => {
      machine().actions.openSession(machine().activeId!);
    });

    // No second physical request for the same logical operation…
    expect(analyzeCalls().length).toBe(1);
    // …and the in-flight request was never aborted.
    expect(first.handlers.signal?.aborted).toBe(false);

    // The operation still completes and the machine advances.
    await resolvePendingAnalysis();
    await settleMachine();
    expect(machine().state.phase).toBe("waitingForUser");
  });

  it("a config-identity change mid-flight does not abort the in-flight request", async () => {
    mount();
    await act(async () => {
      machine().actions.start(IDEA);
    });
    const first = analyzeCalls()[0];

    // Saving settings (same content, new object identity) re-renders the host.
    await act(async () => {
      machine().setConfig({ ...CONFIG, apiKey: "sk-test-2" });
    });

    expect(first.handlers.signal?.aborted).toBe(false);
    expect(analyzeCalls().length).toBe(1);

    await resolvePendingAnalysis();
    await settleMachine();
    expect(machine().state.phase).toBe("waitingForUser");
  });

  it("opening a DIFFERENT session mid-flight aborts the flight exactly once (intended switch)", async () => {
    seedStore([{ id: "session-b", state: { ...emptySession(), originalIdea: "Session B idea", phase: "done" } }]);
    mount();
    await act(async () => {
      machine().actions.start(IDEA);
    });
    const first = analyzeCalls()[0];

    await act(async () => {
      machine().actions.openSession("session-b");
    });

    // The switch intentionally stops session A's flight — nothing restarts it.
    expect(first.handlers.signal?.aborted).toBe(true);
    expect(analyzeCalls().length).toBe(1);
    expect(machine().activeId).toBe("session-b");
    expect(machine().state.phase).toBe("done");
  });

  it("a restored mid-flight session re-runs ONCE and says so (reload self-heal is visible)", async () => {
    seedStore([
      { id: "session-c", state: { ...emptySession(), originalIdea: IDEA, phase: "analyzing", attempt: 3 } },
    ]);
    mount();
    await act(async () => {
      machine().actions.openSession("session-c");
    });

    // Exactly one physical request for the restored logical operation.
    expect(analyzeCalls().length).toBe(1);
    // The restart is visible: a restore notice explains that the interrupted
    // step is running again from the start.
    expect(machine().state.notice).toContain("restored");

    await resolvePendingAnalysis();
    await settleMachine();
    expect(machine().state.phase).toBe("waitingForUser");
  });

  it("StrictMode double-invocation at mount never duplicates a physical request", async () => {
    mount();
    await act(async () => {
      machine().actions.start(IDEA);
    });
    expect(analyzeCalls().length).toBe(1);
  });
});

afterAll(() => {
  // Nothing global to tear down beyond per-test cleanup.
});
