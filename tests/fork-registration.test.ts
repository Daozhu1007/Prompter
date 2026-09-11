import { describe, expect, it } from "vitest";
import { forkRegistrationProblem } from "@/lib/llm/fork-registration";
import {
  normalizeAnalysisResult,
  wireAnalysisResultSchema,
} from "@/lib/schemas";
import { AUQ_ASK_POLICY } from "@/lib/llm/prompts/ask-policy";
import { INTENT_ANALYSIS_SYSTEM } from "@/lib/llm/prompts/intent-analysis";
import { INTENT_UPDATE_SYSTEM } from "@/lib/llm/prompts/intent-update";

/*
 * UX-4 FRONTIER REGISTRATION INTEGRITY — deterministic gold regressions.
 *
 * The dominant UX-3 residual: a user-owned unresolved fork is visible in the
 * model's own output (theory prose, gap lines, competing directions) but
 * never becomes a DecisionCandidate — so stopClass, soft stop, question
 * binding and decision commit never see it. The mechanism under test is the
 * transient fork-routing ledger (forkAssessment): the model records, per
 * identified fork, which Ask-Policy route it took; the engine verifies
 * ledger↔frontier mapping completeness and repairs mismatches through the
 * existing structured-output ladders.
 *
 * Phase 6 gold cases below encode the observed evasion classes (A–E);
 * Phase 7 negative controls prove registration completeness does not become
 * "enumerate every possible decision" and clear inputs stay quiet.
 *
 * Honest scope boundary (pinned, not accidental): the engine guard verifies
 * MAPPING, not semantics. A ledger that misroutes a genuinely user-owned
 * fork as "inferred" with a glib because-line passes the guard — that
 * classification stays with the Safe-Default Test in the prompt. The guard
 * can never hard-fail a session: callers accept the final attempt.
 */

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function resultWith(
  frontier: unknown[],
  forkAssessment: unknown,
): Record<string, unknown> {
  return {
    intent: {},
    understanding: { workingTheory: "Scripted theory.", decisionFrontier: frontier },
    gaps: { sufficientlyClear: false, remainingGaps: [] },
    ...(forkAssessment === undefined ? {} : { forkAssessment }),
  };
}

const REGISTER_CANDIDATE = {
  id: "register",
  decision: "逐字直译 vs 职场润色 — 发给老板的英文用哪个语气档位?",
  whyItMatters: "发给上级的措辞直接影响观感,两个方向的产出都成立。",
  userMustDecideBecause: "Communication intent with materially different outcomes; only the user knows the boss.",
  stopClass: "must-ask",
  competingDirections: ["逐字忠实直译(保留口语的无奈)", "职场润色(得体专业)", "直译正文+附礼貌润色版"],
};

const LATENCY_CANDIDATE = {
  id: "alert-latency",
  decision: "Minutes-level instant push vs hourly/daily digest?",
  whyItMatters: "Changes the infra from a simple cron to always-on monitoring.",
  userMustDecideBecause: "User-visible behavioral threshold; speed is the user's whole point.",
  stopClass: "must-ask",
  competingDirections: ["Instant per-listing ping", "Hourly digest", "Daily digest"],
};

// ---------------------------------------------------------------------------
// Phase 6 gold classes A–E — the observed evasion shapes, as guard rejections
// ---------------------------------------------------------------------------

