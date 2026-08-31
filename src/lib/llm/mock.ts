import { ARTIFACT_SCHEMA_VERSION } from "../constants";
import { emptyIntent } from "../schemas";
import type { OperationKind, OperationPayload, OperationResultMap } from "../types";

/*
 * Operation-level mock provider: implements the same four operations as the
 * real LLM path (with the same validation/normalization applied by callers)
 * but without any network access. It exists so the full clarification loop,
 * the UI, and the end-to-end flow can be exercised and tested without an API
 * key. It is clearly labeled "Mock (offline)" in the provider settings —
 * it is a development/testing aid, not a product feature.
 */

const GAP_LIBRARY = [
  {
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
] as const;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function firstSentence(idea: string): string {
  const match = idea.match(/^[^.!?]*[.!?]/);
  return (match ? match[0] : idea).trim();
}

export async function runMockOperation<K extends OperationKind>(
  operation: K,
  payload: OperationPayload[K],
): Promise<OperationResultMap[K]> {
  // Small delay so async UI states are actually visible during manual testing.
  await sleep(350);

  switch (operation) {
    case "analyzeIdea": {
      const { idea } = payload as OperationPayload["analyzeIdea"];
      const intent = emptyIntent();
      intent.goal = firstSentence(idea.trim()) || idea.trim();
      intent.unresolvedQuestions = GAP_LIBRARY.map((entry) => entry.gap);
      const sufficientlyClear = idea.trim().split(/\s+/).length >= 50;
      return {
        intent,
        gaps: {
          sufficientlyClear,
          remainingGaps: sufficientlyClear ? [] : intent.unresolvedQuestions.slice(),
          rationale: sufficientlyClear
            ? "Mock: the idea is detailed enough to compile."
            : "Mock: several high-impact unknowns remain.",
        },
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
      return {
        intent,
        gaps: {
          sufficientlyClear: remainingGaps.length === 0,
          remainingGaps,
          rationale: "Mock: recomputed from remaining unresolved questions.",
        },
      } as OperationResultMap[K];
    }

    case "compileArtifact": {
      const { intent } = payload as OperationPayload["compileArtifact"];
      const context = [intent.context, intent.environment].filter(Boolean).join(" — ");
      const artifact = {
        schemaVersion: ARTIFACT_SCHEMA_VERSION,
        objective: intent.goal ?? "Unspecified objective",
        context: context || "Not provided.",
        requirements: [...intent.requirements, ...intent.preferences],
        constraints: intent.constraints,
        acceptanceCriteria:
          intent.acceptanceCriteria.length > 0
            ? intent.acceptanceCriteria
            : ["The delivered result satisfies every stated requirement and decision."],
        deliverables: ["A working implementation addressing the objective"],
        decisions: intent.decisions,
        assumptions: ["Mock compile: implementation details are left to the executing agent."],
        unresolvedItems: [...intent.unresolvedQuestions],
      };
      return { artifact } as OperationResultMap[K];
    }

    case "testConnection": {
      return { message: "Mock provider is active — no network call was made." } as OperationResultMap[K];
    }
  }
}
