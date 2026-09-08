import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sessionReducer } from "@/lib/engine/reducer";
import { AUQ_GOLD_CASES } from "@/lib/eval/auq-eval";
import {
  classifyDecisionFate,
  classifyMarginalGain,
  commitsOf,
  compilePayloadOf,
  diffArtifacts,
  isDelegatedHit,
  newCommitsBetween,
  shapeOf,
  snapshotAt,
  type ArtifactShape,
  type DecisionFateAssessment,
  type MarginalGainAssessment,
  type MarginalSnapshot,
  type SectionDiff,
} from "@/lib/eval/marginal-ask";
import { runLlmOperation } from "@/lib/llm/operations";
import { classifyStructuredFailure } from "@/lib/llm/classify";
import { DEFAULT_QUESTION_CAP } from "@/lib/constants";
import type {
  AgentReadyArtifact,
  ClarificationQuestion,
  LlmConfig,
  SessionState,
  UserAnswer,
} from "@/lib/schemas";
import { emptySession } from "@/lib/types";

/**
 * AUQ-3.3 — MARGINAL ASK VALUE experiment (REAL-MODEL, eval-only).
 *
 * SKIPPED unless PROMPTER_LIVE_LLM=1 and a stored BYOK config exists next to
 * the tests (`.live-config.tmp.json`). Never runs in CI. Sample scope is
 * deliberately small (default A×3 + B×3; PROMPTER_LLM_CASES/PROMPTER_LLM_REPEATS
 * override), because every counterfactual compile is a paid call.
 *
 *   PROMPTER_LIVE_LLM=1 npx vitest run tests/auq-marginal-eval-live.test.ts
 *
 * The question: at what point does another valid Ask stop being worth the
 * user's attention? Method (Phases 2–7 of the round):
 *
 * 1. Drive the REAL session loop exactly as production does (same prompts,
 *    same reducer, deterministic first-option simulated user, web search
 *    disabled) for cases A (execution-ready) and B (genuinely vague).
 * 2. At every compilable point — after the initial analysis (K=0) and after
 *    each applied answer (K=n) — deep-clone the session's compile inputs
 *    (intent, engine-cleaned understanding, gaps, history). The MAIN LINE
 *    continues undisturbed; a snapshot never changes upstream model behavior.
 * 3. Counterfactually compile every snapshot K<full with the exact production
 *    compileArtifact operation. Counterfactual branches never generate
 *    questions — they answer "if we had stopped here, what artifact would the
 *    user get?"
 * 4. Diff the artifact chain deterministically (near-paraphrase-stable) and
 *    pre-classify each marginal step (HIGH/MEDIUM/LOW/REDUNDANT) with keyword
 *    evidence only. No model judges question value; semantic calls are flagged
 *    MANUAL_REVIEW_REQUIRED for the CTO.
 * 5. Noise-floor control: the FINAL snapshot is compiled a SECOND time; the
 *    diff between the main-line artifact and that duplicate is pure compile
 *    stochasticity — the calibration for REDUNDANT calls.
 * 6. Decision fate: every frontier candidate still uncommitted at a
 *    counterfactual stop is traced through that stop's artifact — explicit
 *    unresolved / expert default / downstream-agent choice / silently assumed
 *    / absent — via the reconcile projection and lexical evidence.
 *
 * Harness hygiene (AUQ-3.2 contract): per-run evidence directory that reruns
 * never overwrite, incremental writes per completed case, credential scrubbing
 * plus a hard no-key guard before every write. Production code is untouched.
 */

const LIVE = process.env.PROMPTER_LIVE_LLM === "1";
const DEFAULT_CASES = ["A", "B"];
const MAX_LOOP_TURNS = 40;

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

interface MarginalAskEvidence {
  turn: number;
  decisionId: string;
  decision: string;
  question: string;
  answerLabel: string;
  committed: boolean;
  frontierAtAsk: string[];
}

