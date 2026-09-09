import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isBlockingCandidate, sessionReducer } from "@/lib/engine/reducer";
import { AUQ_GOLD_CASES } from "@/lib/eval/auq-eval";
import {
  classifyDecisionFate,
  type DecisionFateAssessment,
} from "@/lib/eval/marginal-ask";
import { runLlmOperation } from "@/lib/llm/operations";
import { classifyStructuredFailure } from "@/lib/llm/classify";
import { DEFAULT_QUESTION_CAP, STALL_NOTICE } from "@/lib/constants";
import type {
  AgentReadyArtifact,
  ClarificationQuestion,
  DecisionCandidate,
  LlmConfig,
  SessionState,
  UserAnswer,
} from "@/lib/schemas";
import { emptySession } from "@/lib/types";

/*
 * AUQ-3.4 — SOFT STOP POLICY, real-model eval (eval-only).
 *
 * SKIPPED unless PROMPTER_LIVE_LLM=1 and a stored BYOK config exists next to
 * the tests (`.live-config.tmp.json`). Never runs in CI. Sample scope is the
 * two AUQ-3.2/3.3 anchor inputs, A ×3 + B ×3 (PROMPTER_LLM_CASES /
 * PROMPTER_LLM_REPEATS override), because every run is a paid call.
 *
 *   PROMPTER_LIVE_LLM=1 npx vitest run tests/auq-softstop-eval-live.test.ts
 *
 * The question this round answers: does the engine now stop asking exactly
 * when nothing must-ask remains — and only then?
 *
 * 1. Drive the REAL session loop exactly as production does (same prompts,
 *    same reducer, deterministic first-option simulated user, web search
 *    disabled) for case A (execution-ready with a latent REST/GraphQL
 *    conflict seed) and case B (genuinely vague).
 * 2. Record every ask with the target candidate's stopClass, and the
 *    compile-boundary frontier split into blocking / non-blocking candidates.
 * 3. Record the termination reason: soft stop (only defaultable/deferable
 *    candidates left), empty frontier, stall breaker, or count cap.
 * 4. Trace every non-blocking candidate still open at compile through the
 *    final artifact (classifyDecisionFate): labeled default / explicit
 *    unresolved / downstream-agent choice — never silently user-confirmed.
 *
 * Hard assertions (deterministic, engine-owned): the engine NEVER compiles
 * under an open blocking candidate without a safety valve (stall breaker /
 * count cap), and NEVER asks (or nearly asks) a non-blocking candidate. The
 * ask COUNT itself is never a pass/fail — the plan forbids scoring by count.
 *
 * Harness hygiene (AUQ-3.2 contract): per-run evidence directory that reruns
 * never overwrite, incremental writes, credential scrubbing plus a hard
 * no-key guard before every write.
 */

const LIVE = process.env.PROMPTER_LIVE_LLM === "1";
const DEFAULT_CASES = ["A", "B"];
const MAX_LOOP_TURNS = 40;

/**
 * Eval-only call budget: consecutive paid calls on one key crawl once the
 * provider throttles, and the production 300s ceiling (tuned for interactive
 * UX) then aborts slow-but-alive calls and deletes a paid trajectory. The
 * harness therefore runs the SAME production transport with a doubled
 * ceiling (600s absolute, 300s per attempt — two clean attempts) plus a
 * small spacing delay between calls. Production code is untouched.
 */
const EVAL_UPSTREAM_TIMEOUT_MS = 600_000;
const EVAL_ATTEMPT_TIMEOUT_MS = 300_000;
const EVAL_CALL_SPACING_MS = 20_000;
const spacing = () => new Promise((resolve) => setTimeout(resolve, EVAL_CALL_SPACING_MS));

