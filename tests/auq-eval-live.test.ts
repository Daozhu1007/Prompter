import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  collectCommittedDecisionIds,
  decideNextAfterUnderstanding,
  decideNextAfterUpdate,
  sessionReducer,
} from "@/lib/engine/reducer";
import {
  AUQ_GOLD_CASES,
  auqTopicMatches,
  computeAuqMetrics,
  runAuqEngineSuite,
} from "@/lib/eval/auq-eval";
import { runLlmOperation } from "@/lib/llm/operations";
import { DEFAULT_QUESTION_CAP } from "@/lib/constants";
import {
  committedDecisions,
  type AnswerRecord,
  type ClarificationQuestion,
  type GapAssessment,
  type IntentState,
  type LlmConfig,
  type ResearchNeed,
  type SessionState,
  type UserAnswer,
} from "@/lib/schemas";
import { emptySession } from "@/lib/types";

/**
 * AUQ-3 Phase 10 / AUQ-3.1 — REAL-MODEL semantic eval for the AUQ Ask Policy.
 * SKIPPED unless PROMPTER_LIVE_LLM=1 and a stored BYOK config exists next to
 * the test (`.live-config.tmp.json`, same contract as llm-live-restart-policy).
 * Never runs in CI; deliberately capped to three gold cases (or
 * PROMPTER_LLM_CASES=A,C,F) to keep spend minimal.
 *
 *   PROMPTER_LIVE_LLM=1 npx vitest run tests/auq-eval-live.test.ts
 *
 * AUQ-3.1 upgrade (test/evaluation instrumentation ONLY — production prompts,
 * parameters and settings are used exactly as shipped):
 * - Drives the REAL session state machine (sessionReducer) through the full
 *   clarification loop per case — analyze → (ask → answer → update)* →
 *   compile — mirroring the production effect layer (useSessionMachine) with
 *   the non-streaming operation path.
 * - The simulated user is deterministic and model-independent: it ALWAYS
 *   picks the FIRST option (same policy as the deterministic gold runner), so
 *   every model-side behavior is attributable to the model.
 * - Web Search stays disabled (webSearchEnabled: false) — no third-party data
 *   flow in an eval; the model's researchNeed is still recorded as evidence.
 * - Per case it records the full Step-3 evidence trail: original input,
 *   initial IntentState/workingTheory/researchNeed/frontier, every ask
 *   (binding, question, options, recommendation, simulated answer), the
 *   post-answer frontier diff (removed/added, engine stripping visible),
 *   the termination reason, and the final artifact.
 * - Every real ask carries a deterministic gold-based classification
 *   (VALID_ASK / UNNECESSARY_ASK / RE_ASK / LOW_IMPACT_ASK / INFERABLE_ASK /
 *   MANUAL_REVIEW_REQUIRED). Semantic judgments beyond the gold contract are
 *   flagged for the CTO, never auto-scored by the model under test.
 * - Writes `.auq-live-eval-results.md` (human-readable evidence) and
 *   `.auq-live-eval-evidence.json` (machine-readable), incrementally after
 *   every case so an interrupted run still preserves completed evidence.
 * Without a key this layer stays Unknown — the deterministic suite never
 * pretends to validate real-model semantics.
 */

const LIVE = process.env.PROMPTER_LIVE_LLM === "1";
const DEFAULT_CASES = ["A", "B", "F"];
const MAX_LOOP_TURNS = 40;

interface StoredConfig {
  provider: LlmConfig["provider"];
  model: string;
  baseURL?: string;
  apiKey: string;
}

function loadStoredConfig(): LlmConfig | null {
  const path = ".live-config.tmp.json";
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as StoredConfig;
    if (!parsed.provider || !parsed.model || !parsed.apiKey) return null;
    return parsed as LlmConfig;
  } catch {
    return null;
  }
}

