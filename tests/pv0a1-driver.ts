/**
 * PV-0A.1 shared driver loop (eval-only, non-production).
 *
 * Adapted from the proven PV-0A condition-B driver (tests/pv0a-live.test.ts)
 * with exactly two policy changes preregistered in docs/pv0/PV-0A1-PROTOCOL.md:
 *   1. ONE logical operation per case at the driver level — no driver retry
 *      ladder (PV-0A.1 brief §3). The shipped internal structured ladder inside
 *      each logical operation runs as shipped.
 *   2. Per-op instrumentation: captured reasoning chars (shipped onReasoning
 *      hook), final text length, and the shipped physical-request stamp on
 *      errors (PV-0A.1 brief §5).
 *
 * Case definitions (wants, source manifests, proxy rules) are imported
 * byte-identically from tests/pv0a-live-cases.ts. Evidence is written outside
 * the repo to D:/Code/PV0A/runs/a1/<caseId>-<condition>/.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { runLlmOperationStream } from "@/lib/llm/streaming";
import { sessionReducer } from "@/lib/engine/reducer";
import { emptySession } from "@/lib/types";
import { DEFAULT_QUESTION_CAP } from "@/lib/constants";
import { renderArtifact } from "@/lib/compiler/render";
import { readPhysicalRequests } from "@/lib/llm/trace";
import type { ClarificationQuestion, LlmConfig, UserAnswer } from "@/lib/schemas";
import type { AnswerRule, Pv0aCase } from "./pv0a-live-cases";
import type { analyzeIdeaPayloadSchema } from "@/lib/schemas";
import type { z } from "zod";

type AnalyzePayload = z.infer<typeof analyzeIdeaPayloadSchema>;
type SessionState = ReturnType<typeof emptySession>;
type SessionAction = Parameters<typeof sessionReducer>[1];

export const UNSURE_TEXT = "我不确定，请给出你的推荐并说明理由。";
const MAX_LOOP_TURNS = 40;

export interface Pv0a1RunOptions {
  condition: string;
  outputDir: string;
  /** Shipped caller option; undefined for B0 (= shipped 300 s ceiling). */
  upstreamTimeoutMs?: number;
}

