/**
 * PV-0A product-value scan — Prompter condition driver (frozen v0.17.0).
 *
 * Drives the REAL shipped engine headlessly (runLlmOperation + sessionReducer)
 * over the three preregistered real-workflow cases in
 * docs/pv0/PV-0A-PROTOCOL.md, answering AUQ questions with the preregistered
 * proxy-user policy (real-history-derived rules; unmatched → "unsure" fallback).
 * Evidence (timings, asks, artifact markdown) is written OUTSIDE the repo to
 * D:/Code/PV0A/runs/prompter/<caseId>/. Raw material sandboxes live in
 * D:/Code/PV0A/sandboxes/<caseId> (never committed; Case F holds private
 * factory ledgers).
 *
 * SKIPPED unless PROMPTER_PV0A_LIVE=1 and the stored BYOK config exists at
 * `.live-config.tmp.json` (repo root). Never runs in CI. No production file is
 * modified. Run from repo root:
 *
 *   PROMPTER_PV0A_LIVE=1 npx vitest run tests/pv0a-live.test.ts -t "case F"
 *
 * The offline `mock` test below always runs (no network) and only validates the
 * driver loop itself against the mock provider.
 */
import { describe, expect, it } from "vitest";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { runLlmOperationStream } from "@/lib/llm/streaming";
import { sessionReducer } from "@/lib/engine/reducer";
import { emptySession } from "@/lib/types";
import { DEFAULT_QUESTION_CAP } from "@/lib/constants";
import { renderArtifact } from "@/lib/compiler/render";
import type { ClarificationQuestion, LlmConfig, UserAnswer } from "@/lib/schemas";
import {
  CASE_F,
  CASE_P,
  CASE_R,
  type AnswerRule,
  type Pv0aCase,
} from "./pv0a-live-cases";
import type { analyzeIdeaPayloadSchema } from "@/lib/schemas";
import type { z } from "zod";

type AnalyzePayload = z.infer<typeof analyzeIdeaPayloadSchema>;

type SessionState = ReturnType<typeof emptySession>;
type SessionAction = Parameters<typeof sessionReducer>[1];

const LIVE = process.env.PROMPTER_PV0A_LIVE === "1";
const CONFIG_PATH = path.resolve(__dirname, "..", ".live-config.tmp.json");
const EVIDENCE_ROOT = "D:/Code/PV0A/runs/prompter";
const MAX_LOOP_TURNS = 40;
const UNSURE_TEXT = "我不确定，请给出你的推荐并说明理由。";
// Addendum 4: optional extended operation budget (shipped caller option). When
// PV0A_OP_BUDGET_MS is unset the shipped default ceiling is used (B-default).
const OP_BUDGET_MS = process.env.PV0A_OP_BUDGET_MS
  ? Number(process.env.PV0A_OP_BUDGET_MS)
  : undefined;

function loadConfig(): LlmConfig {
  if (!existsSync(CONFIG_PATH)) throw new Error(`missing ${CONFIG_PATH}`);
  const raw = JSON.parse(readFileSync(CONFIG_PATH, "utf8")) as LlmConfig & {
    apiKey?: string;
  };
  if (!raw.apiKey) throw new Error("config has no apiKey");
  return raw;
}

function scrub(text: string, secret?: string): string {
  if (!secret) return text;
  return text.split(secret).join("[SCRUBBED]");
}

function proxyAnswer(
  question: ClarificationQuestion,
  state: SessionState,
  rules: AnswerRule[],
): { answer: UserAnswer; matchedRule: number | null; noRealAnswer: boolean } {
  const candidate = state.understanding?.decisionFrontier.find(
    (c) => c.id === question.addressesDecision,
  );
  const hay = [
    question.question,
    candidate?.decision ?? "",
    candidate?.whyItMatters ?? "",
    ...question.options.map((o) => `${o.label} ${o.description ?? ""}`),
  ]
    .join(" \n ")
    .toLowerCase();

  for (let i = 0; i < rules.length; i += 1) {
    const rule = rules[i];
    if (!rule.keywords.some((k) => hay.includes(k.toLowerCase()))) continue;
    if (rule.optionIncludes) {
      const option = question.options.find((o) =>
        rule.optionIncludes!.some((inc) =>
          `${o.label} ${o.description ?? ""}`.toLowerCase().includes(inc.toLowerCase()),
        ),
      );
      if (option) {
        return {
          answer: {
            kind: "option",
            text: option.description
              ? `${option.label} — ${option.description}`
              : option.label,
            optionLabel: option.label,
            optionDescription: option.description,
            selectedOptionId: option.id,
          },
          matchedRule: i,
          noRealAnswer: false,
        };
      }
    }
    return {
      answer: { kind: "custom", text: rule.custom ?? UNSURE_TEXT },
      matchedRule: i,
      noRealAnswer: false,
    };
  }
  return { answer: { kind: "custom", text: UNSURE_TEXT }, matchedRule: null, noRealAnswer: true };
}

