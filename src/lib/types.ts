import type { z } from "zod";
import type {
  analyzeIdeaPayloadSchema,
  compileArtifactPayloadSchema,
  generateQuestionPayloadSchema,
  gapAssessmentSchema,
  intentSchema,
  researchNeedSchema,
  understandingStateSchema,
  operationKindSchema,
  phaseSchema,
  sourceRefSchema,
  searchEvidenceSchema,
  testConnectionPayloadSchema,
  updateIntentPayloadSchema,
  llmConfigSchema,
  agentReadyArtifactSchema,
} from "./schemas";
import { DEFAULT_QUESTION_CAP, UNLIMITED_THERMAL_CEILING } from "./constants";

export { DEFAULT_QUESTION_CAP, UNLIMITED_THERMAL_CEILING };
export type { QuestionCap } from "./constants";

export type Phase = z.infer<typeof phaseSchema>;
export type OperationKind = z.infer<typeof operationKindSchema>;
export type IntentState = z.infer<typeof intentSchema>;
export type UnderstandingState = z.infer<typeof understandingStateSchema>;
export type GapAssessment = z.infer<typeof gapAssessmentSchema>;
export type AgentReadyArtifact = z.infer<typeof agentReadyArtifactSchema>;
export type LlmConfig = z.infer<typeof llmConfigSchema>;
export type SourceRef = z.infer<typeof sourceRefSchema>;
export type ResearchNeed = z.infer<typeof researchNeedSchema>;
export type SearchEvidence = z.infer<typeof searchEvidenceSchema>;

/** Operations of the LLM layer. The mock provider implements the same contract. */
export type OperationPayload = {
  analyzeIdea: z.output<typeof analyzeIdeaPayloadSchema>;
  generateQuestion: z.output<typeof generateQuestionPayloadSchema>;
  updateIntent: z.output<typeof updateIntentPayloadSchema>;
  compileArtifact: z.output<typeof compileArtifactPayloadSchema>;
  testConnection: z.output<typeof testConnectionPayloadSchema>;
};

export type OperationResultMap = {
  analyzeIdea: {
    intent: IntentState;
    understanding: UnderstandingState;
    gaps: GapAssessment;
    sources?: SourceRef[];
    /** v0.8: the model's semantic research decision (null = not requested). */
    researchNeed?: ResearchNeed | null;
  };
  generateQuestion: { question: import("./schemas").ClarificationQuestion };
  updateIntent: { intent: IntentState; understanding: UnderstandingState; gaps: GapAssessment };
  compileArtifact: { artifact: AgentReadyArtifact };
  testConnection: { message: string };
};

export function emptySession(): SessionState {
  return {
    phase: "idle",
    attempt: 0,
    originalIdea: null,
    sources: [],
    intent: null,
    understanding: null,
    researchNeed: null,
    researchStatus: "none",
    researchEvidence: [],
    currentQuestion: null,
    pendingAnswer: null,
    history: [],
    checkpoints: [],
    revisingAnswer: null,
    gapAssessment: null,
    artifact: null,
    artifactMarkdown: null,
    reshuffleCount: 0,
    error: null,
    noDeltaStreak: 0,
    notice: null,
  };
}

export type SessionState = import("./schemas").SessionState;
