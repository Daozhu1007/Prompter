import { ARTIFACT_SCHEMA_VERSION } from "../constants";
import { fallbackObjective } from "../compiler/reconcile";
import { buildSourceRefs } from "../sources/refs";
import { emptyIntent } from "../schemas";
import type { OperationKind, OperationPayload, OperationResultMap } from "../types";
import type { FetchSourceResult, SourceFetcher } from "../sources/fetcher";

/*
 * Operation-level mock provider: implements the same four operations as the
 * real LLM path (with the same validation/normalization applied by callers)
 * but without any network access. It exists so the full clarification loop,
 * the UI, and the end-to-end flow can be exercised and tested without an API
 * key. It is clearly labeled "Mock (offline)" in the provider settings —
 * it is a development/testing aid, not a product feature.
 *
 * Intent Core vNext deliberately keeps this mock semantic-neutral: it never
 * guesses a domain from keywords or treats input length as understanding. It
 * runs one generic, deterministic high-value direction decision and then
 * compiles, which exercises the real evidence/understanding contracts without
 * pretending an offline script can reproduce model reasoning.
 */

const MOCK_DECISION = {
  id: "mock-primary-direction",
  decision: "Choose the outcome direction that should anchor the task",
  whyItMatters: "A different direction changes whether the agent should execute immediately, investigate first, or stage the work.",
  competingDirections: [
    "Produce the smallest useful result now",
    "Investigate and compare directions before execution",
    "Create a phased plan with an initial deliverable",
  ],
} as const;

const MOCK_RESHUFFLED_DIRECTIONS = [
  "Optimize for the fastest real-world validation",
  "Optimize for the strongest evidence before acting",
  "Optimize for flexibility as the task evolves",
] as const;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Scripted source fetcher for the mock provider (v0.5): deterministic, no
 * network. Any url whose label contains "dead" (or that is not a valid
 * http/https URL) fails, everything else yields canned README-ish text — so
 * the GUI can exercise both the ok and the failed SourceRef paths.
 */
export const mockFetchSource: SourceFetcher = async (url: string): Promise<FetchSourceResult> => {
  await sleep(120);
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false, reason: "Only http(s) links can be read." };
    }
  } catch {
    return { ok: false, reason: "The link is not a valid URL." };
  }
  if (/dead|broken|fail/i.test(url)) {
    return { ok: false, reason: "Mock fetch: the scripted upstream is unreachable." };
  }
  return {
    ok: true,
    text:
      `Mock fetched content for ${url}.\n` +
      "Overview: this scripted source describes the project's purpose, main features, and setup steps. " +
      "It mentions a goal, a couple of constraints, and pointers to the documentation.",
    finalUrl: url,
  };
};

