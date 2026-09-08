import { describe, expect, it } from "vitest";
import { AUQ_ASK_POLICY } from "@/lib/llm/prompts/ask-policy";
import { INTENT_ANALYSIS_SYSTEM } from "@/lib/llm/prompts/intent-analysis";
import { INTENT_UPDATE_SYSTEM } from "@/lib/llm/prompts/intent-update";
import { QUESTION_GENERATION_SYSTEM } from "@/lib/llm/prompts/question-generation";
import {
  normalizeAnalysisResult,
  wireAnalysisResultSchema,
} from "@/lib/schemas";

/*
 * AUQ-3 prompt contracts: the Ask Policy (ASK / INFER / RETRIEVE / IGNORE)
 * must be a single shared definition composed into every prompt that touches
 * the decision frontier, and each prompt must carry the specific rules its
 * operation owns. These are static contracts — the deterministic behavior
 * lives in the engine and eval tests.
 */

describe("AUQ Ask Policy — single source of truth", () => {
  it("defines all four routings and the core principle", () => {
    expect(AUQ_ASK_POLICY).toContain("ASK");
    expect(AUQ_ASK_POLICY).toContain("INFER");
    expect(AUQ_ASK_POLICY).toContain("RETRIEVE");
    expect(AUQ_ASK_POLICY).toContain("IGNORE / DEFER");
    expect(AUQ_ASK_POLICY).toContain("Unknown ≠ Ask");
  });

  it("states the ASK gate as a conjunction of all five conditions", () => {
    expect(AUQ_ASK_POLICY).toContain("only when ALL of these hold");
    expect(AUQ_ASK_POLICY).toContain("materially change");
    expect(AUQ_ASK_POLICY).toContain("cannot be confidently inferred");
    expect(AUQ_ASK_POLICY).toContain("objective fact that Search or a tool could retrieve");
    expect(AUQ_ASK_POLICY).toContain("no obvious, low-risk sensible default");
    expect(AUQ_ASK_POLICY).toContain("preference, value judgment, authorization, or trade-off");
  });

  it("carries the banned frontier list", () => {
    expect(AUQ_ASK_POLICY).toContain("ordinary implementation details");
    expect(AUQ_ASK_POLICY).toContain("technical choices with a reasonable default");
    expect(AUQ_ASK_POLICY).toContain("objective fact lookups");
    expect(AUQ_ASK_POLICY).toContain("details a downstream agent can decide itself");
    expect(AUQ_ASK_POLICY).toContain("more complete");
    expect(AUQ_ASK_POLICY).toContain("information the user already provided");
    expect(AUQ_ASK_POLICY).toContain("aesthetic or formatting details");
  });

  it("requires the no-orphan-decisions answer (userMustDecideBecause)", () => {
    expect(AUQ_ASK_POLICY).toContain(
      "Why can Prompter not reasonably infer, retrieve, or defer this?",
    );
    expect(AUQ_ASK_POLICY).toContain("userMustDecideBecause");
  });

  it("expresses frontier priority as guidance, not a fixed global order", () => {
    expect(AUQ_ASK_POLICY).toContain("order the frontier by expected impact");
    expect(AUQ_ASK_POLICY).toContain("never as a fixed global order");
    expect(AUQ_ASK_POLICY).toContain("never pre-plan a questionnaire");
  });
});

describe("INTENT_ANALYSIS_SYSTEM — human-decision-only frontier", () => {
  it("composes the shared policy verbatim", () => {
    expect(INTENT_ANALYSIS_SYSTEM).toContain(AUQ_ASK_POLICY);
  });

  it("redefines the frontier as user-decisions-only, not unknowns", () => {
    expect(INTENT_ANALYSIS_SYSTEM).toContain("genuinely warrant the USER's personal decision");
    expect(INTENT_ANALYSIS_SYSTEM).toContain("are ANSWERED and must never appear as candidates");
    expect(INTENT_ANALYSIS_SYSTEM).toContain("userMustDecideBecause");
    expect(INTENT_ANALYSIS_SYSTEM).toContain("empty decisionFrontier");
  });

  it("routes objective facts to RETRIEVE (researchNeed), never to ASK", () => {
    expect(INTENT_ANALYSIS_SYSTEM).toContain("RETRIEVE, do not ASK");
    expect(INTENT_ANALYSIS_SYSTEM).toContain("NEVER in decisionFrontier");
    expect(INTENT_ANALYSIS_SYSTEM).toContain("Users decide preferences; research retrieves facts");
  });
});