describe("forkRegistrationProblem — Phase 6 gold registration shapes", () => {
  it("A (C117-class): the register fork is routed to the frontier but no candidate with that id exists", () => {
    // The exact UX-3 shape: the ledger EXPOSES the fork (progress over the
    // silent theory-resolution) but the frontier was never updated to carry it.
    const problem = forkRegistrationProblem(
      resultWith(
        [],
        [{ fork: "语气档位:逐字忠实直译 vs 职场润色", route: "candidate", decisionId: "register" }],
      ),
    );
    expect(problem).not.toBeNull();
    expect(problem).toContain("does not exist in decisionFrontier");
    expect(problem).toContain("register");
    expect(problem).toContain("语气档位");
  });

  it("B (C010-class): latency fork routed to a candidate id the frontier does not hold", () => {
    const problem = forkRegistrationProblem(
      resultWith(
        [
          {
            id: "hosting-runtime",
            decision: "Where should the watcher run?",
            whyItMatters: "Polling + inbox receiving needs a 24/7 host.",
            stopClass: "defaultable",
            competingDirections: ["Local script", "Free hosted cron", "Cheap VPS"],
          },
        ],
        [
          { fork: "alert latency: instant push vs digest", route: "candidate", decisionId: "alert-latency" },
          { fork: "hosting runtime", route: "candidate", decisionId: "hosting-runtime" },
        ],
      ),
    );
    expect(problem).not.toBeNull();
    expect(problem).toContain("alert-latency");
  });

  it("A/B positive: a registered fork with a matching candidate passes", () => {
    expect(
      forkRegistrationProblem(
        resultWith(
          [REGISTER_CANDIDATE, LATENCY_CANDIDATE],
          [
            { fork: "语气档位:直译 vs 润色", route: "candidate", decisionId: "register" },
            { fork: "alert latency: instant vs digest", route: "candidate", decisionId: "alert-latency" },
          ],
        ),
      ),
    ).toBeNull();
  });

  it("coverage: a frontier candidate with no ledger entry is an unassessed registration", () => {
    const problem = forkRegistrationProblem(
      resultWith(
        [REGISTER_CANDIDATE],
        [{ fork: "an unrelated fork", route: "ignored", because: "Would not change the artifact." }],
      ),
    );
    expect(problem).not.toBeNull();
    expect(problem).toContain("no forkAssessment entry");
    expect(problem).toContain("register");
  });

  it("a missing ledger with a non-empty frontier is demanded (the audit must exist)", () => {
    const problem = forkRegistrationProblem(resultWith([REGISTER_CANDIDATE], undefined));
    expect(problem).not.toBeNull();
    expect(problem).toContain("forkAssessment is missing");
  });

  it("a non-candidate route may not name a decisionId (no false registration by routing)", () => {
    const problem = forkRegistrationProblem(
      resultWith(
        [REGISTER_CANDIDATE],
        [
          {
            fork: "语气档位",
            route: "inferred",
            decisionId: "register",
            because: "Professional register is the obvious choice.",
          },
        ],
      ),
    );
    expect(problem).not.toBeNull();
    expect(problem).toContain("only route \"candidate\"");
  });

  it("a non-candidate route without a because-line fails the 'explicitly establish' requirement", () => {
    const problem = forkRegistrationProblem(
      resultWith([], [{ fork: "alert latency", route: "deferred" }]),
    );
    expect(problem).not.toBeNull();
    expect(problem).toContain("without a because-line");
  });

  it("an unknown route value is a repairable conformance defect, never silently a non-candidate", () => {
    const problem = forkRegistrationProblem(
      resultWith([], [{ fork: "register fork", route: "user-preferred" }]),
    );
    expect(problem).not.toBeNull();
    expect(problem).toContain("route must be one of");
  });
});

// ---------------------------------------------------------------------------
// Phase 7 negative controls — registration completeness ≠ questionnaire
// ---------------------------------------------------------------------------

