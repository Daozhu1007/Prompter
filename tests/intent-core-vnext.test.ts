import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { IntentInspector } from "@/components/IntentInspector";
import { reconcileArtifact } from "@/lib/compiler/reconcile";
import { renderArtifact } from "@/lib/compiler/render";
import {
  decideNextAfterUnderstanding,
  decideNextAfterUpdate,
  understandingHasDelta,
} from "@/lib/engine/reducer";
import { buildCompilationPrompt } from "@/lib/llm/prompts/compilation";
import {
  QUESTION_GENERATION_SYSTEM,
  buildQuestionGenerationPrompt,
} from "@/lib/llm/prompts/question-generation";
import {
  INTENT_UPDATE_SYSTEM,
  buildIntentUpdatePrompt,
} from "@/lib/llm/prompts/intent-update";
import {
  compileArtifactPayloadSchema,
  emptyIntent,
  generateQuestionPayloadSchema,
  normalizeAnalysisResult,
  sessionSchema,
  updateIntentPayloadSchema,
} from "@/lib/schemas";
import type {
  AgentReadyArtifact,
  AnswerRecord,
  GapAssessment,
  UnderstandingState,
} from "@/lib/schemas";

const openGaps: GapAssessment = {
  sufficientlyClear: false,
  remainingGaps: ["Which outcome matters most?"],
  remainingCriticalDimensions: ["goal"],
  completeness: 0.2,
};

const studyUnderstanding: UnderstandingState = {
  workingTheory:
    "The user wants better study outcomes, but the underlying failure could be planning, comprehension, or material retrieval.",
  decisionFrontier: [
    {
      id: "study-failure",
      decision: "Which study failure should the first solution address?",
      whyItMatters: "Each direction produces a materially different product and validation plan.",
      competingDirections: [
        "Choose and follow the next study action",
        "Understand and practise difficult material",
        "Organize and retrieve study material",
      ],
    },
  ],
};

const history: AnswerRecord[] = [
  {
    questionId: "q-audience",
    questionText: "Who needs to use this without help?",
    answer: {
      kind: "option",
      text: "Non-technical operators — They should succeed without learning agent concepts.",
      optionLabel: "Non-technical operators",
      optionDescription: "They should succeed without learning agent concepts.",
    },
    answeredAt: "2026-09-04T00:00:00.000Z",
  },
];

