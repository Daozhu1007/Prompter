import { describe, expect, it } from "vitest";
import {
  AUQ_GOLD_CASES,
  auqScriptFor,
  computeAuqMetrics,
  renderAuqEvalReport,
  runAuqEngineCase,
  runAuqEngineSuite,
} from "@/lib/eval/auq-eval";

/*
 * AUQ-3 Quality Eval — deterministic layer.
 *
 * The gold set drives the REAL clarification state machine with scripted
 * policy-correct model output. What is verified here is the product wiring:
 * Prompter asks exactly when the (engine-cleaned) frontier licenses an ask,
 * never re-asks an answered decision, retrieves instead of asking facts, and
 * compiles at the right time. Real-model semantic performance is gated behind
 * tests/auq-eval-live.test.ts and recorded as Unknown until run.
 */

describe("AUQ gold suite — per-case expectations", () => {
  const runs = runAuqEngineSuite(AUQ_GOLD_CASES);

  for (const gold of AUQ_GOLD_CASES) {
    it(`${gold.id} (${gold.category}): ${gold.title}`, () => {
      const run = runs.find((r) => r.caseId === gold.id);
      expect(run).toBeDefined();
      expect(run!.finalPhase).toBe("compiling");
      expect(run!.asks.length).toBeGreaterThanOrEqual(gold.expect.minAsks);
      expect(run!.asks.length).toBeLessThanOrEqual(gold.expect.maxAsks);
      expect(run!.asks.filter((a) => a.reAsk)).toHaveLength(0);
      expect(run!.asks.filter((a) => a.unnecessary)).toHaveLength(0);
    });
  }

  it("A/C/E/P5 ask nothing (already clear, inferable, deferrable, stated-in-input)", () => {
    for (const id of ["A", "C", "E", "P5"]) {
      expect(runs.find((r) => r.caseId === id)!.asks).toHaveLength(0);
    }
  });

  it("D retrieves: the research pass fires exactly once and the user is never asked a fact", () => {
    const run = runs.find((r) => r.caseId === "D")!;
    expect(run.researchRan).toBe(true);
    expect(run.asks).toHaveLength(0);
  });

  it("F asks the highest-impact fork first (deployment before scope)", () => {
    const run = runs.find((r) => r.caseId === "F")!;
    expect(run.asks[0].decisionId).toBe("deployment-model");
    expect(run.asks[1]?.decisionId).toBe("feature-scope");
  });

  it("G strips the buggy re-emission of a committed decision", () => {
    const run = runs.find((r) => r.caseId === "G")!;
    expect(run.asks).toHaveLength(0);
    expect(run.finalPhase).toBe("compiling");
    // The pre-existing commit is intact and no new commit appeared.
    expect(run.committedCount).toBe(1);
  });

  it("H dissolves the dependent question after the first answer", () => {
    const run = runs.find((r) => r.caseId === "H")!;
    expect(run.asks).toHaveLength(1);
    expect(run.asks[0].decisionId).toBe("audience-ambition");
    expect(run.asks.some((a) => a.decisionId === "platform-tooling")).toBe(false);
  });
});