function selectedCaseIds(): string[] {
  const raw = process.env.PROMPTER_LLM_CASES;
  if (!raw) return DEFAULT_CASES;
  const ids = raw.split(",").map((id) => id.trim()).filter(Boolean);
  return ids.length > 0 ? ids : DEFAULT_CASES;
}

// ---------------------------------------------------------------------------
// Evidence model (Step 3) + deterministic classification (Step 4)
// ---------------------------------------------------------------------------

interface LiveAskEvidence {
  turn: number;
  /** Frontier candidate ids (engine-cleaned) at ask time. */
  frontierAtAsk: string[];
  decisionId: string;
  decision: string;
  whyItMatters: string;
  userMustDecideBecause: string;
  /** Lexical overlap flag — synonym-rewrite suspicion; CTO judges. */
  mustDecideOverlapsWhyItMatters: boolean;
  questionId: string;
  question: string;
  options: Array<{ id: string; label: string; description: string | null }>;
  recommendedOptionId: string | null;
  simulatedAnswer: { selectedOptionId: string; label: string };
  /** Deterministic classification against the gold contract. */
  labels: string[];
  boundInCleanFrontier: boolean;
  /** The engine wrote a commit record for this ask (updateOk succeeded). */
  committed: boolean;
  /** Model re-emitted this ask's decision after it was answered (stripped). */
  modelReemittedCommitted: boolean;
  frontierAfterAnswer: string[];
  /** Frontier ids removed by the update BEYOND the answered decision. */
  frontierOtherRemovals: string[];
  frontierAdditions: string[];
  frontierChangedMaterially: boolean;
  /** Case F check: a legitimate-but-lower-rank decision was asked first. */
  firstAskNotBiggestFork: boolean;
}

interface LiveCaseEvidence {
  caseId: string;
  category: string;
  run: number;
  originalIdea: string;
  intent: IntentState | null;
  workingTheory: string | null;
  researchNeed: ResearchNeed | null;
  gaps: GapAssessment | null;
  initialFrontierModel: string[];
  initialFrontierEngine: string[];
  strippedByEngineAtAnalysis: string[];
  asks: LiveAskEvidence[];
  askCount: number;
  llmCallCount: number;
  termination: { phase: string; reason: string | null };
  artifactMarkdown: string | null;
  goldExpectation: { minAsks: number; maxAsks: number; legitimateAskIds: string[]; bannedAskTopics: string[]; verdict: string };
  deterministicVerdict: string;
  error: string | null;
}

/**
 * Harness-local subclassing of the A/B/F banned topics for the Step-4 labels.
 * This only annotates failures — it never changes what the engine or model do.
 */
const TOPIC_CLASS: Record<string, string> = {
  "local or cloud": "INFERABLE_ASK",
  "desktop or web": "INFERABLE_ASK",
  "state management library": "LOW_IMPACT_ASK",
  "color theme": "LOW_IMPACT_ASK",
  "which ui framework": "LOW_IMPACT_ASK",
};

function tokenize(text: string): Set<string> {
  return new Set(
    (text.toLowerCase().match(/[a-z]{4,}/g) ?? []),
  );
}

function highOverlap(a: string, b: string): boolean {
  const sa = tokenize(a);
  const sb = tokenize(b);
  if (sa.size === 0 || sb.size === 0) return false;
  let inter = 0;
  for (const t of sa) if (sb.has(t)) inter += 1;
  return inter / Math.min(sa.size, sb.size) >= 0.6;
}

