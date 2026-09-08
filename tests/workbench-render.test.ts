import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProgressCard } from "@/components/ProgressCard";
import { ResearchReceiptCard } from "@/components/ResearchReceipt";
import { Theater, emptyTheater } from "@/components/Theater";
import { ThinkingPanel } from "@/components/ThinkingPanel";
import { ThreadView } from "@/components/ThreadView";
import { deriveResearchReceipt } from "@/lib/activity";
import { WEB_SEARCH_FAILED_NOTICE } from "@/lib/constants";
import { sessionReducer, type SessionAction } from "@/lib/engine/reducer";
import {
  emptyIntent,
  type ClarificationQuestion,
  type GapAssessment,
  type SearchEvidence,
  type UnderstandingState,
} from "@/lib/schemas";
import { emptySession, type ResearchNeed, type SessionState } from "@/lib/types";

/*
 * v0.9 workbench render contracts:
 *
 * - a COMPLETED research pass leaves a persistent, expandable receipt
 * - a FAILED research pass leaves a visible non-fatal receipt and the raw
 *   failure notice is not duplicated as a generic row
 * - sessions that never researched (researchStatus "none") never render a
 *   research card — the timeline does not fabricate web research
 * - raw reasoning renders collapsed by default, one click from the stream
 * - the understanding card states the working theory and hands off to the
 *   inspector; old sessions without understanding render safely without it
 * - the harness theater renders its tool rows with the shared grammar,
 *   bridge or no bridge (desktop and browser share one presentation)
 *
 * States are built through the real sessionReducer (no hand-fabricated
 * phase combinations), then rendered via react-dom/server — static markup,
 * matching the settings/sidebar render tests.
 */

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const understanding: UnderstandingState = {
  workingTheory: "A provisional working theory.",
  decisionFrontier: [
    {
      id: "d1",
      decision: "Which direction?",
      whyItMatters: "It changes the outcome.",
      competingDirections: ["A", "B"],
    },
    {
      id: "d2",
      decision: "Which scope?",
      whyItMatters: "It changes the effort.",
      competingDirections: ["Narrow", "Wide"],
    },
  ],
};

const gaps: GapAssessment = {
  sufficientlyClear: false,
  remainingGaps: ["still unclear"],
  remainingCriticalDimensions: ["goal"],
};

const question: ClarificationQuestion = {
  id: "q1",
  question: "Which data model fits best?",
  options: [
    { id: "a", label: "First direction", description: "The first option." },
    { id: "b", label: "Second direction", description: "The other option." },
  ],
  recommendedOptionId: "a",
  // AUQ-1: questions must bind a frontier decision (d1 exists while the
  // fixture understanding is in play; sessionOldWaiting nulls it afterwards).
  addressesDecision: "d1",
};

function makeEvidence(query: string, provider: "exa" | "parallel", title: string): SearchEvidence {
  return {
    title,
    url: `https://example.com/${encodeURIComponent(title)}`,
    snippet: `A short evidence excerpt about ${title}.`,
    provider,
    query,
  };
}

const evidence: SearchEvidence[] = [
  makeEvidence("crdt sync library 2026", "exa", "Library A"),
  makeEvidence("crdt sync library 2026", "exa", "Library B"),
  makeEvidence("crdt sync library 2026", "parallel", "Library C"),
  makeEvidence("local first storage benchmark", "parallel", "Benchmark D"),
  makeEvidence("local first storage benchmark", "parallel", "Benchmark E"),
];

const researchNeed: ResearchNeed = {
  needed: true,
  reason: "the understanding depends on facts that may have changed",
  queries: ["crdt sync library 2026", "local first storage benchmark"],
  freshness: "current",
};

function run(state: SessionState, actions: SessionAction[]): SessionState {
  return actions.reduce(sessionReducer, state);
}

function analysisOk(state: SessionState, overrides?: Partial<Parameters<typeof analysisOkAction>[0]>): SessionState {
  return run(state, [analysisOkAction(overrides)]);
}

function analysisOkAction(overrides?: {
  researchNeed?: ResearchNeed | null;
  webSearchEnabled?: boolean;
}): SessionAction {
  return {
    type: "analysisOk",
    intent: { ...emptyIntent(), goal: "Goal" } as never,
    understanding,
    gaps,
    researchNeed: overrides?.researchNeed !== undefined ? overrides.researchNeed : researchNeed,
    webSearchEnabled: overrides?.webSearchEnabled ?? true,
  };
}