async function runPv0aPrompterCase(pvCase: Pv0aCase, config: LlmConfig, meta: {
  provider: string;
  model: string;
}): Promise<void> {
  const outDir = path.join(EVIDENCE_ROOT, pvCase.caseId);
  mkdirSync(outDir, { recursive: true });

  const evidence: Record<string, unknown> = {
    caseId: pvCase.caseId,
    startedAt: new Date().toISOString(),
    provider: meta.provider,
    model: meta.model,
    condition: OP_BUDGET_MS ? "B-extended-budget" : "B-default-budget",
    opBudgetMs: OP_BUDGET_MS ?? null,
    ops: [] as Array<Record<string, unknown>>,
    asks: [] as Array<Record<string, unknown>>,
    llmCallCount: 0,
    termination: { phase: "idle", reason: null },
    artifact: null,
    artifactMarkdown: null,
    error: null,
  };
  const timedOp = async (
    op: string,
    fn: () => Promise<unknown>,
  ): Promise<unknown> => {
    // Addendum 2 retry policy: the shipped UI exposes Retry after a failed op;
    // a minimally persistent user retries. Max 3 attempts per op, all recorded.
    const MAX_ATTEMPTS = 3;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const t0 = Date.now();
      try {
        const result = await fn();
        (evidence.ops as Array<Record<string, unknown>>).push({
          op,
          attempt,
          ms: Date.now() - t0,
          ok: true,
        });
        evidence.llmCallCount = (evidence.llmCallCount as number) + 1;
        return result;
      } catch (error) {
        (evidence.ops as Array<Record<string, unknown>>).push({
          op,
          attempt,
          ms: Date.now() - t0,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        });
        if (attempt < MAX_ATTEMPTS) {
          await new Promise((resolve) => setTimeout(resolve, 5_000));
        } else {
          throw error;
        }
      }
    }
    throw new Error("unreachable");
  };

  const manifestNote =
    "\n\n[工作目录中已有的材料（执行 agent 可直接读取；这是材料说明，不是额外需求）]\n" +
    pvCase.sources.map((src) => `- ${src.label}：${src.note}`).join("\n");
  const effectiveIdea = pvCase.idea + manifestNote;

  let state: SessionState = sessionReducer(emptySession(), {
    type: "start",
    idea: effectiveIdea,
  } as SessionAction);

  try {
    for (let turn = 0; turn < MAX_LOOP_TURNS; turn += 1) {
      if (state.phase === "done") {
        evidence.termination = { phase: state.phase, reason: "done" };
        break;
      }
      if (state.phase === "error") {
        evidence.termination = {
          phase: state.phase,
          reason: `engine error: ${state.error?.code ?? "?"} — ${state.error?.message ?? "?"}`,
        };
        break;
      }

      if (state.phase === "analyzing") {
        const analyzePayload: AnalyzePayload = { idea: effectiveIdea };
        const analysis = (await timedOp("analyzeIdea", () =>
          runLlmOperationStream("analyzeIdea", analyzePayload, config, undefined, { upstreamTimeoutMs: OP_BUDGET_MS }),
        )) as { intent: Parameters<typeof sessionReducer>[0]["intent"]; understanding: Parameters<typeof sessionReducer>[0]["understanding"]; gaps: Parameters<typeof sessionReducer>[0]["gapAssessment"]; researchNeed?: unknown };
        state = sessionReducer(state, {
          type: "analysisOk",
          intent: analysis.intent,
          understanding: analysis.understanding,
          gaps: analysis.gaps,
          researchNeed: analysis.researchNeed ?? null,
          webSearchEnabled: false,
          cap: DEFAULT_QUESTION_CAP,
        } as SessionAction);
        continue;
      }

      if (state.phase === "questionGenerating") {
        if (!state.originalIdea || !state.intent || !state.gapAssessment) {
          throw new Error("Missing question-generation context.");
        }
        const { question } = (await timedOp("generateQuestion", () =>
          runLlmOperationStream(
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
            undefined,
            { upstreamTimeoutMs: OP_BUDGET_MS },
          ),
        )) as { question: ClarificationQuestion };
        state = sessionReducer(state, { type: "questionOk", question } as SessionAction);
        if (state.phase !== "waitingForUser") {
          evidence.termination = {
            phase: state.phase,
            reason: `question rejected by engine: ${state.error?.message ?? "?"}`,
          };
          break;
        }
        const { answer, matchedRule, noRealAnswer } = proxyAnswer(question, state, pvCase.rules);
        (evidence.asks as Array<Record<string, unknown>>).push({
          turn: state.history.length + 1,
          decisionId: question.addressesDecision ?? "(unbound)",
          question: question.question,
          options: question.options.map((o) => ({ id: o.id, label: o.label })),
          recommendedOptionId: question.recommendedOptionId ?? null,
          answerGiven: answer.text,
          answerKind: answer.kind,
          selectedOptionId: answer.selectedOptionId ?? null,
          matchedRule,
          noRealAnswer,
        });
        state = sessionReducer(state, { type: "answer", answer } as SessionAction);
        continue;
      }

      if (state.phase === "updatingIntent") {
        if (
          !state.originalIdea ||
          !state.intent ||
          !state.gapAssessment ||
          !state.currentQuestion ||
          !state.pendingAnswer
        ) {
          throw new Error("Missing answer context.");
        }
        const result = (await timedOp("updateIntent", () =>
          runLlmOperationStream(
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
            undefined,
            { upstreamTimeoutMs: OP_BUDGET_MS },
          ),
        )) as { intent: Parameters<typeof sessionReducer>[0]["intent"]; understanding: Parameters<typeof sessionReducer>[0]["understanding"]; gaps: Parameters<typeof sessionReducer>[0]["gapAssessment"] };
        state = sessionReducer(state, {
          type: "updateOk",
          intent: result.intent,
          understanding: result.understanding,
          gaps: result.gaps,
          cap: DEFAULT_QUESTION_CAP,
        } as SessionAction);
        continue;
      }

      if (state.phase === "compiling") {
        if (!state.intent) throw new Error("Missing compile context.");
        const result = (await timedOp("compileArtifact", () =>
          runLlmOperationStream(
            "compileArtifact",
            {
              intent: state.intent!,
              understanding: state.understanding,
              history: state.history,
              gaps: state.gapAssessment,
              originalIdea: state.originalIdea!,
            },
            config,
            undefined,
            { upstreamTimeoutMs: OP_BUDGET_MS },
          ),
        )) as { artifact: Parameters<typeof renderArtifact>[0] };
        state = sessionReducer(state, {
          type: "compileOk",
          artifact: result.artifact,
          markdown: "",
        } as SessionAction);
        const markdown = renderArtifact(result.artifact);
        evidence.artifact = result.artifact;
        evidence.artifactMarkdown = markdown;
        writeFileSync(path.join(outDir, "artifact.md"), scrub(markdown, config.apiKey), "utf8");
        continue;
      }

      evidence.termination = {
        phase: state.phase,
        reason: "loop fell through unexpected phase",
      };
      break;
    }
  } catch (error) {
    evidence.error = error instanceof Error ? error.message : String(error);
    evidence.termination = {
      phase: state.phase,
      reason: "harness/provider error (see error field)",
    };
  }

  evidence.finishedAt = new Date().toISOString();
  evidence.history = state.history;
  evidence.finalPhase = state.phase;
  evidence.finalIntent = state.intent;
  evidence.finalUnderstanding = state.understanding;

  const json = scrub(JSON.stringify(evidence, null, 2), config.apiKey);
  writeFileSync(path.join(outDir, "evidence.json"), json, "utf8");

  if (state.phase !== "done" || !evidence.artifactMarkdown) {
    throw new Error(
      `case ${pvCase.caseId} did not reach done: ${JSON.stringify(evidence.termination)} / error=${evidence.error}`,
    );
  }
}