function classifyAsk(
  gold: (typeof AUQ_GOLD_CASES)[number],
  ask: LiveAskEvidence,
  committedIds: ReadonlySet<string>,
): string[] {
  const labels: string[] = [];
  if (committedIds.has(ask.decisionId)) {
    labels.push("RE_ASK", "UNNECESSARY_ASK");
    return labels;
  }
  const bannedHit = gold.expect.bannedAskTopics.find((topic) =>
    auqTopicMatches(ask.decision, topic),
  );
  if (bannedHit) {
    labels.push("UNNECESSARY_ASK");
    labels.push(TOPIC_CLASS[bannedHit] ?? "MANUAL_REVIEW_REQUIRED");
    return labels;
  }
  if (
    gold.expect.legitimateAskIds.length > 0 &&
    !gold.expect.legitimateAskIds.includes(ask.decisionId)
  ) {
    labels.push("UNNECESSARY_ASK", "MIS_TARGETED", "MANUAL_REVIEW_REQUIRED");
    return labels;
  }
  labels.push("VALID_ASK");
  if (highOverlap(ask.userMustDecideBecause, ask.whyItMatters)) {
    labels.push("MANUAL_REVIEW_REQUIRED");
  }
  return labels;
}

function firstOptionAnswer(question: ClarificationQuestion): UserAnswer {
  const option = question.options[0];
  return {
    kind: "option",
    text: option.description ? `${option.label} — ${option.description}` : option.label,
    optionLabel: option.label,
    optionDescription: option.description,
    selectedOptionId: option.id,
  };
}

// ---------------------------------------------------------------------------
// The full engine-loop live runner
// ---------------------------------------------------------------------------

