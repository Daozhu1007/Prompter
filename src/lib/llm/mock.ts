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
 * The gap library covers 7 critical dimensions so a full mock loop can
 * legitimately exceed the old 5-question habit and exercise the new
 * completeness-driven termination (D2) end to end.
 */

const GAP_LIBRARY = [
  {
    dimension: "goal",
    gap: "Primary objective orientation",
    question: "What is the main thing this should help you accomplish?",
    options: [
      { label: "Organize and structure", description: "Focus on collecting and categorizing existing material." },
      { label: "Faster retrieval", description: "Focus on quickly finding what you already have." },
      { label: "Deeper understanding", description: "Focus on summarizing and explaining the content." },
    ],
    alt: [
      { label: "Automate the busywork", description: "Recurring upkeep should happen without manual effort." },
      { label: "Collaborate with others", description: "Several people should work with the same material." },
      { label: "Track progress over time", description: "The tool should remember status and history." },
    ],
  },
  {
    dimension: "audience-environment",
    gap: "Target platform",
    question: "Where should this primarily live and run?",
    options: [
      { label: "Web app", description: "Runs in the browser, usable from any device." },
      { label: "Local CLI tool", description: "Runs in the terminal next to your files." },
      { label: "Desktop app", description: "A standalone installed application." },
    ],
    alt: [
      { label: "Browser extension", description: "Lives where the material already is: the browser." },
      { label: "Mobile app", description: "Always with you, on the phone." },
      { label: "No preference", description: "Let the executing agent choose the most practical form." },
    ],
  },
  {
    dimension: "key-behaviors",
    gap: "Data persistence",
    question: "Should the data survive across sessions and restarts?",
    options: [
      { label: "Persistent storage", description: "Everything is saved and still there next time." },
      { label: "Session-only", description: "Nothing is kept after the app is closed." },
      { label: "Local files", description: "Data lives in plain files the user controls." },
    ],
    alt: [
      { label: "Cloud sync", description: "Data follows the user across devices." },
      { label: "Persistent, with export", description: "Saved locally, plus a manual backup/export option." },
      { label: "Not important", description: "Whichever is simplest to build." },
    ],
  },
  {
    dimension: "integrations",
    gap: "Integrations with existing tools",
    question: "Which existing tools or files must this work with?",
    options: [
      { label: "Plain files and folders", description: "Reads and writes ordinary local files." },
      { label: "A specific service", description: "Must connect to one named external service." },
      { label: "None — standalone", description: "No external integrations required." },
    ],
    alt: [
      { label: "Browser bookmarks", description: "Works with what the browser already saved." },
      { label: "Import existing exports", description: "Accepts CSV/JSON exports from other tools." },
      { label: "Decide later", description: "Leave integrations unspecified for now." },
    ],
  },
  {
    dimension: "scope",
    gap: "Scope of the first version",
    question: "How much should the first version cover?",
    options: [
      { label: "Minimal core", description: "One focused workflow, polished end to end." },
      { label: "Full feature set", description: "Everything described, even if rougher around the edges." },
      { label: "Core plus one extra", description: "The main workflow plus the single most-wanted extra." },
    ],
    alt: [
      { label: "Prototype only", description: "A throwaway sketch to validate the idea first." },
      { label: "Foundation first", description: "Infrastructure and structure before visible features." },
      { label: "You decide", description: "Let the executing agent pick a sensible scope." },
    ],
  },
  {
    dimension: "constraints",
    gap: "Hard constraints and boundaries",
    question: "Are there hard constraints the result must respect?",
    options: [
      { label: "Offline and local", description: "No network access, no external accounts." },
      { label: "Free of paid services", description: "Only free tools and services may be used." },
      { label: "No hard constraints", description: "Anything goes as long as it works." },
    ],
    alt: [
      { label: "Privacy first", description: "No data ever leaves the user's device." },
      { label: "Must stay simple", description: "No configuration, no setup steps for the user." },
      { label: "Team-ready", description: "Several people must be able to use it together." },
    ],
  },
  {
    dimension: "acceptance-criteria",
    gap: "How success is measured",
    question: "What outcome would make this a success for you?",
    options: [
      { label: "It just works", description: "The main workflow completes without errors." },
      { label: "Saves real time", description: "The old way took minutes; the new way takes seconds." },
      { label: "Enjoyable to use", description: "It feels clean and pleasant, not just functional." },
    ],
    alt: [
      { label: "Nothing breaks", description: "Edge cases handled, no data ever lost." },
      { label: "Others can use it", description: "A stranger succeeds without explanation." },
      { label: "You decide", description: "Let the executing agent define reasonable criteria." },
    ],
  },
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

function firstSentence(idea: string): string {
  const match = idea.match(/^[^.!?]*[.!?]/);
  return (match ? match[0] : idea).trim();
}

function dimensionsFor(gaps: readonly string[]): string[] {
  const out: string[] = [];
  for (const gap of gaps) {
    const dimension = (GAP_LIBRARY as readonly { dimension: string; gap: string }[]).find(
      (entry) => entry.gap === gap,
    )?.dimension;
    if (typeof dimension === "string") out.push(dimension);
  }
  return out;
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
      intent.goal = firstSentence(idea.trim()) || idea.trim();
      intent.unresolvedQuestions = GAP_LIBRARY.map((entry) => entry.gap);
      const sufficientlyClear = idea.trim().split(/\s+/).length >= 50;
      if (sufficientlyClear) intent.unresolvedQuestions = [];
      const remainingGaps = sufficientlyClear ? [] : intent.unresolvedQuestions.slice();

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
        gaps: {
          sufficientlyClear,
          remainingGaps,
          remainingCriticalDimensions: dimensionsFor(remainingGaps),
          completeness: sufficientlyClear ? 1 : 0.15,
          rationale: sufficientlyClear
            ? "Mock: the idea is detailed enough to compile."
            : "Mock: several high-impact unknowns remain.",
        },
        ...(sourceRefs.length > 0 ? { sources: sourceRefs } : {}),
      } as OperationResultMap[K];
    }

    case "generateQuestion": {
      const input = payload as OperationPayload["generateQuestion"];
      const index = Math.min(input.askedQuestions.length, GAP_LIBRARY.length - 1);
      const entry = GAP_LIBRARY[index];
      const variant = input.reshuffle && entry.alt ? entry.alt : entry.options;
      const suffix = input.reshuffle ? "alt" : "std";
      const question = {
        id: `mock-q-${index}-${suffix}-${input.askedQuestions.length}`,
        question: entry.question,
        options: variant.map((o, i) => ({
          id: `mock-opt-${index}-${suffix}-${i + 1}`,
          label: o.label,
          description: o.description,
        })),
        recommendedOptionId: `mock-opt-${index}-${suffix}-1`,
        addressesGap: entry.gap,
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
      intent.decisions.push(`Q: ${input.question.question} → ${answerText}`);
      if (input.question.addressesGap) {
        intent.unresolvedQuestions = intent.unresolvedQuestions.filter(
          (gap) => gap !== input.question.addressesGap,
        );
      }
      const remainingGaps = intent.unresolvedQuestions.slice();
      const remainingCriticalDimensions = dimensionsFor(remainingGaps);
      const total = GAP_LIBRARY.length;
      return {
        intent,
        gaps: {
          sufficientlyClear: remainingCriticalDimensions.length === 0,
          remainingGaps,
          remainingCriticalDimensions,
          completeness: (total - remainingGaps.length) / total,
          rationale: "Mock: recomputed from remaining unresolved questions.",
        },
      } as OperationResultMap[K];
    }

    case "compileArtifact": {
      const { intent, originalIdea } = payload as OperationPayload["compileArtifact"];
      const context = [intent.context, intent.environment].filter(Boolean).join(" — ");
      const artifact = {
        schemaVersion: ARTIFACT_SCHEMA_VERSION,
        // D3: fall back to the user's original idea, never a blank placeholder.
        objective: intent.goal ?? fallbackObjective(originalIdea),
        context: context || "No dedicated context was given — the Expert Recommendations below define the operating assumptions.",
        requirements: [...intent.requirements, ...intent.preferences],
        constraints: intent.constraints,
        acceptanceCriteria:
          intent.acceptanceCriteria.length > 0
            ? intent.acceptanceCriteria
            : ["The delivered result satisfies every stated requirement and decision."],
        deliverables: ["A working implementation addressing the objective"],
        decisions: intent.decisions,
        expertDefaults: [
          {
            dimension: "key-behaviors",
            statement: "Leave implementation details (framework, libraries, internal structure) to the executing agent.",
            rationale: "Mock compile: no expert knowledge is available offline — WHAT-not-HOW only.",
          },
        ],
        unresolvedItems: [...intent.unresolvedQuestions],
      };
      return { artifact } as OperationResultMap[K];
    }

    case "testConnection": {
      return { message: "Mock provider is active — no network call was made." } as OperationResultMap[K];
    }
  }
}