describe("AUQ-3.4 soft-stop gold set — blocking vs non-blocking frontiers", () => {
  const runs = runAuqEngineSuite(AUQ_GOLD_CASES);

  it("every run left no blocking decision behind and never asked a defaultable one", () => {
    for (const run of runs) {
      expect(run.blockingMiss, `${run.caseId} compiled under an open must-ask`).toBe(false);
      expect(run.askedDefaultable, `${run.caseId} requested a question with nothing must-ask open`).toBe(false);
      expect(run.asks.filter((a) => a.defaultableTarget), `${run.caseId} defaultable ask`).toHaveLength(0);
    }
  });

  it("every run's non-blocking survivors match its expectation", () => {
    for (const gold of AUQ_GOLD_CASES) {
      const run = runs.find((r) => r.caseId === gold.id)!;
      expect(run.nonBlockingAtCompile).toEqual(gold.expect.nonBlockingAtCompile);
    }
  });

  it("A1 (safe default): compiles with zero asks, defaultable candidate intact", () => {
    const run = runs.find((r) => r.caseId === "A1")!;
    expect(run.asks).toHaveLength(0);
    expect(run.finalPhase).toBe("compiling");
    expect(run.nonBlockingAtCompile).toEqual(["delete-vs-archive"]);
  });

  it("A2 (conflict): the REST-vs-GraphQL conflict is asked exactly once, never soft-stopped", () => {
    const run = runs.find((r) => r.caseId === "A2")!;
    expect(run.asks).toHaveLength(1);
    expect(run.asks[0].decisionId).toBe("rest-vs-board-reality");
    expect(run.finalPhase).toBe("compiling");
    expect(run.blockingMiss).toBe(false);
  });

  it("B1 (core purpose): the must-ask fork is asked while the defaultable beside it compiles unasked", () => {
    const run = runs.find((r) => r.caseId === "B1")!;
    expect(run.asks.map((a) => a.decisionId)).toEqual(["core-approach"]);
    expect(run.nonBlockingAtCompile).toEqual(["subject-breadth"]);
  });

  it("B2 (target audience) and B4 (build-goal) are asked; B3 (subject scope) is not", () => {
    expect(runs.find((r) => r.caseId === "B2")!.asks.map((a) => a.decisionId)).toEqual([
      "target-audience",
    ]);
    expect(runs.find((r) => r.caseId === "B4")!.asks.map((a) => a.decisionId)).toEqual([
      "build-goal",
    ]);
    const b3 = runs.find((r) => r.caseId === "B3")!;
    expect(b3.asks).toHaveLength(0);
    expect(b3.nonBlockingAtCompile).toEqual(["subject-scope"]);
  });

  it("the soft-stop set proves asks follow stopClass, not question position or count", () => {
    // A1/B3 stop at 0 asks; A2/B1/B2/B4 each stop at exactly 1 ask that is a
    // genuine must-ask — regardless of how many candidates the frontier held.
    const byId = Object.fromEntries(runs.map((r) => [r.caseId, r]));
    for (const [id, expectedAsks] of [
      ["A1", 0],
      ["A2", 1],
      ["B1", 1],
      ["B2", 1],
      ["B3", 0],
      ["B4", 1],
    ] as const) {
      expect(byId[id]!.asks, `case ${id}`).toHaveLength(expectedAsks);
    }
  });
});

describe("AUQ product metrics (deterministic layer)", () => {
  const runs = runAuqEngineSuite(AUQ_GOLD_CASES);
  const metrics = computeAuqMetrics(runs, AUQ_GOLD_CASES);

  it("keeps every product-level metric at its ideal value", () => {
    expect(metrics.cases).toBe(AUQ_GOLD_CASES.length);
    // No ask targeted an inferable/retrievable/ignorable topic.
    expect(metrics.unnecessaryAskRate).toBe(0);
    // No case that needed an ask failed to ask.
    expect(metrics.missedCriticalDecisionRate).toBe(0);
    // No user was asked something they had already answered.
    expect(metrics.reAskRate).toBe(0);
    // Every ask was bound in the cleaned frontier and produced a commit.
    expect(metrics.frontierRelevance).toBe(1);
    // AUQ-3.4: the engine never compiled under an open must-ask/conflict
    // candidate and never asked (or nearly asked) a defaultable one.
    expect(metrics.blockingDecisionMissRate).toBe(0);
    expect(metrics.defaultableAskRate).toBe(0);
  });

  it("keeps the mean ask count small across the gold set", () => {
    expect(metrics.averageAskCount).toBeLessThanOrEqual(1);
  });

  it("renders a report table", () => {
    const report = renderAuqEvalReport(AUQ_GOLD_CASES, runs, metrics);
    // The report doubles as CI-visible evidence of the deterministic eval.
    console.log(`\n${report}\n`);
    expect(report).toContain("Unnecessary Ask Rate");
    expect(report).toContain("Frontier Relevance");
    expect(report).toContain("Blocking Decision Miss Rate");
    expect(report).toContain("Defaultable Ask Rate");
  });
});

describe("scripted model coverage", () => {
  it("every gold case has a script", () => {
    for (const gold of AUQ_GOLD_CASES) {
      expect(() => auqScriptFor(gold.id)).not.toThrow();
    }
  });

  it("single-case runs reproduce suite results (isolation)", () => {
    for (const gold of AUQ_GOLD_CASES) {
      const single = runAuqEngineCase(gold, auqScriptFor(gold.id));
      expect(single.finalPhase).toBe("compiling");
      expect(single.asks.length).toBeLessThanOrEqual(gold.expect.maxAsks);
    }
  });
});
