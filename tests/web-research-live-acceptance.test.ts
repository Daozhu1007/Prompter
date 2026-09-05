import { describe, expect, it } from "vitest";
import { resolveWebSearch } from "@/lib/config";
import { sessionReducer, type SessionAction } from "@/lib/engine/reducer";
import { runWebSearch } from "@/lib/search";
import {
  normalizeAnalysisResult,
  normalizeQuestionResult,
} from "@/lib/schemas";
import { llmConfigSchema, type ResearchNeed, type SearchEvidence } from "@/lib/schemas";
import { emptySession } from "@/lib/types";
import type { LlmConfig, SessionState } from "@/lib/types";
import { runLlmOperationStream } from "@/lib/llm/streaming";

/**
 * §14 product acceptance walkthroughs — SKIPPED unless LIVE_ACCEPTANCE=1.
 * Never runs in CI. Requires a real BYOK provider via env:
 *
 *   LIVE_ACCEPTANCE=1 \
 *   PROMPTER_LLM_PROVIDER=openai-compatible \
 *   PROMPTER_LLM_MODEL=deepseek-chat \
 *   PROMPTER_LLM_BASE_URL=https://api.deepseek.com/v1 \
 *   PROMPTER_LLM_API_KEY=... \
 *   npx vitest run tests/web-research-live-acceptance.test.ts
 *
 * Drives the REAL reducer + REAL LLM operations + REAL Prompter search layer
 * (direct client → anonymous hosted MCP, exactly like useSessionMachine) and
 * prints, per case: Original Idea → first Working Understanding → ResearchNeed
 * decision → queries → normalized evidence → revised Working Understanding →
 * first clarification question. Acceptance question: did the search materially
 * improve the understanding or the next question?
 */

const LIVE = process.env.LIVE_ACCEPTANCE === "1";

function liveConfig(): LlmConfig {
  return llmConfigSchema.parse({
    provider: process.env.PROMPTER_LLM_PROVIDER ?? "openai-compatible",
    model: process.env.PROMPTER_LLM_MODEL ?? "deepseek-chat",
    apiKey: process.env.PROMPTER_LLM_API_KEY ?? "",
    baseURL: process.env.PROMPTER_LLM_BASE_URL ?? "https://api.deepseek.com/v1",
    maxQuestions: 12,
    webSearch: { enabled: true, provider: "auto" },
  }) as LlmConfig;
}

/**
 * expectResearch: "required" — a genuinely current/unknowable topic where the
 * LLM's research decision must come out needed=true (spec example). "optional"
 * — borderline current-software topic: the semantic call belongs to the model,
 * so the test records whichever decision it makes and verifies the MECHANISM
 * stayed consistent. "never" — stable supplied-material task that must not
 * trigger any search request.
 */
const CASES: ReadonlyArray<{
  name: string;
  idea: string;
  expectResearch: "required" | "optional" | "never";
}> = [
  {
    name: "1. Current AI-model request",
    idea: "I want to know the details of GPT-6 Astra and create an AI capability ranking.",
    expectResearch: "required",
  },
  {
    name: "2. Current software/API request",
    idea: "Build me a small integration that pulls my team's assigned tasks from Linear every morning and posts a standup summary into a Slack channel, with links back to each task.",
    expectResearch: "optional",
  },
  {
    name: "3. Stable non-search task",
    idea: "Rewrite my product landing page copy to be shorter and more benefit-focused. Here is the current copy: \"Our platform leverages a proprietary multi-tenant architecture to deliver synergistic workflow optimizations across the full stack of your organization's operational surface.\" Keep the meaning, make it human.",
    expectResearch: "never",
  },
];

function printUnderstanding(label: string, state: SessionState): void {
  const understanding = state.understanding;
  console.log(`\n=== ${label} ===`);
  console.log(`Working theory: ${understanding?.workingTheory ?? "(none)"}`);
  if (understanding && understanding.decisionFrontier.length > 0) {
    for (const candidate of understanding.decisionFrontier) {
      console.log(`  frontier: ${candidate.decision}`);
      for (const direction of candidate.competingDirections) {
        console.log(`    - ${direction}`);
      }
    }
  }
}

function printEvidence(evidence: readonly SearchEvidence[]): void {
  for (const [index, item] of evidence.entries()) {
    console.log(
      `  [E${index + 1}] ${item.title ?? "(untitled)"} | ${item.url} | via ${item.provider} "${item.query}"`,
    );
    console.log(`      ${item.snippet.slice(0, 160)}…`);
  }
}

async function realAnalyze(state: SessionState, config: LlmConfig): Promise<SessionAction> {
  const webEvidence = state.researchStatus === "ok" ? state.researchEvidence : [];
  const result = await runLlmOperationStream(
    "analyzeIdea",
    {
      idea: state.originalIdea!,
      ...(webEvidence.length > 0 ? { webEvidence } : {}),
    },
    config,
    undefined,
    {
      onStatus: (message) => console.log(`  [status] ${message}`),
    },
  );
  const normalized = normalizeAnalysisResult(result);
  return {
    type: "analysisOk",
    intent: normalized.intent,
    understanding: normalized.understanding,
    gaps: normalized.gaps,
    researchNeed: normalized.researchNeed,
    webSearchEnabled: resolveWebSearch(config).enabled,
  };
}