describe("Intent Core vNext — full evidence and decision-first clarification", () => {
  it("Case A keeps the vague original evidence and asks from the decision frontier", () => {
    const input = generateQuestionPayloadSchema.parse({
      originalIdea: "I want something that helps me study better.",
      intent: { ...emptyIntent(), goal: "Improve how I study" },
      understanding: studyUnderstanding,
      gaps: openGaps,
      history: [],
      reshuffle: false,
    });
    const prompt = buildQuestionGenerationPrompt(input);

    expect(decideNextAfterUnderstanding(studyUnderstanding, { sufficientlyClear: true, remainingGaps: [] }, 0)).toBe(
      "ask",
    );
    expect(prompt).toContain("I want something that helps me study better.");
    expect(prompt).toContain("study-failure");
    expect(prompt).toContain("planning, comprehension, or material retrieval");
    expect(QUESTION_GENERATION_SYSTEM).toContain("decisionFrontier");
    expect(QUESTION_GENERATION_SYSTEM).toContain("Do not traverse missing fields");
  });

  it("passes the rejected question during reshuffle instead of a bare boolean", () => {
    const input = generateQuestionPayloadSchema.parse({
      originalIdea: "I want something that helps me study better.",
      intent: { ...emptyIntent(), goal: "Improve how I study" },
      understanding: studyUnderstanding,
      gaps: openGaps,
      history,
      reshuffle: true,
      currentQuestion: {
        id: "q-study-failure",
        question: "Which study failure should this solve?",
        addressesDecision: "study-failure",
        options: [
          { id: "plan", label: "Plan the next action" },
          { id: "learn", label: "Explain hard concepts" },
        ],
      },
    });
    const prompt = buildQuestionGenerationPrompt(input);

    expect(prompt).toContain("Current rejected question/options");
    expect(prompt).toContain("Plan the next action");
    expect(prompt).toContain(history[0].answer.text);
  });

  it("Case B keeps latent motivation in provisional understanding, not normative intent", () => {
    const originalIdea =
      "我爸做会计，经常需要批量重命名文档，但他不会用 AI Agent。我想搞个东西让他这种人也能用 AI 完成这种任务。";
    const result = normalizeAnalysisResult({
      intent: {
        goal: "让不会使用 AI Agent 的会计人员完成批量文档重命名",
        context: "用户以父亲的会计工作为首个真实场景",
      },
      understanding: {
        workingTheory:
          "核心问题可能是降低非技术用户把自然语言意图转换成可检查、可执行的 AI 文件操作的门槛，而不仅是批量重命名工具。",
        decisionFrontier: [
          {
            id: "product-boundary",
            decision: "第一版应验证通用委托交互还是专用重命名工作流？",
            whyItMatters: "这会改变产品边界、信任设计和验证对象。",
            competingDirections: ["通用文件任务引导层", "专用批量重命名器", "需确认的自然语言 Agent"],
          },
        ],
      },
      gaps: openGaps,
    });

    expect(result.understanding.workingTheory).toContain("降低非技术用户");
    expect(result.intent.requirements.join(" ")).not.toContain("核心问题可能");
    expect(result.intent.decisions).toEqual([]);

    const input = updateIntentPayloadSchema.parse({
      originalIdea,
      intent: result.intent,
      understanding: result.understanding,
      gaps: result.gaps,
      history,
      question: {
        id: "q-boundary",
        question: "第一版应验证哪条方向？",
        addressesDecision: "product-boundary",
        options: [
          { id: "general", label: "通用引导层" },
          { id: "rename", label: "专用重命名器" },
        ],
      },
      answer: { kind: "custom", text: "先验证受控的自然语言 Agent，但所有文件操作都要预览确认" },
    });
    const prompt = buildIntentUpdatePrompt(input);

    expect(prompt).toContain(originalIdea);
    expect(prompt).toContain(history[0].questionText);
    expect(prompt).toContain(history[0].answer.text);
    expect(prompt).toContain(result.understanding.workingTheory);
    expect(prompt).toContain("所有文件操作都要预览确认");
    expect(INTENT_UPDATE_SYSTEM).toContain("overturn the prior theory");
  });
});

describe("Intent Core vNext — revisable understanding and termination", () => {
  it("compiles with an empty frontier even when ordinary gaps remain", () => {
    const ready: UnderstandingState = {
      workingTheory: "The detailed request already establishes the task, boundaries, method, and verification.",
      decisionFrontier: [],
    };
    expect(decideNextAfterUnderstanding(ready, openGaps, 0)).toBe("compile");
  });

  it("counts a changed theory/frontier as progress when normative intent is unchanged", () => {
    const revised: UnderstandingState = {
      workingTheory:
        "The user is validating a safe delegation interface for non-technical operators, with renaming as the first proving ground.",
      decisionFrontier: [
        {
          id: "delegation-model",
          decision: "How much agency should the first workflow expose?",
          whyItMatters: "It changes the trust and confirmation model.",
          competingDirections: ["Preview every operation", "Approve a bounded batch"],
        },
      ],
    };
    const sameIntent = { ...emptyIntent(), goal: "Help a non-technical user rename files" };

    expect(understandingHasDelta(studyUnderstanding, revised)).toBe(true);
    expect(
      decideNextAfterUpdate({
        intentBefore: sameIntent,
        intentAfter: sameIntent,
        understandingBefore: studyUnderstanding,
        understandingAfter: revised,
        gaps: openGaps,
        answeredCount: 2,
        cap: 12,
        noDeltaStreak: 1,
      }),
    ).toEqual({ decision: "ask", noDeltaStreak: 0, notice: null });
  });
});