interface MarginalKRow {
  k: number;
  origin: "after-analysis" | "after-update" | "final(mainline)" | "final(duplicate)";
  committedIds: string[];
  frontier: Array<{ id: string; decision: string }>;
  artifactFile: string | null;
  compileError: string | null;
  compileErrorClass: string | null;
  shape: ArtifactShape | null;
}

interface FateRow {
  k: number;
  candidateId: string;
  candidateDecision: string;
  laterAsked: boolean;
  fate: DecisionFateAssessment;
}

interface MarginalCaseEvidence {
  caseId: string;
  category: string;
  run: number;
  originalIdea: string;
  asks: MarginalAskEvidence[];
  askCount: number;
  mainLineLlmCalls: number;
  counterfactualCompiles: number;
  termination: { phase: string; reason: string | null };
  ks: MarginalKRow[];
  steps: MarginalGainAssessment[];
  /** Artifact-level step diffs (the raw evidence behind each classification). */
  stepDiffs: Array<{
    fromK: number;
    toK: number;
    material: boolean;
    changedItems: number;
    scalarChanges: Array<{ section: string; before: string; after: string }>;
    sections: SectionDiff[];
  }>;
  noiseFloor: {
    changedItems: number;
    sections: SectionDiff[];
    scalarChanges: Array<{ section: string; before: string; after: string }>;
  } | null;
  fates: FateRow[];
  finalArtifact: AgentReadyArtifact | null;
  error: string | null;
  errorClass: string | null;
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
// The trajectory runner with counterfactual compiles
// ---------------------------------------------------------------------------

async function runMarginalCase(
  caseId: string,
  run: number,
  config: LlmConfig,
  runDir: string,
  meta: { provider: string; model: string },
): Promise<MarginalCaseEvidence> {
  const gold = AUQ_GOLD_CASES.find((c) => c.id === caseId);
  if (!gold) throw new Error(`unknown case id: ${caseId}`);

  const evidence: MarginalCaseEvidence = {
    caseId: gold.id,
    category: gold.category,
    run,
    originalIdea: gold.originalIdea,
    asks: [],
    askCount: 0,
    mainLineLlmCalls: 0,
    counterfactualCompiles: 0,
    termination: { phase: "idle", reason: null },
    ks: [],
    steps: [],
    stepDiffs: [],
    noiseFloor: null,
    fates: [],
    finalArtifact: null,
    error: null,
    errorClass: null,
  };

  const snapshots: MarginalSnapshot[] = [];
  /** Artifact per K, indexed parallel to snapshots (null until compiled). */
  const artifacts: Array<AgentReadyArtifact | null> = [];

  const writeArtifactFile = (name: string, artifact: AgentReadyArtifact): string => {
    const relative = `artifacts/${name}.json`;
    writeFileSync(
      `${runDir}/${relative}`,
      JSON.stringify(artifact, null, 2),
      "utf8",
    );
    return relative;
  };

  let state: SessionState = sessionReducer(emptySession(), {
    type: "start",
    idea: gold.originalIdea,
  });

  try {
    // ---- Main line: identical to production behavior (AUQ-3.2 loop) ----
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
        evidence.mainLineLlmCalls += 1;
        state = sessionReducer(state, {
          type: "analysisOk",
          intent: analysis.intent,
          understanding: analysis.understanding,
          gaps: analysis.gaps,
          researchNeed: analysis.researchNeed ?? null,
          webSearchEnabled: false,
          cap: DEFAULT_QUESTION_CAP,
        });
        const snapshot = snapshotAt(state, 0, gold.originalIdea);
        if (snapshot) {
          snapshots.push(snapshot);
          artifacts.push(null);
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
        evidence.mainLineLlmCalls += 1;
        state = sessionReducer(state, { type: "questionOk", question });
        if (state.phase !== "waitingForUser") {
          evidence.termination = {
            phase: state.phase,
            reason: `question rejected by engine: ${state.error?.message ?? "?"}`,
          };
          break;
        }
        const frontierAtAsk = state.understanding?.decisionFrontier.map((c) => c.id) ?? [];
        const candidate = state.understanding?.decisionFrontier.find(
          (c) => c.id === question.addressesDecision,
        );
        const answer = firstOptionAnswer(question);
        evidence.asks.push({
          turn: state.history.length + 1,
          decisionId: question.addressesDecision ?? "(unbound)",
          decision: candidate?.decision ?? "(candidate missing)",
          question: question.question,
          answerLabel: answer.optionLabel ?? "(no label)",
          committed: false,
          frontierAtAsk,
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
        );
        evidence.mainLineLlmCalls += 1;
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
        const k = state.history.length;
        const snapshot = snapshotAt(state, k, gold.originalIdea);
        if (snapshot) {
          snapshots.push(snapshot);
          artifacts.push(null);
        }
        if (state.phase === "compiling") {
          evidence.termination = {
            phase: "compiling",
            reason: evidence.termination.reason ?? "main-line compile reached",
          };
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
        evidence.mainLineLlmCalls += 1;
        state = sessionReducer(state, {
          type: "compileOk",
          artifact: result.artifact,
          markdown: "",
        });
        evidence.finalArtifact = result.artifact;
        evidence.termination = {
          phase: state.phase,
          reason: evidence.termination.reason ?? "compiled",
        };
        break;
      }

      break;
    }

    // ---- Counterfactual compiles: snapshots K < full (branches never ask) ----
    const finalIndex = snapshots.findIndex((s) => s.k === Math.max(...snapshots.map((x) => x.k)));
    for (let index = 0; index < snapshots.length; index += 1) {
      const snapshot = snapshots[index];
      if (index === finalIndex) continue; // main-line artifact covers K=full
      try {
        const result = await runLlmOperation(
          "compileArtifact",
          compilePayloadOf(snapshot),
          config,
        );
        evidence.counterfactualCompiles += 1;
        artifacts[index] = result.artifact;
        evidence.ks.push({
          k: snapshot.k,
          origin: snapshot.origin,
          committedIds: commitsOf(snapshot).map((c) => c.decisionId),
          frontier: (snapshot.understanding?.decisionFrontier ?? []).map((c) => ({
            id: c.id,
            decision: c.decision,
          })),
          artifactFile: writeArtifactFile(
            `${gold.id}#${run}-K${snapshot.k}`,
            result.artifact,
          ),
          compileError: null,
          compileErrorClass: null,
          shape: shapeOf(result.artifact),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        evidence.ks.push({
          k: snapshot.k,
          origin: snapshot.origin,
          committedIds: commitsOf(snapshot).map((c) => c.decisionId),
          frontier: (snapshot.understanding?.decisionFrontier ?? []).map((c) => ({
            id: c.id,
            decision: c.decision,
          })),
          artifactFile: null,
          compileError: message,
          compileErrorClass: classifyStructuredFailure(error),
          shape: null,
        });
      }
    }

    // K=full row: the main-line artifact IS Artifact(full).
    const finalSnapshot = snapshots[finalIndex];
    if (finalSnapshot && evidence.finalArtifact) {
      evidence.ks.push({
        k: finalSnapshot.k,
        origin: "final(mainline)",
        committedIds: commitsOf(finalSnapshot).map((c) => c.decisionId),
        frontier: (finalSnapshot.understanding?.decisionFrontier ?? []).map((c) => ({
          id: c.id,
          decision: c.decision,
        })),
        artifactFile: writeArtifactFile(
          `${gold.id}#${run}-K${finalSnapshot.k}-mainline`,
          evidence.finalArtifact,
        ),
        compileError: null,
        compileErrorClass: null,
        shape: shapeOf(evidence.finalArtifact),
      });
    }

    // ---- Noise-floor control: compile the FINAL snapshot a second time ----
    if (finalSnapshot) {
      try {
        const duplicate = await runLlmOperation(
          "compileArtifact",
          compilePayloadOf(finalSnapshot),
          config,
        );
        evidence.counterfactualCompiles += 1;
        const diff = evidence.finalArtifact
          ? diffArtifacts(evidence.finalArtifact, duplicate.artifact)
          : null;
        evidence.noiseFloor = diff
          ? {
              changedItems: diff.changedItems,
              sections: diff.sections,
              scalarChanges: diff.scalarChanges,
            }
          : null;
        evidence.ks.push({
          k: finalSnapshot.k,
          origin: "final(duplicate)",
          committedIds: commitsOf(finalSnapshot).map((c) => c.decisionId),
          frontier: (finalSnapshot.understanding?.decisionFrontier ?? []).map((c) => ({
            id: c.id,
            decision: c.decision,
          })),
          artifactFile: writeArtifactFile(
            `${gold.id}#${run}-K${finalSnapshot.k}-duplicate`,
            duplicate.artifact,
          ),
          compileError: null,
          compileErrorClass: null,
          shape: shapeOf(duplicate.artifact),
        });
      } catch (error) {
        evidence.ks.push({
          k: finalSnapshot.k,
          origin: "final(duplicate)",
          committedIds: commitsOf(finalSnapshot).map((c) => c.decisionId),
          frontier: [],
          artifactFile: null,
          compileError: error instanceof Error ? error.message : String(error),
          compileErrorClass: classifyStructuredFailure(error),
          shape: null,
        });
      }
    }

    // ---- Marginal chain: diff + pre-classify each K → K+1 step ----
    const compiled = snapshots
      .map((snapshot, index) => ({ snapshot, artifact: artifacts[index] }))
      .filter((entry): entry is { snapshot: MarginalSnapshot; artifact: AgentReadyArtifact } =>
        Boolean(entry.artifact),
      );
    if (finalSnapshot && evidence.finalArtifact && snapshots[finalIndex]) {
      compiled.push({ snapshot: finalSnapshot, artifact: evidence.finalArtifact });
    }
    for (let index = 1; index < compiled.length; index += 1) {
      const before = compiled[index - 1];
      const after = compiled[index];
      const diff = diffArtifacts(before.artifact, after.artifact);
      const newCommits = newCommitsBetween(before.snapshot, after.snapshot);
      evidence.stepDiffs.push({
        fromK: before.snapshot.k,
        toK: after.snapshot.k,
        material: diff.material,
        changedItems: diff.changedItems,
        scalarChanges: diff.scalarChanges,
        sections: diff.sections,
      });
      evidence.steps.push(
        classifyMarginalGain({
          fromK: before.snapshot.k,
          toK: after.snapshot.k,
          diff,
          newCommits,
        }),
      );
    }

    // ---- Decision fate: every candidate uncommitted at a counterfactual stop ----
    for (let index = 0; index < compiled.length; index += 1) {
      const { snapshot, artifact } = compiled[index];
      const committedIds = new Set(commitsOf(snapshot).map((commit) => commit.decisionId));
      for (const frontierCandidate of snapshot.understanding?.decisionFrontier ?? []) {
        if (committedIds.has(frontierCandidate.id)) continue;
        const laterAsked = evidence.asks.some(
          (ask) => ask.decisionId === frontierCandidate.id && ask.turn > snapshot.k,
        );
        evidence.fates.push({
          k: snapshot.k,
          candidateId: frontierCandidate.id,
          candidateDecision: frontierCandidate.decision,
          laterAsked,
          fate: classifyDecisionFate(frontierCandidate, artifact),
        });
      }
    }
  } catch (error) {
    evidence.error = error instanceof Error ? error.message : String(error);
    evidence.errorClass = classifyStructuredFailure(error);
    evidence.termination = { phase: state.phase, reason: "harness error (see error field)" };
  }
  return evidence;
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function renderStep(steps: MarginalGainAssessment, diff: MarginalCaseEvidence["stepDiffs"][number] | undefined): string[] {
  const lines: string[] = [];
  lines.push(
    `#### Stop at K=${steps.fromK} vs K=${steps.toK} — pre-class: **${steps.preClass}**${steps.manualReviewRequired ? " (MANUAL_REVIEW_REQUIRED)" : ""}`,
    "",
  );
  lines.push(
    `- new commits: ${steps.newCommitCount} · material diff: ${steps.material} · reasons: ${steps.reasons.join("; ")}`,
  );
  if (diff) {
    for (const scalar of diff.scalarChanges) {
      lines.push(`- ${scalar.section} rewritten:`);
      lines.push(`  - before: ${scalar.before}`);
      lines.push(`  - after: ${scalar.after}`);
    }
    for (const section of diff.sections) {
      lines.push(`- ${section.section}: +${section.added.length}/-${section.removed.length}`);
      for (const item of section.added) lines.push(`  - (+) ${item}`);
      for (const item of section.removed) lines.push(`  - (−) ${item}`);
    }
  }
  if (steps.highTopicHits.length > 0) {
    lines.push(`- HIGH-topic delta evidence: ${steps.highTopicHits.join(" | ")}`);
  }
  if (steps.lowTopicHits.length > 0) {
    lines.push(`- LOW-topic delta evidence: ${steps.lowTopicHits.join(" | ")}`);
  }
  lines.push("");
  return lines;
}

function renderCase(e: MarginalCaseEvidence): string[] {
  const lines: string[] = [];
  lines.push(`## Case ${e.caseId} — ${e.category} (run ${e.run})`, "");
  lines.push("### Original user input", "", "```", e.originalIdea, "```", "");
  lines.push(
    `- asks: ${e.askCount} · main-line LLM calls: ${e.mainLineLlmCalls} · counterfactual compiles: ${e.counterfactualCompiles}`,
  );
  lines.push(`- termination: ${e.termination.phase} (${e.termination.reason ?? "n/a"})`, "");
  lines.push("### Real trajectory (asks)", "");
  if (e.asks.length === 0) lines.push("(no ask)", "");
  for (const ask of e.asks) {
    lines.push(
      `${ask.turn}. [${ask.decisionId}] ${ask.question} → ${ask.answerLabel}${ask.committed ? "" : " (⚠ NOT committed)"}`,
    );
  }
  lines.push("");
  lines.push("### K table (counterfactual compile points)", "");
  lines.push("K | origin | commits | frontier | artifact shape (dec/req/con/ac/ed/un/ex)");
  lines.push("--|--------|---------|----------|----------");
  for (const row of e.ks) {
    const shape = row.shape
      ? `${row.shape.decisions}/${row.shape.requirements}/${row.shape.constraints}/${row.shape.acceptanceCriteria}/${row.shape.expertDefaults}/${row.shape.unresolvedItems}/${row.shape.executionStrategy}`
      : row.compileError
        ? `ERROR[${row.compileErrorClass}]`
        : "n/a";
    lines.push(
      `${row.k} | ${row.origin} | ${row.committedIds.join(",") || "—"} | ${row.frontier.map((f) => f.id).join(",") || "—"} | ${shape}`,
    );
  }
  lines.push("");
  lines.push("### Marginal chain (Artifact(K) → Artifact(K+1))", "");
  if (e.steps.length === 0) lines.push("(single-K trajectory — no marginal step)", "");
  for (let index = 0; index < e.steps.length; index += 1) {
    lines.push(...renderStep(e.steps[index], e.stepDiffs[index]));
  }
  if (e.noiseFloor) {
    lines.push(
      `### Noise floor (same final state compiled twice)`,
      "",
      `- changed items: ${e.noiseFloor.changedItems}`,
    );
    for (const section of e.noiseFloor.sections) {
      lines.push(`- ${section.section}: +${section.added.length}/-${section.removed.length}`);
      for (const item of section.added) lines.push(`  - (+) ${item}`);
      for (const item of section.removed) lines.push(`  - (−) ${item}`);
    }
    for (const scalar of e.noiseFloor.scalarChanges) {
      lines.push(`- ${scalar.section} rewritten (noise): ${scalar.before} → ${scalar.after}`);
    }
    lines.push("");
  }
  lines.push("### Decision fate (uncommitted frontier candidates per counterfactual stop)", "");
  if (e.fates.length === 0) lines.push("(no uncommitted candidate at any stop)", "");
  for (const row of e.fates) {
    const delegated = row.fate.hits.some((h) => isDelegatedHit(h)) ? " [delegation language]" : "";
    lines.push(
      `- K=${row.k} [${row.candidateId}] ${row.fate.primaryFate}${delegated}${row.fate.leakIntoUserConfirmed ? " ⚠ LEAK-INTO-USER-CONFIRMED" : ""}${row.laterAsked ? " (later asked on the main line)" : " (never asked on the main line)"}`,
    );
    for (const hit of row.fate.hits.slice(0, 4)) {
      lines.push(`    - ${hit.section}: "${hit.item.slice(0, 160)}"`);
    }
  }
  lines.push("");
  if (e.error) {
    lines.push("### Harness error", "", "```", e.error, "```", "");
    if (e.errorClass) lines.push(`- failure class: ${e.errorClass}`, "");
  }
  return lines;
}

function renderMetrics(all: MarginalCaseEvidence[]): string[] {
  const lines: string[] = [];
  const steps = all.flatMap((e) => e.steps);
  const count = (cls: string) => steps.filter((s) => s.preClass === cls).length;
  const totalAsks = all.reduce((sum, e) => sum + e.askCount, 0);
  const highSteps = count("HIGH");

  lines.push("## Marginal Ask Value metrics (deterministic pre-classification — CTO adjudicates)", "");
  lines.push(`- trajectories: ${all.length} · total asks: ${totalAsks} · marginal steps measured: ${steps.length}`);
  lines.push(
    `- pre-class distribution: HIGH=${count("HIGH")} MEDIUM=${count("MEDIUM")} LOW=${count("LOW")} REDUNDANT=${count("REDUNDANT")}`,
  );
  lines.push(
    `- User Attention Efficiency (pre-class): ${totalAsks === 0 ? "n/a" : (highSteps / totalAsks).toFixed(3)} (${highSteps}/${totalAsks}) — HIGH-value steps / total asks`,
  );
  const flagged = steps.filter((s) => s.manualReviewRequired).length;
  lines.push(
    `- Manual Review Required: ${steps.length === 0 ? 0 : (flagged / steps.length).toFixed(3)} (${flagged}/${steps.length}) — pre-classes a human must confirm before use`,
  );
  const noise = all.filter((e) => e.noiseFloor).map((e) => e.noiseFloor!.changedItems);
  if (noise.length > 0) {
    lines.push(
      `- compile noise floor (same-state duplicate diff items): min=${Math.min(...noise)} max=${Math.max(...noise)} per trajectory`,
    );
  }
  lines.push("");

  lines.push("### Per-step table", "");
  lines.push("case | step | new commits | pre-class | review | changed items | first reason");
  lines.push("-----|------|-------------|-----------|--------|---------------|-------------");
  for (const e of all) {
    for (const step of e.steps) {
      const diff = e.stepDiffs.find((d) => d.fromK === step.fromK && d.toK === step.toK);
      lines.push(
        [
          `${e.caseId}#${e.run}`,
          `K${step.fromK}→K${step.toK}`,
          String(step.newCommitCount),
          step.preClass,
          step.manualReviewRequired ? "yes" : "—",
          String(diff?.changedItems ?? 0),
          step.reasons[0] ?? "",
        ].join(" | "),
      );
    }
  }
  lines.push("");

  lines.push("### Decision fate summary (all counterfactual stops)", "");
  const fates = all.flatMap((e) => e.fates);
  const byFate = new Map<string, number>();
  for (const row of fates) byFate.set(row.fate.primaryFate, (byFate.get(row.fate.primaryFate) ?? 0) + 1);
  for (const [fate, n] of [...byFate.entries()].sort()) lines.push(`- ${fate}: ${n}`);
  const leaks = fates.filter((row) => row.fate.leakIntoUserConfirmed);
  lines.push(
    `- leak-into-user-confirmed: ${leaks.length}${leaks.length > 0 ? " ⚠" : ""} — candidate topics that reached requirements/constraints/decisions without a commit`,
  );
  lines.push("");
  return lines;
}

// ---------------------------------------------------------------------------
// The gated suite
// ---------------------------------------------------------------------------

describe.skipIf(!LIVE)("AUQ-3.3 marginal ask value — real-model counterfactual eval (manual)", () => {
  it(
    "drives real trajectories, counterfactually compiles every turn, writes the evidence report",
    { timeout: 5_400_000 },
    async () => {
      const config = loadStoredConfig();
      expect(config, "no stored config found next to the tests").toBeTruthy();

      const meta = { provider: config!.provider, model: config!.model };
      const startedAt = new Date().toISOString();
      const runId = `${startedAt.replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}`;
      const runDir = `.auq-live-eval/${runId}`;
      mkdirSync(`${runDir}/artifacts`, { recursive: true });

      const preflight = await runLlmOperation("testConnection", {}, config!);

      const allEvidence: MarginalCaseEvidence[] = [];
      const violations: string[] = [];

      const scrub = (text: string): string =>
        config!.apiKey ? text.split(config!.apiKey).join("[redacted]") : text;

      const writeReports = () => {
        const lines: string[] = [
          "# AUQ-3.3 marginal ask value eval — counterfactual compile evidence",
          "",
          `- provider: ${meta.provider}`,
          `- model: ${meta.model}`,
          `- run id: ${runId}`,
          `- date: ${startedAt}`,
          `- preflight testConnection: ${preflight.message}`,
          `- simulated-user policy: first option (deterministic, mirrors gold runner)`,
          `- web search: disabled (researchNeed recorded as evidence only)`,
          `- question cap: ${DEFAULT_QUESTION_CAP} (production default)`,
          `- method: snapshot at K=0 and after every applied answer; counterfactual`,
          `  compiles use the exact production compileArtifact operation; branches`,
          `  never generate questions; final snapshot compiled twice as the noise floor`,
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
              method: "counterfactual compile per K + same-state duplicate noise floor",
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

      for (const caseId of selectedCaseIds()) {
        for (let run = 1; run <= selectedRepeats(); run += 1) {
          const evidence = await runMarginalCase(caseId, run, config!, runDir, meta);
          allEvidence.push(evidence);
          if (evidence.error) {
            violations.push(
              `${evidence.caseId}#${evidence.run}: harness error [${evidence.errorClass ?? "unclassified"}] — ${evidence.error}`,
            );
          } else if (!evidence.finalArtifact) {
            violations.push(`${evidence.caseId}#${evidence.run}: trajectory never produced a final artifact`);
          }
          // Incremental write: an interrupted run keeps every completed case.
          writeReports();
          const classes = evidence.steps
            .map((s) => `${s.fromK}→${s.toK}:${s.preClass}`)
            .join(" ");
          console.log(
            `\n[auq-3.3] case ${evidence.caseId}#${evidence.run}: asks=${evidence.askCount} steps=[${classes}] noise=${evidence.noiseFloor?.changedItems ?? "?"}\n`,
          );
        }
      }

      console.log(`\n[auq-3.3] evidence: ${runDir}/results.md\n`);
      expect(violations, violations.join("; ")).toHaveLength(0);
    },
  );
});