describe("INTENT_UPDATE_SYSTEM — recompute under the policy", () => {
  it("composes the shared policy verbatim", () => {
    expect(INTENT_UPDATE_SYSTEM).toContain(AUQ_ASK_POLICY);
  });

  it("forbids re-entering answered decisions and mandates dissolution", () => {
    expect(INTENT_UPDATE_SYSTEM).toContain("ANSWERED means ASKED NEVER AGAIN");
    expect(INTENT_UPDATE_SYSTEM).toContain("never re-emit a committed decisionId");
    expect(INTENT_UPDATE_SYSTEM).toContain("Dissolve dead candidates");
  });

  it("keeps the AUQ-1 commit-authority rule intact", () => {
    expect(INTENT_UPDATE_SYSTEM).toContain("engine-verified DECISION COMMIT");
    expect(INTENT_UPDATE_SYSTEM).toContain("NEVER reassign which decision the answer resolves");
  });
});

describe("QUESTION_GENERATION_SYSTEM — value-first selection", () => {
  it("asks exactly one question and never pre-plans a questionnaire", () => {
    expect(QUESTION_GENERATION_SYSTEM).toContain("Exactly one primary question");
    expect(QUESTION_GENERATION_SYSTEM).toContain("Never pre-plan future questions");
  });

  it("selects by expected impact with the ladder as guidance", () => {
    expect(QUESTION_GENERATION_SYSTEM).toContain("most change the objective interpretation");
    expect(QUESTION_GENERATION_SYSTEM).toContain("never as a fixed global order");
    expect(QUESTION_GENERATION_SYSTEM).toContain("implementation preference");
  });

  it("refuses re-asks and orphan decisions", () => {
    expect(QUESTION_GENERATION_SYSTEM).toContain("reopening them in new wording is still a re-ask");
    expect(QUESTION_GENERATION_SYSTEM).toContain("engine-verified commits");
    expect(QUESTION_GENERATION_SYSTEM).toContain("userMustDecideBecause");
    expect(QUESTION_GENERATION_SYSTEM).toContain("A user interruption must earn its cost");
  });
});

describe("userMustDecideBecause — additive wire contract", () => {
  it("survives normalization when present and stays absent when omitted", () => {
    const parsed = normalizeAnalysisResult({
      intent: {},
      understanding: {
        workingTheory: "A theory.",
        decisionFrontier: [
          {
            id: "d1",
            decision: "Local-first or cloud?",
            whyItMatters: "Forks the architecture.",
            userMustDecideBecause:
              "A trust/privacy value judgment with no safe default; nothing in the input states it.",
            competingDirections: ["Local-first", "Cloud"],
          },
          {
            id: "d2",
            decision: "Legacy-shaped candidate",
            whyItMatters: "Emitted without the AUQ-3 field.",
            competingDirections: ["A", "B"],
          },
        ],
      },
      gaps: { sufficientlyClear: false, remainingGaps: ["d1"] },
    });
    expect(parsed.understanding.decisionFrontier[0].userMustDecideBecause).toBe(
      "A trust/privacy value judgment with no safe default; nothing in the input states it.",
    );
    expect(parsed.understanding.decisionFrontier[1].userMustDecideBecause).toBeUndefined();
  });

  it("tolerates null and whitespace-only reasons (never invents one)", () => {
    const result = wireAnalysisResultSchema.parse({
      intent: {},
      understanding: {
        workingTheory: "T",
        decisionFrontier: [
          {
            id: "d1",
            decision: "D",
            whyItMatters: "W",
            userMustDecideBecause: null,
            competingDirections: ["A", "B"],
          },
        ],
      },
      gaps: { sufficientlyClear: false },
    });
    const candidate = result.understanding.decisionFrontier[0];
    expect(candidate.userMustDecideBecause).toBeNull();
  });
});