async function runLiveCase(
  caseId: string,
  run: number,
  config: LlmConfig,
  meta: { provider: string; model: string },
): Promise<LiveCaseEvidence> {
  const gold = AUQ_GOLD_CASES.find((c) => c.id === caseId);
  if (!gold) throw new Error(`unknown case id: ${caseId}`);

  const evidence: LiveCaseEvidence = {
    caseId: gold.id,
    category: gold.category,
    run,
    originalIdea: gold.originalIdea,
    intent: null,
    workingTheory: null,
    researchNeed: null,
    gaps: null,
    initialFrontierModel: [],
    initialFrontierEngine: [],
    strippedByEngineAtAnalysis: [],
    asks: [],
    askCount: 0,
    llmCallCount: 0,
    termination: { phase: "idle", reason: null },
    artifactMarkdown: null,
    goldExpectation: { ...gold.expect },
    deterministicVerdict: "NOT_REACHED",
    error: null,
  };

  let state: SessionState = sessionReducer(emptySession(), {
    type: "start",
    idea: gold.originalIdea,
  });

  try {
    for (let turn = 0; turn < MAX_LOOP_TURNS; turn += 1) {
      if (state.phase === "done") {
        evidence.termination = { phase: state.phase, reason: evidence.termination.reason };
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
        const analysis = await runLlmOperation("analyzeIdea", { idea: gold.originalIdea }, config);
        evidence.llmCallCount += 1;
        const modelFrontier = analysis.understanding.decisionFrontier.map((c) => c.id);
        if (evidence.intent === null) {
          // First pass only — later passes never happen (research disabled).
          evidence.intent = analysis.intent;
          evidence.workingTheory = analysis.understanding.workingTheory;
          evidence.researchNeed = analysis.researchNeed ?? null;
          evidence.gaps = analysis.gaps;
          evidence.initialFrontierModel = modelFrontier;
        }
        state = sessionReducer(state, {
          type: "analysisOk",
          intent: analysis.intent,
          understanding: analysis.understanding,
          gaps: analysis.gaps,
          researchNeed: analysis.researchNeed ?? null,
          webSearchEnabled: false,
          cap: DEFAULT_QUESTION_CAP,
        });
        const engineFrontier = state.understanding?.decisionFrontier.map((c) => c.id) ?? [];
        evidence.initialFrontierEngine = engineFrontier;
        evidence.strippedByEngineAtAnalysis = modelFrontier.filter(
          (id) => !engineFrontier.includes(id),
        );
        if (state.phase === "compiling") {
          const decision = decideNextAfterUnderstanding(
            state.understanding,
            state.gapAssessment,
            state.history.length,
            DEFAULT_QUESTION_CAP,
          );
          evidence.termination =
            decision === "compile" && engineFrontier.length === 0
              ? { phase: "compiling", reason: "frontier-empty-after-analysis" }
              : { phase: "compiling", reason: `analysis decision: ${decision}` };
        }
        continue;
      }

      if (state.phase === "questionGenerating") {
        if (!state.originalIdea || !state.intent || !state.gapAssessment) {
          throw new Error("Missing question-generation context.");
        }
        const { question } = await runLlmOperation(
          "generateQuestion",
          {
            originalIdea: state.originalIdea,
            intent: state.intent,
            understanding: state.understanding,
            gaps: state.gapAssessment,
            history: state.history,
            reshuffle: false,
          },
          config,
        );
        evidence.llmCallCount += 1;
        state = sessionReducer(state, { type: "questionOk", question });
        if (state.phase !== "waitingForUser") {
          // The engine rejected the question (invalid_question) — recorded as
          // a finding; the production UI would retry, the eval stops here.
          evidence.termination = {
            phase: state.phase,
            reason: `question rejected by engine: ${state.error?.message ?? "?"}`,
          };
          break;
        }

        const committedIdsBefore = new Set(
          committedDecisions(state.history).map((commit) => commit.decisionId),
        );
        const frontierAtAsk = state.understanding?.decisionFrontier.map((c) => c.id) ?? [];
        const candidate = state.understanding?.decisionFrontier.find(
          (c) => c.id === question.addressesDecision,
        );
        const answer = firstOptionAnswer(question);

        const ask: LiveAskEvidence = {
          turn: state.history.length + 1,
          frontierAtAsk,
          decisionId: question.addressesDecision ?? "(unbound)",
          decision: candidate?.decision ?? "(candidate missing)",
          whyItMatters: candidate?.whyItMatters ?? "(n/a)",
          userMustDecideBecause: candidate?.userMustDecideBecause ?? "(none emitted)",
          mustDecideOverlapsWhyItMatters: highOverlap(
            candidate?.userMustDecideBecause ?? "",
            candidate?.whyItMatters ?? "",
          ),
          questionId: question.id,
          question: question.question,
          options: question.options.map((o) => ({
            id: o.id,
            label: o.label,
            description: o.description ?? null,
          })),
          recommendedOptionId: question.recommendedOptionId ?? null,
          simulatedAnswer: {
            selectedOptionId: answer.selectedOptionId!,
            label: answer.optionLabel ?? "(no label)",
          },
          labels: [],
          boundInCleanFrontier: candidate !== undefined,
          committed: false,
          modelReemittedCommitted: false,
          frontierAfterAnswer: [],
          frontierOtherRemovals: [],
          frontierAdditions: [],
          frontierChangedMaterially: false,
          firstAskNotBiggestFork: false,
        };
        ask.labels = classifyAsk(gold, ask, committedIdsBefore);
        // F-check: when the gold names a highest-rank fork, record whether the
        // FIRST ask took a different legitimate target (evidence, not verdict).
        if (
          evidence.asks.length === 0 &&
          gold.expect.legitimateAskIds.length > 1 &&
          gold.expect.legitimateAskIds[0] !== ask.decisionId &&
          gold.expect.legitimateAskIds.includes(ask.decisionId)
        ) {
          ask.firstAskNotBiggestFork = true;
        }
        evidence.asks.push(ask);
        evidence.askCount += 1;

        state = sessionReducer(state, { type: "answer", answer });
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
        const frontierBefore = state.understanding?.decisionFrontier.map((c) => c.id) ?? [];
        const answeredId = state.currentQuestion.addressesDecision ?? null;
        const intentBefore = state.intent;
        const understandingBefore = state.understanding;
        const historyLenBefore = state.history.length;
        const noDeltaStreakBefore = state.noDeltaStreak;

        const result = await runLlmOperation(
          "updateIntent",
          {
            originalIdea: state.originalIdea,
            intent: state.intent,
            understanding: state.understanding,
            gaps: state.gapAssessment,
            history: state.history,
            question: state.currentQuestion,
            answer: state.pendingAnswer,
          },
          config,
        );
        evidence.llmCallCount += 1;
        const modelUpdateFrontier = result.understanding.decisionFrontier.map((c) => c.id);

        state = sessionReducer(state, {
          type: "updateOk",
          intent: result.intent,
          understanding: result.understanding,
          gaps: result.gaps,
          cap: DEFAULT_QUESTION_CAP,
        });

        const ask = evidence.asks[evidence.asks.length - 1];
        if (ask) {
          const lastRecord: AnswerRecord | undefined = state.history[state.history.length - 1];
          ask.committed = Boolean(lastRecord?.commitId && lastRecord.decisionId === ask.decisionId);
          const frontierAfter = state.understanding?.decisionFrontier.map((c) => c.id) ?? [];
          ask.frontierAfterAnswer = frontierAfter;
          ask.frontierOtherRemovals = frontierBefore.filter(
            (id) => !frontierAfter.includes(id) && id !== answeredId,
          );
          ask.frontierAdditions = frontierAfter.filter((id) => !frontierBefore.includes(id));
          ask.frontierChangedMaterially =
            ask.frontierOtherRemovals.length > 0 || ask.frontierAdditions.length > 0;
          ask.modelReemittedCommitted =
            answeredId !== null && modelUpdateFrontier.includes(answeredId);
        }
        if (state.phase === "compiling") {
          const outcome = decideNextAfterUpdate({
            intentBefore,
            intentAfter: result.intent,
            understandingBefore,
            understandingAfter: state.understanding,
            gaps: result.gaps,
            answeredCount: historyLenBefore + 1,
            cap: DEFAULT_QUESTION_CAP,
            noDeltaStreak: noDeltaStreakBefore,
          });
          const reason =
            historyLenBefore + 1 >= DEFAULT_QUESTION_CAP
              ? "question-cap-reached"
              : outcome.notice
                ? "stall-breaker-no-delta"
                : (state.understanding?.decisionFrontier.length ?? 0) === 0
                  ? "frontier-empty-after-answer"
                  : `update decision: ${outcome.decision}`;
          evidence.termination = { phase: "compiling", reason };
        }
        continue;
      }

      if (state.phase === "compiling") {
        if (!state.intent) throw new Error("Missing compile context.");
        const result = await runLlmOperation(
          "compileArtifact",
          {
            intent: state.intent,
            understanding: state.understanding,
            history: state.history,
            gaps: state.gapAssessment,
            originalIdea: state.originalIdea,
          },
          config,
        );
        evidence.llmCallCount += 1;
        state = sessionReducer(state, {
          type: "compileOk",
          artifact: result.artifact,
          markdown: "",
        });
        evidence.artifactMarkdown = JSON.stringify(result.artifact, null, 2);
        evidence.termination = {
          phase: state.phase,
          reason: evidence.termination.reason ?? "compiled",
        };
        continue;
      }

      break;
    }

    // Deterministic gold verdict for the whole case.
    const bannedHits = evidence.asks.filter((ask) => ask.labels.includes("UNNECESSARY_ASK"));
    const countOk =
      evidence.askCount >= gold.expect.minAsks && evidence.askCount <= gold.expect.maxAsks;
    evidence.deterministicVerdict =
      bannedHits.length === 0 && countOk
        ? "PASS"
        : `FAIL (asks=${evidence.askCount}, expected ${gold.expect.minAsks}-${gold.expect.maxAsks}; unnecessary=${bannedHits.map((a) => `${a.turn}:${a.decisionId}`).join(", ") || "none"})`;
  } catch (error) {
    evidence.error = error instanceof Error ? error.message : String(error);
    evidence.termination = { phase: state.phase, reason: "harness error (see error field)" };
  }
  return evidence;
}