describe("forkRegistrationProblem — Phase 7 negative controls", () => {
  it("clear input (C001-class): empty frontier + empty ledger passes quietly", () => {
    expect(forkRegistrationProblem(resultWith([], []))).toBeNull();
  });

  it("clear input without a ledger at all passes when the frontier is empty", () => {
    expect(forkRegistrationProblem(resultWith([], undefined))).toBeNull();
    expect(forkRegistrationProblem({ understanding: { workingTheory: "x", decisionFrontier: [] } })).toBeNull();
  });

  it("implementation trivia routed ignored/deferred with a because-line creates no noise", () => {
    // Phase 7 list: variable naming, spacing, helper names, fallback copy,
    // reversible library internals, retry wording, technical details.
    expect(
      forkRegistrationProblem(
        resultWith(
          [],
          [
            { fork: "internal helper naming", route: "ignored", because: "Purely technical, no user-visible consequence." },
            { fork: "layout spacing scale", route: "deferred", because: "A capable downstream agent decides it; reversible." },
            { fork: "retry toast wording", route: "ignored", because: "Low-impact copy." },
            { fork: "which CSV parser library", route: "retrieved", because: "Objective fact; reversible library internals." },
          ],
        ),
      ),
    ).toBeNull();
  });

  it("Ask-Policy vocabulary variants normalize (ASK → candidate, RETRIEVE → retrieved)", () => {
    expect(
      forkRegistrationProblem(
        resultWith(
          [REGISTER_CANDIDATE],
          [
            { fork: "语气档位", route: "ASK", decisionId: "register" },
            { fork: "boss's English level", route: "RETRIEVE", because: "Objective fact." },
          ],
        ),
      ),
    ).toBeNull();
  });

  it("malformed / absent fields never fire (the guard can only reject concrete inconsistencies)", () => {
    expect(forkRegistrationProblem(null)).toBeNull();
    expect(forkRegistrationProblem(undefined)).toBeNull();
    expect(forkRegistrationProblem({})).toBeNull();
    expect(forkRegistrationProblem({ understanding: null, forkAssessment: null })).toBeNull();
    expect(
      forkRegistrationProblem({
        understanding: { workingTheory: 42, decisionFrontier: "nope" },
        forkAssessment: "nope",
      }),
    ).toBeNull();
    expect(
      forkRegistrationProblem(
        resultWith([], [{ fork: 42, route: null, decisionId: 7, because: false }]),
      ),
    ).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Honest limit — pinned as a documented decision, not an accident
// ---------------------------------------------------------------------------

describe("forkRegistrationProblem — documented honest limits", () => {
  it("a ledger that misroutes a user-owned fork as inferred with a glib because-line passes the guard", () => {
    // The C117 UX-3 evasion, ledger-shaped: the fork is EXPOSED (strictly
    // more than the silent theory-resolution) but misrouted. Semantic
    // user-ownedness stays with the Safe-Default Test in the prompt — the
    // engine cannot verify it, and must not pretend to.
    expect(
      forkRegistrationProblem(
        resultWith(
          [],
          [
            {
              fork: "语气档位:逐字直译 vs 职场润色",
              route: "inferred",
              because: "A professional register is the standard choice for addressing a boss.",
            },
          ],
        ),
      ),
    ).toBeNull();
  });

  it("two forks routed to one candidate id are not rejected (granularity stays a prompt rule)", () => {
    expect(
      forkRegistrationProblem(
        resultWith(
          [
            {
              id: "story-presentation",
              decision: "Story presentation and use?",
              whyItMatters: "Shapes the reading experience.",
              stopClass: "defaultable",
              competingDirections: ["Text page", "TTS", "With illustrations", "History"],
            },
          ],
          [
            { fork: "illustration or not", route: "candidate", decisionId: "story-presentation" },
            { fork: "presentation form", route: "candidate", decisionId: "story-presentation" },
          ],
        ),
      ),
    ).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Wire contract — the ledger is transient: visible to the guard, dropped by
// normalization, never persisted
// ---------------------------------------------------------------------------

describe("forkAssessment wire contract — transient, never persisted", () => {
  it("survives wire schema parse (the guard reads the parsed result)", () => {
    const parsed = wireAnalysisResultSchema.parse(
      resultWith(
        [REGISTER_CANDIDATE],
        [{ fork: "语气档位", route: "candidate", decisionId: "register", because: "User-owned." }],
      ),
    );
    expect(Array.isArray((parsed as { forkAssessment?: unknown }).forkAssessment)).toBe(true);
    expect((parsed as { forkAssessment: unknown[] }).forkAssessment).toHaveLength(1);
  });

  it("normalizeAnalysisResult drops the ledger — nothing persists it", () => {
    const normalized = normalizeAnalysisResult(
      resultWith(
        [REGISTER_CANDIDATE],
        [{ fork: "语气档位", route: "candidate", decisionId: "register" }],
      ),
    );
    expect(normalized).not.toHaveProperty("forkAssessment");
    expect(normalized.understanding.decisionFrontier).toHaveLength(1);
  });

  it("legacy results without the ledger normalize unchanged", () => {
    const normalized = normalizeAnalysisResult(resultWith([], undefined));
    expect(normalized).not.toHaveProperty("forkAssessment");
    expect(normalized.gaps.sufficientlyClear).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Prompt contracts — the invariant, the granularity rule, and the ledger
// spec are present and composed; the anti-questionnaire language survives
// ---------------------------------------------------------------------------

describe("UX-4 prompt contracts (static)", () => {
  it("the Ask Policy states the registration-before-classification invariant", () => {
    expect(AUQ_ASK_POLICY).toContain("REGISTRATION BEFORE CLASSIFICATION");
    expect(AUQ_ASK_POLICY).toContain("discovery and classification are two different questions");
    expect(AUQ_ASK_POLICY).toContain("Registration is NOT interruption");
    expect(AUQ_ASK_POLICY).toContain("never erase a user-owned fork merely because you can invent a plausible answer");
  });

  it("the Ask Policy states the granularity rule (no bundling, no explosion)", () => {
    expect(AUQ_ASK_POLICY).toContain("ONE INDEPENDENT DECISION PER CANDIDATE");
    expect(AUQ_ASK_POLICY).toContain("never a parking lot for other forks");
    expect(AUQ_ASK_POLICY).toContain("the split test is \"different plausible answers\"");
  });

  it("the Ask Policy defines the fork routing ledger with route vocabulary and trivia exclusion", () => {
    expect(AUQ_ASK_POLICY).toContain("FORK ROUTING LEDGER (forkAssessment)");
    expect(AUQ_ASK_POLICY).toContain("\"candidate\" | \"inferred\" | \"retrieved\" | \"deferred\" | \"ignored\"");
    expect(AUQ_ASK_POLICY).toContain("Every decisionFrontier candidate must appear in forkAssessment");
    expect(AUQ_ASK_POLICY).toContain("Never \"a plausible answer exists\"");
    expect(AUQ_ASK_POLICY).toContain("variable or helper naming");
    expect(AUQ_ASK_POLICY).toContain("an audit trail only");
  });

  it("analysis and update compose the policy and reference the ledger from the frontier bullet", () => {
    for (const system of [INTENT_ANALYSIS_SYSTEM, INTENT_UPDATE_SYSTEM]) {
      expect(system).toContain(AUQ_ASK_POLICY);
      expect(system).toContain("REGISTRATION BEFORE CLASSIFICATION");
      expect(system).toContain("forkAssessment");
      expect(system).toContain("an erased decision");
    }
  });

  it("the anti-questionnaire negative-control language survives UX-4", () => {
    expect(AUQ_ASK_POLICY).toContain("Unknown ≠ Ask");
    expect(AUQ_ASK_POLICY).toContain("ordinary implementation details");
    expect(AUQ_ASK_POLICY).toContain("low-impact aesthetic or formatting details");
    expect(AUQ_ASK_POLICY).toContain("never pre-plan a questionnaire");
  });

  it("the UX-3 conflict calibration survives UX-4 (authority + conflict invariants intact)", () => {
    expect(AUQ_ASK_POLICY).toContain("THE SAFE-DEFAULT TEST");
    expect(AUQ_ASK_POLICY).toContain("USER-OWNED DECISIONS");
    expect(AUQ_ASK_POLICY).toContain("CONFLICTS ARE REGISTERED, NEVER DISSOLVED");
    expect(AUQ_ASK_POLICY).toContain("conflictWithConfirmed");
  });
});