function concise(text: string, max = 240): string {
  const trimmed = text.trim().replace(/\s+/g, " ");
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max).trimEnd()}…`;
}

/**
 * v0.9 scripted research decision: an idea containing "[research]" requests
 * web research; the queries are the ";"/newline-separated segments after the
 * marker (at most two survive the schema cap — the layer's alpha limit). Any
 * other idea keeps the offline never-research behavior.
 */
function mockResearchNeed(idea: string): {
  needed: boolean;
  reason: string | null;
  queries: string[];
  freshness: "current" | "recent" | "stable" | null;
} {
  const marker = idea.indexOf("[research]");
  if (marker === -1) {
    return {
      needed: false,
      reason: "Mock provider — web search is not simulated offline.",
      queries: [],
      freshness: null,
    };
  }
  const queries = idea
    .slice(marker + "[research]".length)
    .split(/[;\n]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .slice(0, 2);
  return {
    needed: true,
    reason: "Scripted mock request — the idea asked for current information.",
    queries,
    freshness: "current",
  };
}

export async function runMockOperation<K extends OperationKind>(
  operation: K,
  payload: OperationPayload[K],
): Promise<OperationResultMap[K]> {
  // Small delay so async UI states are actually visible during manual testing.
  await sleep(350);

  switch (operation) {
    case "analyzeIdea": {
      const { idea, images, sources } = payload as OperationPayload["analyzeIdea"];
      const intent = emptyIntent();
      // Preserve the user's evidence rather than pretending an offline keyword
      // parser can identify domain-specific normative fields.
      intent.goal = idea.trim();
      intent.unresolvedQuestions = [];
      const understanding = {
        workingTheory: `Mock provisional understanding: the user wants an execution-capable result for “${concise(idea)}”.`,
        decisionFrontier: [{ ...MOCK_DECISION, competingDirections: [...MOCK_DECISION.competingDirections] }],
      };

      // v0.5 scripted provenance: every url source gets a note from its
      // scripted fetch outcome; every image source gets the scripted vision
      // note. buildSourceRefs applies the same never-invent rules as the
      // real path (failed sources keep the failure reason verbatim).
      const sourceNotes = (sources ?? []).map((source) => {
        if (source.kind === "image") {
          const count = images?.length ?? 0;
          return {
            id: source.id,
            note: `Mock observed ${count} image(s); this is "${source.label}".`,
          };
        }
        return {
          id: source.id,
          note: source.failure
            ? source.failure
            : `Mock: reviewed the fetched content of ${source.label} — key points recorded as cited background.`,
        };
      });
      const sourceRefs = buildSourceRefs(sources, images, sourceNotes);

      return {
        intent,
        understanding,
        gaps: {
          sufficientlyClear: false,
          remainingGaps: [MOCK_DECISION.decision],
          remainingCriticalDimensions: ["goal"],
          completeness: 0.5,
          rationale: "Mock: one generic direction decision remains; no domain understanding is simulated offline.",
        },
        // v0.8: the offline mock never requests research on its own (a real
        // researchNeed would make an offline provider attempt live network
        // search) — the research pass stays a real-provider feature.
        // v0.9 scripted exception: an idea containing the literal "[research]"
        // marker asks for research, with the queries spelled out after the
        // marker ("[research] query one; query two"). The mock still performs
        // no search itself — the Prompter-owned search layer runs (or fails,
        // non-fatally) exactly as it would for a real provider, which is what
        // makes the marker a usable visual-acceptance fixture for the
        // research receipt.
        researchNeed: mockResearchNeed(idea),
        ...(sourceRefs.length > 0 ? { sources: sourceRefs } : {}),
      } as unknown as OperationResultMap[K];
    }

    case "generateQuestion": {
      const input = payload as OperationPayload["generateQuestion"];
      const candidate = input.understanding?.decisionFrontier[0] ?? {
        ...MOCK_DECISION,
        competingDirections: [...MOCK_DECISION.competingDirections],
      };
      const directions = input.reshuffle
        ? [...MOCK_RESHUFFLED_DIRECTIONS]
        : candidate.competingDirections;
      const suffix = input.reshuffle ? "alt" : "std";
      const question = {
        id: `mock-q-${candidate.id}-${suffix}`,
        question: "Which direction should anchor the outcome?",
        options: directions.map((direction, index) => ({
          id: `mock-opt-${candidate.id}-${suffix}-${index + 1}`,
          label: concise(direction, 56),
          description: `Use this as the governing direction: ${direction}.`,
        })),
        recommendedOptionId: `mock-opt-${candidate.id}-${suffix}-1`,
        addressesGap: candidate.decision,
        addressesDecision: candidate.id,
      };
      return { question } as OperationResultMap[K];
    }

    case "updateIntent": {
      const input = payload as OperationPayload["updateIntent"];
      const intent = structuredClone(input.intent);
      const answerText =
        input.answer.kind === "option"
          ? (input.answer.optionLabel ?? input.answer.text)
          : input.answer.text;
      intent.decisions.push(`Outcome direction: ${answerText} — chosen by user.`);
      const resolvedId = input.question.addressesDecision;
      const previousFrontier = input.understanding?.decisionFrontier ?? [];
      const decisionFrontier = resolvedId
        ? previousFrontier.filter((candidate) => candidate.id !== resolvedId)
        : [];
      const understanding = {
        workingTheory: `${input.understanding?.workingTheory ?? `The task is based on “${concise(input.originalIdea)}”.`} The user chose “${concise(answerText, 120)}” as the outcome direction.`,
        decisionFrontier,
      };
      return {
        intent,
        understanding,
        gaps: {
          sufficientlyClear: decisionFrontier.length === 0,
          remainingGaps: decisionFrontier.map((candidate) => candidate.decision),
          remainingCriticalDimensions: decisionFrontier.length > 0 ? ["goal"] : [],
          completeness: decisionFrontier.length > 0 ? 0.5 : 1,
          rationale: "Mock: recomputed from the deterministic decision frontier.",
        },
      } as OperationResultMap[K];
    }

    case "compileArtifact": {
      const { intent, originalIdea, understanding } = payload as OperationPayload["compileArtifact"];
      const context = [intent.context, intent.environment].filter(Boolean).join(" — ");
      const objective = intent.goal ?? fallbackObjective(originalIdea);
      const artifact = {
        schemaVersion: ARTIFACT_SCHEMA_VERSION,
        objective,
        context,
        requirements: intent.requirements,
        constraints: intent.constraints,
        acceptanceCriteria: intent.acceptanceCriteria,
        deliverables: [`An execution-ready result that advances: ${concise(objective, 160)}`],
        decisions: intent.decisions,
        prompterInterpretation:
          understanding?.workingTheory ??
          `Mock provisional interpretation: turn “${concise(objective)}” into a concrete, verifiable result.`,
        executionStrategy: [
          `Re-read the original evidence for “${concise(objective, 120)}” and map every explicit commitment to the work before acting.`,
          "Execute the smallest coherent slice that advances the chosen outcome direction, leaving unconfirmed implementation choices to the downstream agent.",
          "Verify the result against every user-established requirement and decision, and report unresolved high-impact choices without inventing requirements.",
        ],
        expertDefaults: [],
        unresolvedItems: [
          ...intent.unresolvedQuestions,
          ...(understanding?.decisionFrontier.map((candidate) => candidate.decision) ?? []),
        ],
      };
      return { artifact } as unknown as OperationResultMap[K];
    }

    case "testConnection": {
      return { message: "Mock provider is active — no network call was made." } as OperationResultMap[K];
    }
  }
}