describe.skipIf(!LIVE)("product acceptance walkthroughs (manual, §14)", () => {
  it(
    "runs the three idea cases through research-augmented clarification",
    { timeout: 900_000 },
    async () => {
      const config = liveConfig();
      expect(config.apiKey.length).toBeGreaterThan(0);
      const only = process.env.PROMPTER_LLM_CASES;
      for (const testCase of only ? CASES.filter((c) => c.name.startsWith(only)) : CASES) {
        console.log(`\n########## ${testCase.name} ##########`);
        console.log(`Original idea: ${testCase.idea}`);

        let state = sessionReducer(emptySession(), { type: "start", idea: testCase.idea });
        let researchNeed: ResearchNeed | null = null;
        let queriesSeen: string[] = [];
        let evidenceSeen: SearchEvidence[] = [];
        let sawResearchPhase = false;

        let rounds = 0;
        while (state.phase !== "waitingForUser" && state.phase !== "done" && state.phase !== "error") {
          rounds += 1;
          expect(rounds).toBeLessThan(12);
          if (state.phase === "analyzing") {
            const isFirstPass = state.researchStatus !== "ok";
            const action = await realAnalyze(state, config);
            state = sessionReducer(state, action);
            researchNeed = state.researchNeed;
            if (isFirstPass) {
              printUnderstanding("FIRST working understanding", state);
              console.log(
                `ResearchNeed: needed=${researchNeed?.needed ?? false} freshness=${researchNeed?.freshness ?? "-"} reason=${researchNeed?.reason ?? "-"}`,
              );
              queriesSeen = researchNeed?.queries ?? [];
              console.log(`Queries: ${JSON.stringify(queriesSeen)}`);
            } else {
              printUnderstanding("REVISED (authoritative) working understanding", state);
            }
          } else if (state.phase === "researching") {
            sawResearchPhase = true;
            const started = Date.now();
            const outcome = await runWebSearch({
              queries: state.researchNeed?.queries ?? [],
              provider: resolveWebSearch(config).provider,
              sessionId: "prompter-live-acceptance",
            });
            console.log(
              `Search: ${outcome.status} in ${Date.now() - started}ms via ${outcome.status === "ok" ? outcome.provider : "n/a"}`,
            );
            if (outcome.status === "ok") {
              evidenceSeen = outcome.evidence;
              printEvidence(outcome.evidence);
            } else {
              console.log(`  reason: ${outcome.reason}`);
            }
            state = sessionReducer(state, {
              type: "researchOk",
              status: outcome.status,
              evidence: outcome.status === "ok" ? outcome.evidence : [],
            });
          } else if (state.phase === "compiling") {
            // An execution-ready input compiles straight away (empty frontier
            // — v0.7 semantics): run the real compile to reach done.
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
            const { normalizeArtifactResult } = await import("@/lib/schemas");
            const { renderArtifact } = await import("@/lib/compiler/render");
            const artifact = normalizeArtifactResult(result);
            state = sessionReducer(state, {
              type: "compileOk",
              artifact,
              markdown: renderArtifact(artifact, state.sources),
            });
            console.log(
              `Compiled straight away — objective: ${artifact.objective.slice(0, 160)}`,
            );
            break;
          } else if (state.phase === "questionGenerating") {
            const result = await runLlmOperationStream(
              "generateQuestion",
              {
                originalIdea: state.originalIdea!,
                intent: state.intent!,
                understanding: state.understanding,
                gaps: state.gapAssessment!,
                history: state.history,
                reshuffle: false,
              },
              config,
            );
            const question = normalizeQuestionResult(result);
            state = sessionReducer(state, { type: "questionOk", question });
          } else {
            throw new Error(`Unexpected phase ${state.phase}`);
          }
        }

        console.log(`\nFirst clarification question (${state.currentQuestion ? "asked" : "none — compiled straight away"}):`);
        if (state.currentQuestion) {
          console.log(`  ${state.currentQuestion.question}`);
          for (const option of state.currentQuestion.options) {
            console.log(`   - ${option.label}${option.description ? ` — ${option.description}` : ""}`);
          }
          console.log(`  recommended: ${state.currentQuestion.recommendedOptionId ?? "-"}`);
        }
        console.log(
          `\nSummary: researchPhase=${sawResearchPhase} status=${state.researchStatus} evidence=${evidenceSeen.length} queries=${queriesSeen.length}`,
        );
        if (testCase.expectResearch === "required") {
          expect(state.researchStatus).toBe("ok");
          expect(evidenceSeen.length).toBeGreaterThan(0);
        } else if (testCase.expectResearch === "never") {
          expect(state.researchStatus).toBe("none");
          expect(queriesSeen).toHaveLength(0);
        } else if (state.researchStatus === "ok") {
          // Mechanism consistency when the model did ask: evidence actually
          // entered the authoritative second analysis.
          expect(evidenceSeen.length).toBeGreaterThan(0);
        }
      }
    },
  );
});