describe("Intent Core vNext — compilation lift and provenance", () => {
  it("Case C compiles complete evidence into a distinct interpretation and execution method", () => {
    const originalIdea =
      "Audit the current intent pipeline, cite conclusions to code, preserve peripheral systems, make the smallest compatible change, then typecheck, test, and build.";
    const understanding: UnderstandingState = {
      workingTheory:
        "This is a diagnostic-first, evidence-bound core refactor that optimizes semantic continuity while minimizing blast radius.",
      decisionFrontier: [],
    };
    const intent = {
      ...emptyIntent(),
      goal: "Audit and minimally repair the intent pipeline",
      requirements: ["Cite conclusions to code", "Typecheck, test, and build"],
      constraints: ["Preserve peripheral systems", "Make the smallest compatible change"],
    };
    const artifact: AgentReadyArtifact = {
      schemaVersion: "3",
      objective: "Audit and minimally repair the intent pipeline",
      context: "",
      requirements: [...intent.requirements],
      constraints: [...intent.constraints],
      acceptanceCriteria: ["Typecheck, test, and build all succeed"],
      deliverables: ["A minimal compatible patch and evidence-backed findings"],
      decisions: [],
      prompterInterpretation: "A compiler-authored interpretation that reconcile must replace.",
      executionStrategy: [
        "Reconstruct the real information flow and identify the exact transition where evidence becomes lossy.",
        "Classify each failure as prompt, schema, memory, termination, or compiler behavior and support it with code evidence.",
        "Add regression fixtures before the smallest additive change, then verify semantic state and provenance separately.",
      ],
      expertDefaults: [],
      unresolvedItems: [],
    };
    const reconciled = reconcileArtifact(artifact, intent, originalIdea, understanding, []);
    const markdown = renderArtifact(reconciled);

    expect(reconciled.prompterInterpretation).toBe(understanding.workingTheory);
    expect(reconciled.executionStrategy).toHaveLength(3);
    expect(markdown).toContain("## Working Understanding (Prompter interpretation)");
    expect(markdown).toContain("## Recommended Execution Strategy (Prompter recommendation)");
    expect(markdown).toContain("exact transition where evidence becomes lossy");
    expect(originalIdea).not.toContain(reconciled.executionStrategy[0]);

    const confirmedStart = markdown.indexOf("## Requirements (user-confirmed)");
    const strategyStart = markdown.indexOf("## Recommended Execution Strategy");
    const confirmedSlice = markdown.slice(confirmedStart, strategyStart);
    expect(confirmedSlice).not.toContain("Classify each failure");
  });

  it("passes original input, full history, and understanding to compilation", () => {
    const input = compileArtifactPayloadSchema.parse({
      intent: { ...emptyIntent(), goal: "Safely delegate file operations" },
      understanding: studyUnderstanding,
      history,
      gaps: openGaps,
      originalIdea: "Help my non-technical parent use an AI agent for file work.",
    });
    const prompt = buildCompilationPrompt(input);

    expect(prompt).toContain("Help my non-technical parent");
    expect(prompt).toContain(history[0].questionText);
    expect(prompt).toContain(history[0].answer.text);
    expect(prompt).toContain(studyUnderstanding.workingTheory);
  });
});

describe("Intent Core vNext — backward compatibility and Inspector", () => {
  it("loads an old session and old artifact with safe vNext defaults", () => {
    const parsed = sessionSchema.parse({
      phase: "done",
      attempt: 4,
      originalIdea: "An old persisted idea",
      intent: { ...emptyIntent(), goal: "Old goal" },
      currentQuestion: null,
      pendingAnswer: null,
      history: [],
      gapAssessment: { sufficientlyClear: true, remainingGaps: [] },
      artifact: {
        schemaVersion: "2",
        objective: "Old artifact",
        context: "",
        requirements: [],
        constraints: [],
        acceptanceCriteria: [],
        deliverables: [],
        decisions: [],
        expertDefaults: [],
        unresolvedItems: [],
      },
      artifactMarkdown: "# Old artifact\n",
      reshuffleCount: 0,
      error: null,
    });

    expect(parsed.understanding).toBeNull();
    expect(parsed.artifact?.prompterInterpretation).toBe("");
    expect(parsed.artifact?.executionStrategy).toEqual([]);
  });

  it("shows a concise provisional understanding and only the top decision", () => {
    const secondDecision = {
      id: "secondary",
      decision: "A lower-priority decision that should stay out of the summary",
      whyItMatters: "It matters later.",
      competingDirections: ["One", "Two"],
    };
    const html = renderToStaticMarkup(
      createElement(IntentInspector, {
        intent: { ...emptyIntent(), goal: "Improve studying" },
        understanding: {
          ...studyUnderstanding,
          decisionFrontier: [...studyUnderstanding.decisionFrontier, secondDecision],
        },
      }),
    );

    expect(html).toContain("Prompter&#x27;s current understanding");
    expect(html).toContain("Provisional");
    expect(html).toContain(studyUnderstanding.workingTheory);
    expect(html).toContain(studyUnderstanding.decisionFrontier[0].decision);
    expect(html).not.toContain(secondDecision.decision);
  });
});