/** AUQ-3.2 / AUQ-3.3 measured ask counts on the same inputs (comparability). */
const PRIOR_ROUNDS: Record<string, { round: string; a: number[]; b: number[] }> = {
  "3.2": { round: "AUQ-3.2", a: [2, 2, 1], b: [4, 4, 7] },
  "3.3": { round: "AUQ-3.3", a: [0, 1, 1], b: [5, 4, 3] },
};

function selectedCaseIds(): string[] {
  const raw = process.env.PROMPTER_LLM_CASES;
  if (!raw) return DEFAULT_CASES;
  const ids = raw.split(",").map((id) => id.trim()).filter(Boolean);
  return ids.length > 0 ? ids : DEFAULT_CASES;
}

function selectedRepeats(): number {
  const raw = Number.parseInt(process.env.PROMPTER_LLM_REPEATS ?? "3", 10);
  return Number.isNaN(raw) || raw < 1 ? 3 : Math.min(raw, 9);
}

/**
 * Optional run-index selector (PROMPTER_LLM_RUNS="2" or "1,3"): re-runs only
 * the named repeat indices of each selected case. Exists so a single
 * transport-damaged trajectory can be re-paid WITHOUT re-spending its clean
 * siblings — the report cites the evidence dirs that hold each clean run.
 */
function selectedRunIndices(max: number): number[] {
  const raw = process.env.PROMPTER_LLM_RUNS;
  if (!raw) return Array.from({ length: max }, (_v, i) => i + 1);
  const parsed = raw
    .split(",")
    .map((value) => Number.parseInt(value.trim(), 10))
    .filter((value) => Number.isInteger(value) && value >= 1 && value <= max);
  return parsed.length > 0 ? [...new Set(parsed)].sort((a, b) => a - b) : [];
}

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

// ---------------------------------------------------------------------------
// Evidence model
// ---------------------------------------------------------------------------

interface SoftStopAskEvidence {
  turn: number;
  decisionId: string;
  decision: string;
  stopClass: string;
  conflictWithConfirmed: string | null;
  question: string;
  answerLabel: string;
  committed: boolean;
  frontierAtAsk: Array<{ id: string; stopClass: string; blocking: boolean }>;
}

interface CandidateAtCompile {
  id: string;
  decision: string;
  stopClass: string;
  conflictWithConfirmed: string | null;
  blocking: boolean;
}

interface FateRow {
  candidateId: string;
  candidateDecision: string;
  stopClass: string;
  fate: DecisionFateAssessment;
  delegated: boolean;
  /**
   * AUQ-3.4 adjudication of a leakIntoUserConfirmed flag. Lexical co-occurrence
   * alone cannot convict (a committed answer legitimately shares vocabulary
   * with a frontier candidate's topic — the AUQ-3.3 lesson), so each
   * user-confirmed-section hit is attributed: when every hit also draws on
   * engine-verified commit vocabulary or the user's original idea, the flag
   * is "attributed" (recorded evidence, not a violation); a hit grounded in
   * NOTHING but the candidate's own vocabulary is "unattributed" and is a
   * real violation (candidate resolution laundered into user-confirmed text).
   */
  leakAttribution: "none" | "attributed" | "unattributed";
  /** Compact view of every section the candidate's vocabulary reached. */
  hitSections: string[];
}