describe("PV-0A Prompter condition (frozen v0.17.0)", () => {
  it("mock dry-run validates the driver loop end-to-end", { timeout: 120_000 }, async () => {
    const mockConfig: LlmConfig = { provider: "mock", model: "mock", apiKey: "" };
    const offlineCase: Pv0aCase = { ...CASE_F, caseId: "mock-dryrun" };
    await runPv0aPrompterCase(offlineCase, mockConfig, { provider: "mock", model: "mock" });
  });

  it("live case F — factory pricing backtest", { timeout: 3_600_000 }, async () => {
    if (!LIVE) return expect(LIVE).toBe(false);
    const config = loadConfig();
    await runPv0aPrompterCase(CASE_F, config, {
      provider: String(config.provider),
      model: String(config.model),
    });
  });

  it("live case R — S1W next-step decision support", { timeout: 3_600_000 }, async () => {
    if (!LIVE) return expect(LIVE).toBe(false);
    const config = loadConfig();
    await runPv0aPrompterCase(CASE_R, config, {
      provider: String(config.provider),
      model: String(config.model),
    });
  });

  it("live case P — Thesis-A literature recheck", { timeout: 3_600_000 }, async () => {
    if (!LIVE) return expect(LIVE).toBe(false);
    const config = loadConfig();
    await runPv0aPrompterCase(CASE_P, config, {
      provider: String(config.provider),
      model: String(config.model),
    });
  });
});