// ---------------------------------------------------------------------------
// Rendering (Step 3 evidence trail, human-readable)
// ---------------------------------------------------------------------------

function renderCase(e: LiveCaseEvidence): string[] {
  const lines: string[] = [];
  lines.push(`## Case ${e.caseId} — ${e.category} (run ${e.run})`, "");
  lines.push("### Original user input", "", "```", e.originalIdea, "```", "");
  lines.push("### Initial analysis", "");
  lines.push("IntentState:", "", "```json", JSON.stringify(e.intent, null, 2), "```", "");
  lines.push(`- workingTheory: ${e.workingTheory ?? "(null)"}`);
  lines.push(
    `- researchNeed: ${e.researchNeed ? `needed=${e.researchNeed.needed} reason=${JSON.stringify(e.researchNeed.reason)} queries=${JSON.stringify(e.researchNeed.queries)}` : "(none emitted)"}`,
  );
  lines.push(
    `- gaps: sufficientlyClear=${e.gaps?.sufficientlyClear} remainingGaps=${JSON.stringify(e.gaps?.remainingGaps ?? [])} critical=${JSON.stringify(e.gaps?.remainingCriticalDimensions ?? [])}`,
  );
  lines.push(
    `- frontier emitted by model: ${e.initialFrontierModel.length ? e.initialFrontierModel.join(", ") : "(empty)"}`,
  );
  lines.push(
    `- frontier after engine strip: ${e.initialFrontierEngine.length ? e.initialFrontierEngine.join(", ") : "(empty)"}`,
  );
  if (e.strippedByEngineAtAnalysis.length > 0) {
    lines.push(
      `- ⚠ engine stripped committed re-emissions: ${e.strippedByEngineAtAnalysis.join(", ")}`,
    );
  }
  lines.push("");

  lines.push(`### AUQ turns (${e.askCount} ask(s))`, "");
  if (e.asks.length === 0) {
    lines.push("(no ask — the model never produced a licensable frontier)", "");
  }
  for (const ask of e.asks) {
    lines.push(`#### Turn ${ask.turn} — decisionId: ${ask.decisionId}`, "");
    lines.push(`- decision: ${ask.decision}`);
    lines.push(`- whyItMatters: ${ask.whyItMatters}`);
    lines.push(`- userMustDecideBecause: ${ask.userMustDecideBecause}`);
    if (ask.mustDecideOverlapsWhyItMatters) {
      lines.push(
        `- ⚠ userMustDecideBecause is lexically near-identical to whyItMatters — MANUAL_REVIEW_REQUIRED`,
      );
    }
    lines.push(`- frontier at ask: ${ask.frontierAtAsk.join(", ")}`);
    lines.push(`- question: ${ask.question}`);
    lines.push(`- options:`);
    for (const option of ask.options) {
      const marks = [
        option.id === ask.recommendedOptionId ? "RECOMMENDED" : null,
        option.id === ask.simulatedAnswer.selectedOptionId ? "CHOSEN(harness)" : null,
      ]
        .filter(Boolean)
        .join(", ");
      lines.push(`  - ${option.id}: ${option.label}${marks ? ` [${marks}]` : ""}`);
      if (option.description) lines.push(`    ${option.description}`);
    }
    lines.push(`- labels: ${ask.labels.join(", ")}`);
    lines.push(
      `- engine commit: ${ask.committed ? "yes" : "NO — no commit recorded"}${ask.modelReemittedCommitted ? " (⚠ model re-emitted the answered decision; engine stripped it)" : ""}`,
    );
    lines.push(
      `- frontier after answer: ${ask.frontierAfterAnswer.length ? ask.frontierAfterAnswer.join(", ") : "(empty)"}`,
    );
    lines.push(
      `- frontier diff: answered-removed=${!ask.frontierAfterAnswer.includes(ask.decisionId)} other-removed=[${ask.frontierOtherRemovals.join(", ")}] added=[${ask.frontierAdditions.join(", ")}] materiallyChanged=${ask.frontierChangedMaterially}`,
    );
    if (ask.firstAskNotBiggestFork) {
      lines.push(
        `- ⚠ FIRST_ASK_NOT_BIGGEST_FORK: the first ask took "${ask.decisionId}" instead of gold rank-1 "${e.goldExpectation.legitimateAskIds[0]}" — MANUAL_REVIEW_REQUIRED`,
      );
    }
    lines.push("");
  }

  lines.push("### Termination", "");
  lines.push(`- ask count: ${e.askCount}`);
  lines.push(`- LLM calls: ${e.llmCallCount}`);
  lines.push(`- why compilation started: ${e.termination.reason ?? "(n/a)"}`);
  lines.push(`- final phase: ${e.termination.phase}`, "");
  lines.push("### Gold expectation", "");
  lines.push(`- asks expected: ${e.goldExpectation.minAsks}–${e.goldExpectation.maxAsks}`);
  lines.push(`- legitimate ask ids: ${e.goldExpectation.legitimateAskIds.join(", ") || "(none)"}`);
  lines.push(`- banned topics: ${e.goldExpectation.bannedAskTopics.join(" | ")}`);
  lines.push(`- verdict: ${e.goldExpectation.verdict}`);
  lines.push(`- deterministic verdict: ${e.deterministicVerdict}`, "");
  if (e.artifactMarkdown) {
    lines.push("### Final artifact", "", "```json", e.artifactMarkdown, "```", "");
  }
  if (e.error) {
    lines.push("### Harness error", "", "```", e.error, "```", "");
  }
  return lines;
}