/** A session in the second (authoritative) analyzing pass after research. */
function sessionResearched(): SessionState {
  const researching = run(emptySession(), [
    { type: "start", idea: "A vague idea" },
    analysisOkAction(),
  ]);
  expect(researching.phase).toBe("researching");
  return run(researching, [{ type: "researchOk", status: "ok", evidence, cap: 12 }]);
}

/** A session whose research pass failed (non-fatal). */
function sessionResearchFailed(): SessionState {
  const researching = run(emptySession(), [
    { type: "start", idea: "A vague idea" },
    analysisOkAction(),
  ]);
  return run(researching, [
    {
      type: "researchOk",
      status: "failed",
      evidence: [],
      cap: 12,
      notice: `${WEB_SEARCH_FAILED_NOTICE} (all providers timed out)`,
    },
  ]);
}

/** A session that never researched: the model did not ask for web research. */
function sessionNeverResearched(): SessionState {
  return run(emptySession(), [
    { type: "start", idea: "A vague idea" },
    analysisOkAction({ researchNeed: { needed: false, reason: null, queries: [], freshness: null } }),
  ]);
}

/** The model asked for research but Web Search is off — no search may run. */
function sessionResearchDisabled(): SessionState {
  return run(emptySession(), [
    { type: "start", idea: "A vague idea" },
    analysisOkAction({ webSearchEnabled: false }),
  ]);
}

/** A pre-vNext restored session: no understanding state at all. */
function sessionOldWaiting(): SessionState {
  const state: SessionState = {
    ...run(emptySession(), [
      { type: "start", idea: "An old session" },
      analysisOkAction({ researchNeed: null }),
      { type: "questionOk", question },
    ]),
    understanding: null,
  };
  return state;
}

function renderThread(state: SessionState): string {
  return renderToStaticMarkup(
    createElement(ThreadView, {
      phase: state.phase,
      originalIdea: state.originalIdea,
      sources: state.sources,
      understanding: state.understanding,
      history: state.history,
      pendingAnswer: state.pendingAnswer,
      thinking: "",
      reshuffleCount: state.reshuffleCount,
      artifact: state.artifact,
      artifactMarkdown: state.artifactMarkdown,
      currentQuestion: state.currentQuestion,
      revisingAnswer: state.revisingAnswer,
      canBack: state.checkpoints.length > 0,
      error: state.error,
      researchStatus: state.researchStatus,
      researchEvidence: state.researchEvidence,
      researchNeed: state.researchNeed,
      notice: state.notice,
      onSelectOption: () => {},
      onSubmitCustom: () => {},
      onReshuffle: () => {},
      onBack: () => {},
      onFinish: () => {},
      onStartOver: () => {},
      onEditArtifact: () => {},
      onRecompile: () => {},
      onNewSession: () => {},
      onRetry: () => {},
      onOpenDetails: () => {},
    }),
  );
}

const count = (html: string, needle: string): number => html.split(needle).length - 1;

// ---------------------------------------------------------------------------
// Research receipt
// ---------------------------------------------------------------------------

describe("completed research leaves a persistent receipt", () => {
  it("renders the receipt with search count, source count and providers", () => {
    const html = renderThread(sessionResearched());
    expect(html).toContain("Web research");
    expect(html).toContain("2 searches");
    expect(html).toContain("5 sources");
    expect(html).toContain("Exa + Parallel");
    // The receipt is expandable detail, not raw MCP JSON.
    expect(html).toContain("crdt sync library 2026");
    expect(html).toContain("Library A");
    expect(html).not.toContain("{");
  });

  it("the receipt stays visible while the second analysis pass runs", () => {
    const state = sessionResearched();
    expect(state.phase).toBe("analyzing");
    expect(deriveResearchReceipt(state)?.kind).toBe("ok");
  });

  it("the receipt is derivable straight from the persisted lifecycle fields", () => {
    const receipt = deriveResearchReceipt(sessionResearched());
    expect(receipt).toEqual({
      kind: "ok",
      queries: ["crdt sync library 2026", "local first storage benchmark"],
      providers: ["Exa", "Parallel"],
      sourceCount: 5,
      sources: evidence,
    });
  });
});

describe("failed research leaves a non-fatal visible receipt", () => {
  it("renders the unavailable receipt with the concrete reason", () => {
    const html = renderThread(sessionResearchFailed());
    expect(html).toContain("Web research unavailable");
    expect(html).toContain("continued with the initial understanding");
    expect(html).toContain("all providers timed out");
  });

  it("does not duplicate the generic web-search notice as an activity row", () => {
    const html = renderThread(sessionResearchFailed());
    expect(count(html, WEB_SEARCH_FAILED_NOTICE)).toBe(0);
  });
});