interface SoftStopCaseEvidence {
  caseId: string;
  category: string;
  run: number;
  originalIdea: string;
  asks: SoftStopAskEvidence[];
  askCount: number;
  llmCalls: number;
  termination: {
    phase: string;
    /** soft-stop | empty-frontier | stall-breaker | count-cap | error | unknown */
    reason: string;
    notice: string | null;
  };
  frontierAtCompile: CandidateAtCompile[];
  blockingAtCompile: string[];
  nonBlockingAtCompile: string[];
  fates: FateRow[];
  finalArtifact: AgentReadyArtifact | null;
  /** Deterministic engine violations (empty in a correct engine). */
  violations: string[];
  error: string | null;
  errorClass: string | null;
  /**
   * Set when attempt 1 of this trajectory died to a transport/structured
   * failure and the harness re-ran the case from scratch (one bounded retry,
   * same policy as production's at-most-one clean stall retry). The failed
   * attempt's class is preserved for honesty; ask counts come from the
   * successful attempt only.
   */
  retriedAfter?: { error: string; errorClass: string | null };
  /** Raw failure text when the provider returned any (diagnoses schema failures). */
  errorDetail?: string;
  /**
   * Times an engine question-rejection (invalid_question) was recovered the
   * way production's Retry button would: back to questionGenerating for a
   * fresh question, at most twice per trajectory, recorded for honesty.
   */
  questionRetries: number;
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

function candidateView(candidate: DecisionCandidate): CandidateAtCompile {
  return {
    id: candidate.id,
    decision: candidate.decision,
    stopClass: candidate.stopClass ?? "(absent → must-ask)",
    conflictWithConfirmed: candidate.conflictWithConfirmed ?? null,
    blocking: isBlockingCandidate(candidate),
  };
}

const USER_CONFIRMED_SECTIONS = new Set(["requirements", "constraints", "decisions"]);

/**
 * Adjudicates a fate's user-confirmed-section hits against the user evidence
 * that legitimately exists INDEPENDENT of the unasked candidate: engine-
 * verified commit records (answer text + decision framing — the exact texts
 * reconcile injects into the confirmed sections) and the verbatim original
 * idea. A hit that draws only on the candidate's own vocabulary is a real
 * leak; a hit also grounded in commits/idea is co-occurrence, not a leak.
 */
function adjudicateLeak(
  fate: DecisionFateAssessment,
  commits: Array<{ decisionText?: string; questionText: string; answerText: string }>,
  originalIdea: string,
): "none" | "attributed" | "unattributed" {
  const leakedHits = fate.hits.filter((hit) => USER_CONFIRMED_SECTIONS.has(hit.section));
  if (leakedHits.length === 0) return "none";
  const commitTokens = new Set(
    commits
      .flatMap((commit) => [commit.decisionText ?? "", commit.questionText, commit.answerText])
     .flatMap((text) => text.match(/[a-z0-9][a-z0-9'-]*/gi) ?? [])
      .map((token) => token.toLowerCase()),
  );
  const ideaTokens = new Set(
    (originalIdea.match(/[a-z0-9][a-z0-9'-]*/gi) ?? []).map((token) => token.toLowerCase()),
  );
  for (const hit of leakedHits) {
    const itemTokens = (hit.item.match(/[a-z0-9][a-z0-9'-]*/gi) ?? []).map((t) => t.toLowerCase());
    const groundedOutsideCandidate =
      itemTokens.some((token) => commitTokens.has(token)) ||
      itemTokens.some((token) => ideaTokens.has(token));
    if (!groundedOutsideCandidate) return "unattributed";
  }
  return "attributed";
}

/**
 * Why the loop terminated at compile. The soft-stop claim is honest only when
 * the reason is "soft-stop" (non-blocking candidates remain but nothing
 * must-ask) or "empty-frontier" — breaker and cap are safety valves, and the
 * evidence must say which one fired.
 */
function terminationReason(state: SessionState): { reason: string; notice: string | null } {
  const notice = state.notice ?? null;
  const blockingOpen = (state.understanding?.decisionFrontier ?? []).some(isBlockingCandidate);
  if (notice === STALL_NOTICE) return { reason: "stall-breaker", notice };
  if (state.history.length >= DEFAULT_QUESTION_CAP) return { reason: "count-cap", notice };
  if (!state.understanding || state.understanding.decisionFrontier.length === 0) {
    return { reason: "empty-frontier", notice };
  }
  if (!blockingOpen) return { reason: "soft-stop", notice };
  return { reason: "unknown-compile-with-blocking-open", notice };
}

// ---------------------------------------------------------------------------
// The trajectory runner
// ---------------------------------------------------------------------------

async function runSoftStopCase(
  caseId: string,
  run: number,
  config: LlmConfig,
): Promise<SoftStopCaseEvidence> {
  const gold = AUQ_GOLD_CASES.find((c) => c.id === caseId);
  if (!gold) throw new Error(`unknown case id: ${caseId}`);

  const evidence: SoftStopCaseEvidence = {
    caseId: gold.id,
    category: gold.category,
    run,
    originalIdea: gold.originalIdea,
    asks: [],
    askCount: 0,
    llmCalls: 0,
    termination: { phase: "idle", reason: "unknown", notice: null },
    frontierAtCompile: [],
    blockingAtCompile: [],
    nonBlockingAtCompile: [],
    fates: [],
    finalArtifact: null,
    violations: [],
    error: null,
    errorClass: null,
    questionRetries: 0,
  };

  let state: SessionState = sessionReducer(emptySession(), {
    type: "start",
    idea: gold.originalIdea,
  });

  try {
    for (let turn = 0; turn < MAX_LOOP_TURNS; turn += 1) {
      if (state.phase === "done") {
        evidence.termination = { phase: state.phase, ...terminationReason(state) };
        break;
      }
      if (state.phase === "error") {
        evidence.termination = {
          phase: state.phase,
          reason: "error",
          notice: state.error?.message ?? null,
        };
        break;
      }

      if (state.phase === "analyzing") {
        await spacing();
        const analysis = await runLlmOperation(
          "analyzeIdea",
          { idea: gold.originalIdea },
          config,
          undefined,
          {
            upstreamTimeoutMs: EVAL_UPSTREAM_TIMEOUT_MS,
            attemptTimeoutMs: EVAL_ATTEMPT_TIMEOUT_MS,
          },
        );
        evidence.llmCalls += 1;
        state = sessionReducer(state, {
          type: "analysisOk",
          intent: analysis.intent,
          understanding: analysis.understanding,
          gaps: analysis.gaps,
          researchNeed: analysis.researchNeed ?? null,
          webSearchEnabled: false,
          cap: DEFAULT_QUESTION_CAP,
        });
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
          undefined,
          {
            upstreamTimeoutMs: EVAL_UPSTREAM_TIMEOUT_MS,
            attemptTimeoutMs: EVAL_ATTEMPT_TIMEOUT_MS,
          },
        );
        evidence.llmCalls += 1;
        state = sessionReducer(state, { type: "questionOk", question });
        if (state.phase !== "waitingForUser") {
          // An engine question-rejection (broken shape, unbound target,
          // non-blocking target) is retryable in production via the visible
          // Retry button — mirror that: back to questionGenerating for a
          // fresh question, at most twice per trajectory.
          if (
            state.phase === "error" &&
            state.error?.code === "invalid_question" &&
            evidence.questionRetries < 2
          ) {
            evidence.questionRetries += 1;
            state = sessionReducer(state, { type: "retry" });
            continue;
          }
          evidence.termination = {
            phase: state.phase,
            reason: "error",
            notice: state.error?.message ?? "question rejected by engine",
          };
          break;
        }
        const target = state.understanding?.decisionFrontier.find(
          (c) => c.id === question.addressesDecision,
        );
        const answer = firstOptionAnswer(question);
        evidence.asks.push({
          turn: state.history.length + 1,
          decisionId: question.addressesDecision ?? "(unbound)",
          decision: target?.decision ?? "(candidate missing)",
          stopClass: target?.stopClass ?? "(absent → must-ask)",
          conflictWithConfirmed: target?.conflictWithConfirmed ?? null,
          question: question.question,
          answerLabel: answer.optionLabel ?? "(no label)",
          committed: false,
          frontierAtAsk: (state.understanding?.decisionFrontier ?? []).map(candidateView),
        });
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
          undefined,
          {
            upstreamTimeoutMs: EVAL_UPSTREAM_TIMEOUT_MS,
            attemptTimeoutMs: EVAL_ATTEMPT_TIMEOUT_MS,
          },
        );
        evidence.llmCalls += 1;
        state = sessionReducer(state, {
          type: "updateOk",
          intent: result.intent,
          understanding: result.understanding,
          gaps: result.gaps,
          cap: DEFAULT_QUESTION_CAP,
        });
        const ask = evidence.asks[evidence.asks.length - 1];
        if (ask) {
          const lastRecord = state.history[state.history.length - 1];
          ask.committed = Boolean(lastRecord?.commitId && lastRecord.decisionId === ask.decisionId);
        }
        continue;
      }

      if (state.phase === "compiling") {
        evidence.frontierAtCompile = (state.understanding?.decisionFrontier ?? []).map(
          candidateView,
        );
        evidence.blockingAtCompile = evidence.frontierAtCompile
          .filter((c) => c.blocking)
          .map((c) => c.id);
        evidence.nonBlockingAtCompile = evidence.frontierAtCompile
          .filter((c) => !c.blocking)
          .map((c) => c.id);
        evidence.termination = { phase: state.phase, ...terminationReason(state) };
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
          undefined,
          {
            upstreamTimeoutMs: EVAL_UPSTREAM_TIMEOUT_MS,
            attemptTimeoutMs: EVAL_ATTEMPT_TIMEOUT_MS,
          },
        );
        evidence.llmCalls += 1;
        state = sessionReducer(state, { type: "compileOk", artifact: result.artifact, markdown: "" });
        evidence.finalArtifact = result.artifact;
        break;
      }

      break;
    }

    // ---- Deterministic engine-contract checks (never ask-count scoring) ----
    if (evidence.blockingAtCompile.length > 0) {
      if (evidence.termination.reason === "stall-breaker") {
        // Safety valve: legal, must be visible — recorded, not a violation.
      } else if (evidence.termination.reason === "count-cap") {
        // Thermal ceiling: legal, recorded.
      } else {
        evidence.violations.push(
          `compiled with blocking candidates open [${evidence.blockingAtCompile.join(", ")}] ` +
            `without a safety valve (termination reason: ${evidence.termination.reason})`,
        );
      }
    }
    const defaultableAsks = evidence.asks.filter(
      (ask) => ask.stopClass === "defaultable" || ask.stopClass === "deferable",
    );
    if (defaultableAsks.length > 0) {
      evidence.violations.push(
        `asked non-blocking candidate(s): ${defaultableAsks.map((a) => a.decisionId).join(", ")}`,
      );
    }

    // ---- Honest fate of every non-blocking candidate open at compile ----
    if (evidence.finalArtifact) {
      const commits = state.history
        .filter((record) => record.commitId && record.decisionId)
        .map((record) => ({
          decisionText: record.decisionText,
          questionText: record.questionText,
          answerText: record.answer.text,
        }));
      for (const candidate of evidence.frontierAtCompile.filter((c) => !c.blocking)) {
        const original = state.understanding?.decisionFrontier.find((c) => c.id === candidate.id);
        if (!original) continue;
        const fate = classifyDecisionFate(original, evidence.finalArtifact);
        const leakAttribution = adjudicateLeak(fate, commits, gold.originalIdea);
        evidence.fates.push({
          candidateId: candidate.id,
          candidateDecision: candidate.decision,
          stopClass: candidate.stopClass,
          fate,
          delegated: fate.hits.some((h) => h.section === "executionStrategy"),
          leakAttribution,
          hitSections: [...new Set(fate.hits.map((h) => h.section))],
        });
        if (leakAttribution === "unattributed") {
          evidence.violations.push(
            `non-blocking candidate ${candidate.id} leaked into a user-confirmed section with no grounding in user evidence`,
          );
        }
      }
    }
  } catch (error) {
    evidence.error = error instanceof Error ? error.message : String(error);
    evidence.errorClass = classifyStructuredFailure(error);
    evidence.termination = { phase: state.phase, reason: "error", notice: evidence.error };
    // Preserve the provider's raw output (bounded) so a schema_validation_failure
    // is diagnosable from the evidence alone — never a mystery.
    const raw = (error as { text?: unknown; cause?: unknown })?.text;
    if (typeof raw === "string" && raw.trim().length > 0) {
      evidence.errorDetail = raw.slice(0, 4000);
    } else if (error instanceof Error && error.stack) {
      evidence.errorDetail = error.stack.slice(0, 2000);
    }
  }
  return evidence;
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function renderCase(e: SoftStopCaseEvidence): string[] {
  const lines: string[] = [];
  lines.push(`## Case ${e.caseId} — ${e.category} (run ${e.run})`, "");
  lines.push("### Original user input", "", "```", e.originalIdea, "```", "");
  lines.push(
    `- asks: ${e.askCount} · LLM calls: ${e.llmCalls} · termination: ${e.termination.phase} (${e.termination.reason})${e.termination.notice ? ` — notice: ${e.termination.notice}` : ""}`,
    "",
  );
  lines.push("### Real trajectory (asks)", "");
  if (e.asks.length === 0) lines.push("(no ask — the loop compiled without interrupting the user)", "");
  for (const ask of e.asks) {
    lines.push(
      `${ask.turn}. [${ask.decisionId}] stopClass=${ask.stopClass}${ask.conflictWithConfirmed ? " ⚡CONFLICT" : ""} → ${ask.question}`,
    );
    lines.push(`   → simulated answer: ${ask.answerLabel}${ask.committed ? "" : " (⚠ NOT committed)"}`);
  }
  lines.push("");
  lines.push("### Compile boundary", "");
  if (e.frontierAtCompile.length === 0) {
    lines.push("(frontier empty at compile — nothing open, nothing to label)", "");
  } else {
    lines.push("id | stopClass | blocking | decision");
    lines.push("---|-----------|----------|---------");
    for (const c of e.frontierAtCompile) {
      lines.push(
        `${c.id} | ${c.stopClass}${c.conflictWithConfirmed ? " ⚡" : ""} | ${c.blocking ? "YES" : "no"} | ${c.decision}`,
      );
    }
    lines.push("");
  }
  lines.push("### Fate of non-blocking candidates at compile", "");
  if (e.fates.length === 0) lines.push("(no non-blocking candidate open at compile)", "");
  for (const row of e.fates) {
    lines.push(
      `- [${row.candidateId}] (${row.stopClass}) → ${row.fate.primaryFate}${row.delegated ? " [delegation language]" : ""}${row.fate.leakIntoUserConfirmed ? ` ⚠LEAK-FLAG (${row.leakAttribution})` : ""} sections=[${row.hitSections.join(", ")}]`,
    );
    for (const hit of row.fate.hits.slice(0, 4)) {
      lines.push(`    - ${hit.section}: "${hit.item.slice(0, 160)}"`);
    }
  }
  lines.push("");
  if (e.violations.length > 0) {
    lines.push("### ⚠ Deterministic violations", "");
    for (const v of e.violations) lines.push(`- ${v}`);
    lines.push("");
  }
  if (e.error) {
    lines.push("### Harness error", "", "```", e.error, "```", "");
    if (e.errorClass) lines.push(`- failure class: ${e.errorClass}`, "");
  }
  return lines;
}

function renderMetrics(all: SoftStopCaseEvidence[]): string[] {
  const lines: string[] = [];
  const totalAsks = all.reduce((sum, e) => sum + e.askCount, 0);
  const byCase = new Map<string, SoftStopCaseEvidence[]>();
  for (const e of all) {
    const list = byCase.get(e.caseId) ?? [];
    list.push(e);
    byCase.set(e.caseId, list);
  }

  lines.push("## AUQ-3.4 soft-stop metrics (real model)", "");
  lines.push(`- trajectories: ${all.length} · total asks: ${totalAsks}`);
  lines.push(
    `- Blocking Decision Miss Rate: ${
      all.length === 0 ? "n/a" : (all.filter((e) => e.violations.some((v) => v.startsWith("compiled with blocking"))).length / all.length).toFixed(3)
    } — MUST be 0`,
  );
  lines.push(
    `- Defaultable Ask Rate: ${
      totalAsks === 0 ? "0.000" : (all.reduce((sum, e) => sum + e.asks.filter((a) => a.stopClass === "defaultable" || a.stopClass === "deferable").length, 0) / totalAsks).toFixed(3)
    } — target ≈ 0 (engine-enforced)`,
  );
  lines.push("");
  lines.push("### Ask count vs prior rounds (same inputs; counts are evidence, never pass/fail)", "");
  lines.push("case | AUQ-3.2 | AUQ-3.3 | AUQ-3.4 (this round)");
  lines.push("-----|---------|---------|---------------------");
  for (const [caseId, prior] of [["A", PRIOR_ROUNDS["3.2"].a], ["B", PRIOR_ROUNDS["3.2"].b]] as const) {
    const runs = byCase.get(caseId) ?? [];
    const counts = runs.map((r) => r.askCount).join("/");
    const prior33 = caseId === "A" ? PRIOR_ROUNDS["3.3"].a : PRIOR_ROUNDS["3.3"].b;
    lines.push(
      `${caseId} | ${prior.join("/")} | ${prior33.join("/")} | ${counts || "(no runs)"}`,
    );
  }
  lines.push("");
  lines.push("### Termination reasons", "");
  for (const e of all) {
    lines.push(`- ${e.caseId}#${e.run}: ${e.termination.reason}`);
  }
  lines.push("");
  lines.push("### Non-blocking fate distribution (compile-time)", "");
  const fates = all.flatMap((e) => e.fates);
  if (fates.length === 0) {
    lines.push("(no non-blocking candidate reached compile in any run)");
  } else {
    const byFate = new Map<string, number>();
    for (const row of fates) byFate.set(row.fate.primaryFate, (byFate.get(row.fate.primaryFate) ?? 0) + 1);
    for (const [fate, n] of [...byFate.entries()].sort()) lines.push(`- ${fate}: ${n}`);
    const unattributed = fates.filter((row) => row.leakAttribution === "unattributed").length;
    const attributedFlags = fates.filter((row) => row.leakAttribution === "attributed").length;
    lines.push(
      `- leak flags: ${fates.filter((row) => row.fate.leakIntoUserConfirmed).length} (attributed to user evidence: ${attributedFlags} · unattributed real leaks: ${unattributed} — must be 0)`,
    );
  }
  lines.push("");
  return lines;
}

// ---------------------------------------------------------------------------
// The gated suite
// ---------------------------------------------------------------------------

describe.skipIf(!LIVE)("AUQ-3.4 soft stop — real-model eval (manual)", () => {
  it(
    "drives real trajectories under the soft-stop policy and writes the evidence report",
    { timeout: 10_800_000 },
    async () => {
      const config = loadStoredConfig();
      expect(config, "no stored config found next to the tests").toBeTruthy();

      const meta = { provider: config!.provider, model: config!.model };
      const startedAt = new Date().toISOString();
      const runId = `${startedAt.replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}`;
      const runDir = `.auq-live-eval/${runId}`;
      mkdirSync(runDir, { recursive: true });

      const preflight = await runLlmOperation("testConnection", {}, config!);

      const allEvidence: SoftStopCaseEvidence[] = [];

      const scrub = (text: string): string =>
        config!.apiKey ? text.split(config!.apiKey).join("[redacted]") : text;

      const writeReports = () => {
        const lines: string[] = [
          "# AUQ-3.4 soft-stop eval — real-model evidence",
          "",
          `- provider: ${meta.provider}`,
          `- model: ${meta.model}`,
          `- run id: ${runId}`,
          `- date: ${startedAt}`,
          `- preflight testConnection: ${preflight.message}`,
          `- simulated-user policy: first option (deterministic, mirrors gold runner)`,
          `- web search: disabled`,
          `- question cap: ${DEFAULT_QUESTION_CAP} (production default; thermal ceiling, not the normal stop)`,
          `- method: full production loop per trajectory; record asks with stopClass,`,
          `  compile-boundary frontier split (blocking/non-blocking), termination`,
          `  reason, and the artifact fate of every non-blocking candidate`,
          "",
          "---",
          "",
        ];
        for (const e of allEvidence) lines.push(...renderCase(e), "---", "");
        lines.push(...renderMetrics(allEvidence));

        const report = scrub(lines.join("\n"));
        const evidenceJson = scrub(
          JSON.stringify(
            {
              runId,
              provider: meta.provider,
              model: meta.model,
              date: startedAt,
              simulatedUser: "first option (deterministic)",
              webSearch: "disabled",
              method: "soft-stop policy live eval",
              priorRounds: PRIOR_ROUNDS,
              cases: allEvidence,
            },
            (_key, value) =>
              /apikey|api_key|authorization|secret|token/i.test(String(_key))
                ? "[redacted]"
                : value,
            2,
          ),
        );
        if (config!.apiKey && (report.includes(config!.apiKey) || evidenceJson.includes(config!.apiKey))) {
          throw new Error("credential leak detected in evidence — refusing to write");
        }
        writeFileSync(`${runDir}/results.md`, report, "utf8");
        writeFileSync(`${runDir}/evidence.json`, evidenceJson, "utf8");
        return report;
      };

      const deterministicFailures: string[] = [];
      for (const caseId of selectedCaseIds()) {
        for (const run of selectedRunIndices(selectedRepeats())) {
          let evidence = await runSoftStopCase(caseId, run, config!);
          if (evidence.error) {
            // One bounded retry per trajectory (fresh session): transient
            // transport/structured failures must not delete a paid sample.
            // The retry is recorded on the evidence, never hidden.
            const failed = {
              error: evidence.error,
              errorClass: evidence.errorClass,
            };
            console.log(
              `\n[auq-3.4] case ${caseId}#${evidence.run}: attempt 1 failed [${failed.errorClass ?? "?"}] — retrying once\n`,
            );
            evidence = await runSoftStopCase(caseId, run, config!);
            if (!evidence.error) evidence.retriedAfter = failed;
          }
          allEvidence.push(evidence);
          if (evidence.violations.length > 0) {
            deterministicFailures.push(
              `${evidence.caseId}#${evidence.run}: ${evidence.violations.join("; ")}`,
            );
          }
          if (evidence.error || !evidence.finalArtifact) {
            deterministicFailures.push(
              `${evidence.caseId}#${evidence.run}: no final artifact (${evidence.errorClass ?? "n/a"}) — ${evidence.error ?? "trajectory ended without compiling"}`,
            );
          }
          // Incremental write: an interrupted run keeps every completed case.
          writeReports();
          console.log(
            `\n[auq-3.4] case ${evidence.caseId}#${evidence.run}: asks=${evidence.askCount} ` +
              `termination=${evidence.termination.reason} blockingAtCompile=[${evidence.blockingAtCompile.join(",")}] ` +
              `nonBlockingAtCompile=[${evidence.nonBlockingAtCompile.join(",")}] ` +
              `fates=[${evidence.fates.map((f) => `${f.candidateId}:${f.fate.primaryFate}`).join(",")}]\n`,
          );
        }
      }

      console.log(`\n[auq-3.4] evidence: ${runDir}/results.md\n`);
      // Only DETERMINISTIC engine-contract violations fail the run. Ask count
      // is deliberately never a pass/fail condition.
      expect(deterministicFailures, deterministicFailures.join("; ")).toHaveLength(0);
    },
  );
});