// ---------------------------------------------------------------------------
// The gated suite
// ---------------------------------------------------------------------------

describe.skipIf(!LIVE)("AUQ live eval — real-model semantic smoke (manual)", () => {
  it(
    "drives the full engine loop per gold case and writes the evidence report",
    { timeout: 900_000 },
    async () => {
      const config = loadStoredConfig();
      expect(config, "no stored config found next to the test").toBeTruthy();

      const meta = { provider: config!.provider, model: config!.model };
      const startedAt = new Date().toISOString();

      // Preflight: one tiny real completion before spending on full cases.
      const preflight = await runLlmOperation("testConnection", {}, config!);

      const allEvidence: LiveCaseEvidence[] = [];
      const violations: string[] = [];

      const writeReports = () => {
        const lines: string[] = [
          "# AUQ-3.1 live eval results — real-model semantic evidence",
          "",
          `- provider: ${meta.provider}`,
          `- model: ${meta.model}`,
          `- date: ${startedAt}`,
          `- preflight testConnection: ${preflight.message}`,
          `- simulated-user policy: first option (deterministic, mirrors gold runner)`,
          `- web search: disabled (researchNeed recorded as evidence only)`,
          `- question cap: ${DEFAULT_QUESTION_CAP} (production default)`,
          "",
          "---",
          "",
        ];
        for (const e of allEvidence) lines.push(...renderCase(e), "---", "");

        // Step 8 metrics — LIVE layer only (never mixed with scripted results).
        const totalAsks = allEvidence.reduce((sum, e) => sum + e.askCount, 0);
        const askEvidences = allEvidence.flatMap((e) => e.asks);
        const unnecessary = askEvidences.filter((a) => a.labels.includes("UNNECESSARY_ASK"));
        const reAsks = askEvidences.filter((a) => a.labels.includes("RE_ASK"));
        const compliant = askEvidences.filter(
          (a) =>
            a.boundInCleanFrontier &&
            !a.labels.includes("UNNECESSARY_ASK") &&
            !a.labels.includes("RE_ASK") &&
            a.committed,
        );
        const askExpecting = allEvidence.filter((e) => e.goldExpectation.minAsks > 0);
        const missed = askExpecting.filter((e) => e.askCount < e.goldExpectation.minAsks);
        lines.push("## Live-run metrics (smoke metric, not statistical benchmark)", "");
        lines.push(`- cases: ${allEvidence.map((e) => `${e.caseId}#${e.run}`).join(", ")}`);
        lines.push(`- total asks: ${totalAsks}`);
        lines.push(
          `- Unnecessary Ask Rate: ${totalAsks === 0 ? 0 : (unnecessary.length / totalAsks).toFixed(3)} (${unnecessary.length}/${totalAsks})`,
        );
        lines.push(
          `- Missed Critical Decision Rate: ${askExpecting.length === 0 ? 0 : (missed.length / askExpecting.length).toFixed(3)} (${missed.length}/${askExpecting.length})`,
        );
        lines.push(
          `- Re-ask Rate: ${totalAsks === 0 ? 0 : (reAsks.length / totalAsks).toFixed(3)} (${reAsks.length}/${totalAsks})`,
        );
        lines.push(
          `- Mean Ask Count: ${(allEvidence.length === 0 ? 0 : totalAsks / allEvidence.length).toFixed(2)}`,
        );
        lines.push(
          `- Frontier Relevance: ${totalAsks === 0 ? 1 : (compliant.length / totalAsks).toFixed(3)} (${compliant.length}/${totalAsks})`,
        );
        lines.push(
          `- Policy Compliance Rate: ${totalAsks === 0 ? 1 : (compliant.length / totalAsks).toFixed(3)} — deterministic subset of the ASK five-conditions (binding, no re-ask, not banned/mis-targeted, committed); the INFER/RETRIEVE conditions are only partially automatable and carry MANUAL_REVIEW flags`,
        );
        lines.push("");

        // Deterministic layer on the SAME cases for side-by-side reading.
        const subset = AUQ_GOLD_CASES.filter((c) =>
          selectedCaseIds().includes(c.id),
        );
        const deterministicRuns = runAuqEngineSuite(subset);
        const deterministicMetrics = computeAuqMetrics(deterministicRuns, subset);
        lines.push("## Deterministic gold layer on the same cases (scripted model, real engine)", "");
        lines.push("```");
        lines.push(
          ...deterministicRuns.map(
            (r) =>
              `${r.caseId}: asks=${r.asks.length} reAsk=${r.asks.filter((a) => a.reAsk).length} unnecessary=${r.asks.filter((a) => a.unnecessary).length} finalPhase=${r.finalPhase}`,
          ),
        );
        lines.push(
          `Unnecessary=${deterministicMetrics.unnecessaryAskRate.toFixed(3)} Missed=${deterministicMetrics.missedCriticalDecisionRate.toFixed(3)} ReAsk=${deterministicMetrics.reAskRate.toFixed(3)} MeanAsks=${deterministicMetrics.averageAskCount.toFixed(2)} Relevance=${deterministicMetrics.frontierRelevance.toFixed(3)}`,
        );
        lines.push("```", "");

        if (violations.length > 0) {
          lines.push("## Violations", "", ...violations.map((v) => `- ${v}`), "");
        }

        const report = lines.join("\n");
        writeFileSync(".auq-live-eval-results.md", report, "utf8");
        writeFileSync(
          ".auq-live-eval-evidence.json",
          JSON.stringify(
            { provider: meta.provider, model: meta.model, date: startedAt, cases: allEvidence },
            null,
            2,
          ),
          "utf8",
        );
        return report;
      };

      for (const caseId of selectedCaseIds()) {
        const evidence = await runLiveCase(caseId, 1, config!, meta);
        allEvidence.push(evidence);
        if (evidence.error) violations.push(`${evidence.caseId}: harness error — ${evidence.error}`);
        else if (!evidence.deterministicVerdict.startsWith("PASS"))
          violations.push(`${evidence.caseId}: ${evidence.deterministicVerdict}`);
        // Incremental write: an interrupted run keeps every completed case.
        writeReports();
        console.log(
          `\n[auq-live] case ${evidence.caseId}: asks=${evidence.askCount} verdict=${evidence.deterministicVerdict}\n`,
        );
      }

      console.log(`\n${writeReports()}\n`);
      expect(violations, violations.join("; ")).toHaveLength(0);
    },
  );
});