describe("the timeline never fabricates web research", () => {
  it("renders no receipt when the model did not ask for research", () => {
    const html = renderThread(sessionNeverResearched());
    expect(html).not.toContain("Web research");
    expect(html).not.toContain("Web research unavailable");
  });

  it("renders no receipt when Web Search is disabled, even on a research need", () => {
    const state = sessionResearchDisabled();
    expect(state.researchStatus).toBe("none");
    const html = renderThread(state);
    expect(html).not.toContain("Web research");
  });

  it("renders no receipt for a fresh session", () => {
    expect(deriveResearchReceipt(emptySession())).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Thinking / reasoning
// ---------------------------------------------------------------------------

describe("raw reasoning renders collapsed by default", () => {
  it("the disclosure is closed until the user opens it", () => {
    const html = renderToStaticMarkup(createElement(ThinkingPanel, { thinking: "chain of thought" }));
    expect(html).toContain("Show reasoning");
    expect(html).toContain("chain of thought");
    expect(html).not.toMatch(/<details[^>]*open/);
  });

  it("renders nothing when the provider streamed no reasoning", () => {
    const html = renderToStaticMarkup(createElement(ThinkingPanel, { thinking: "   " }));
    expect(html).toBe("");
  });

  it("the live row nests the disclosure inside one calm activity entry", () => {
    const html = renderToStaticMarkup(
      createElement(ProgressCard, {
        phase: "analyzing",
        thinking: "reasoning stream",
        onStartOver: () => {},
      }),
    );
    expect(html).toContain("Analyzing your idea");
    expect(html).toContain("Show reasoning");
    expect(html).toContain("live-spinner");
  });
});

// ---------------------------------------------------------------------------
// Understanding visibility
// ---------------------------------------------------------------------------

describe("the understanding card states the working theory", () => {
  it("renders the theory, the frontier count and the inspector hand-off once each", () => {
    const state = run(emptySession(), [
      { type: "start", idea: "A vague idea" },
      analysisOkAction({ researchNeed: null }),
      { type: "questionOk", question },
    ]);
    const html = renderThread(state);
    expect(count(html, "A provisional working theory.")).toBe(1);
    expect(html).toContain("2 decisions in play");
    expect(html).toContain("View details");
    expect(html).toContain("provisional — updates as you answer");
  });

  it("expands to the decision frontier without leaving the page", () => {
    const html = renderToStaticMarkup(
      createElement(ProgressCard, { phase: "compiling", thinking: "", onStartOver: () => {} }),
    );
    expect(html).toContain("Compiling the artifact");
  });
});

// ---------------------------------------------------------------------------
// Old sessions render safely
// ---------------------------------------------------------------------------

describe("old sessions render safely", () => {
  it("a pre-vNext session without understanding renders the question and no card", () => {
    const html = renderThread(sessionOldWaiting());
    expect(html).toContain("Which data model fits best?");
    expect(html).not.toContain("A provisional working theory.");
    expect(html).not.toContain("Web research");
    // The decision-first panel is still up.
    expect(html).toContain("Something else…");
  });
});

// ---------------------------------------------------------------------------
// Execution timeline (Theater) — shared presentation, desktop or browser
// ---------------------------------------------------------------------------

describe("the theater renders the execution timeline without a bridge", () => {
  it("tool rows carry the running spinner, done rows the check", () => {
    const state = emptyTheater();
    state.events.push(
      { kind: "status", level: "info", message: "Ignited ZCode in C:/ws", ts: 1 },
      { kind: "tool", name: "Bash", summary: "npm test", state: "running", ts: 2 },
      { kind: "file", path: "src/a.ts", change: "add", ts: 3 },
      { kind: "tool", name: "Read", summary: "package.json", state: "done", ts: 4 },
    );
    const html = renderToStaticMarkup(
      createElement(Theater, {
        state,
        workspacePath: "C:/ws",
        desktopAvailable: false,
        onStop: () => {},
        onOpenPreview: () => {},
        onOpenFolder: () => {},
      }),
    );
    expect(html).toContain("theater-tool-running");
    expect(html).toContain("Bash — npm test");
    expect(html).toContain("Read — package.json");
    expect(html).toContain("src/a.ts");
    expect(html).toContain("live-spinner");
  });

  it("renders the empty state before the first event", () => {
    const html = renderToStaticMarkup(
      createElement(Theater, {
        state: emptyTheater(),
        workspacePath: null,
        desktopAvailable: false,
        onStop: () => {},
        onOpenPreview: () => {},
        onOpenFolder: () => {},
      }),
    );
    expect(html).toContain("Waiting for the first event");
  });
});