export interface Pv0a1RunSummary {
  finalPhase: string;
  terminationReason: string | null;
  artifactMarkdown: string | null;
  askCount: number;
  okOps: number;
  failedOps: number;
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
            text: option.description ? `${option.label} — ${option.description}` : option.label,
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

export async function runPv0a1Case(
  pvCase: Pv0aCase,
  config: LlmConfig,
  opts: Pv0a1RunOptions,
): Promise<Pv0a1RunSummary> {
  const outDir = opts.outputDir;
  mkdirSync(outDir, { recursive: true });

  const evidence: Record<string, unknown> = {
    protocol: "PV-0A.1",
    caseId: pvCase.caseId,
    condition: opts.condition,
    startedAt: new Date().toISOString(),
    provider: config.provider,
    model: config.model,
    upstreamTimeoutMs: opts.upstreamTimeoutMs ?? null,
    ops: [] as Array<Record<string, unknown>>,
    asks: [] as Array<Record<string, unknown>>,
    termination: { phase: "idle", reason: null },
    artifact: null,
    artifactMarkdown: null,
    error: null,
  };

  const summary: Pv0a1RunSummary = {
    finalPhase: "idle",
    terminationReason: null,
    artifactMarkdown: null,
    askCount: 0,
    okOps: 0,
    failedOps: 0,
  };

  // ONE logical attempt per operation (preregistered; no driver retry ladder).
  // `reasoningRef` accumulates shipped onReasoning deltas for both outcomes.
  const runOpOnce = async (
    op: string,
    reasoningRef: { chars: number },
    fn: () => Promise<unknown>,
  ): Promise<unknown | null> => {
    const t0 = Date.now();
    try {
      const result = await fn();
      (evidence.ops as Array<Record<string, unknown>>).push({
        op,
        ms: Date.now() - t0,
        ok: true,
        reasoningChars: reasoningRef.chars,
      });
      summary.okOps += 1;
      return result;
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      const physical = readPhysicalRequests(err);
      (evidence.ops as Array<Record<string, unknown>>).push({
        op,
        ms: Date.now() - t0,
        ok: false,
        reasoningChars: reasoningRef.chars,
        physicalRequests: physical ?? null,
        error: err.message,
      });
      summary.failedOps += 1;
      evidence.error = `${op}: ${err.message}`;
      evidence.termination = {
        phase: (evidence.termination as { phase: string }).phase,
        reason: `operation ${op} failed (one bounded attempt; PV-0A.1 policy)`,
      };
      return null;
    }
  };

  // Wrapper injecting the shipped onReasoning hook so reasoning volume is
  // captured without changing any engine behavior.
  const call = (
    op: Parameters<typeof runLlmOperationStream>[0],
    payload: Parameters<typeof runLlmOperationStream>[1],
    reasoningRef: { chars: number },
  ) =>
    runLlmOperationStream(op, payload, config, undefined, {
      upstreamTimeoutMs: opts.upstreamTimeoutMs,
      onReasoning: (delta) => {
        reasoningRef.chars += delta.length;
      },
    });

  const manifestNote =
    "\n\n[工作目录中已有的材料（执行 agent 可直接读取；这是材料说明，不是额外需求）]\n" +
    pvCase.sources.map((src) => `- ${src.label}：${src.note}`).join("\n");
  const effectiveIdea = pvCase.idea + manifestNote;

  let state: SessionState = sessionReducer(emptySession(), {
    type: "start",
    idea: effectiveIdea,
  } as SessionAction);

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
      const ref = { chars: 0 };
      const analysis = (await runOpOnce("analyzeIdea", ref, () =>
        call("analyzeIdea", analyzePayload, ref),
      )) as
        | {
            intent: Parameters<typeof sessionReducer>[0]["intent"];
            understanding: Parameters<typeof sessionReducer>[0]["understanding"];
            gaps: Parameters<typeof sessionReducer>[0]["gapAssessment"];
            researchNeed?: unknown;
          }
        | null;
      if (!analysis) break;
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
      const ref = { chars: 0 };
      const result = (await runOpOnce("generateQuestion", ref, () =>
        call(
          "generateQuestion",
          {
            originalIdea: state.originalIdea!,
            intent: state.intent!,
            understanding: state.understanding,
            gaps: state.gapAssessment!,
            history: state.history,
            reshuffle: false,
          },
          ref,
        ),
      )) as { question: ClarificationQuestion } | null;
      if (!result) break;
      state = sessionReducer(state, { type: "questionOk", question: result.question } as SessionAction);
      if (state.phase !== "waitingForUser") {
        evidence.termination = {
          phase: state.phase,
          reason: `question rejected by engine: ${state.error?.message ?? "?"}`,
        };
        break;
      }
      const q = result.question;
      const candidate = state.understanding?.decisionFrontier.find(
        (c) => c.id === q.addressesDecision,
      );
      const { answer, matchedRule, noRealAnswer } = proxyAnswer(q, state, pvCase.rules);
      (evidence.asks as Array<Record<string, unknown>>).push({
        turn: state.history.length + 1,
        decisionId: q.addressesDecision ?? "(unbound)",
        decisionText: candidate?.decision ?? null,
        question: q.question,
        options: q.options.map((o) => ({
          id: o.id,
          label: o.label,
          description: o.description ?? null,
        })),
        recommendedOptionId: q.recommendedOptionId ?? null,
        answerGiven: answer.text,
        answerKind: answer.kind,
        selectedOptionId: answer.selectedOptionId ?? null,
        matchedRule,
        noRealAnswer,
      });
      summary.askCount += 1;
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
      const ref = { chars: 0 };
      const result = (await runOpOnce("updateIntent", ref, () =>
        call(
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
          ref,
        ),
      )) as
        | {
            intent: Parameters<typeof sessionReducer>[0]["intent"];
            understanding: Parameters<typeof sessionReducer>[0]["understanding"];
            gaps: Parameters<typeof sessionReducer>[0]["gapAssessment"];
          }
        | null;
      if (!result) break;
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
      const ref = { chars: 0 };
      const result = (await runOpOnce("compileArtifact", ref, () =>
        call(
          "compileArtifact",
          {
            intent: state.intent!,
            understanding: state.understanding,
            history: state.history,
            gaps: state.gapAssessment,
            originalIdea: state.originalIdea!,
          },
          ref,
        ),
      )) as { artifact: Parameters<typeof renderArtifact>[0] } | null;
      if (!result) break;
      state = sessionReducer(state, {
        type: "compileOk",
        artifact: result.artifact,
        markdown: "",
      } as SessionAction);
      const markdown = renderArtifact(result.artifact);
      evidence.artifact = result.artifact;
      evidence.artifactMarkdown = markdown;
      summary.artifactMarkdown = markdown;
      writeFileSync(path.join(outDir, "artifact.md"), markdown, "utf8");
      continue;
    }

    evidence.termination = {
      phase: state.phase,
      reason: "loop fell through unexpected phase",
    };
    break;
  }

  evidence.finishedAt = new Date().toISOString();
  evidence.history = state.history;
  evidence.finalPhase = state.phase;
  evidence.finalIntent = state.intent;
  evidence.finalUnderstanding = state.understanding;
  summary.finalPhase = state.phase;
  summary.terminationReason =
    (evidence.termination as { reason: string | null }).reason ?? null;

  writeFileSync(
    path.join(outDir, "evidence.json"),
    JSON.stringify(evidence, null, 2),
    "utf8",
  );
  return summary;
}
