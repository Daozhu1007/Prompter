export const INTENT_SCHEMA_VERSION = "1";
export const ARTIFACT_SCHEMA_VERSION = "2";

/**
 * G1 safety cap, not a target: clarification terminates on completeness
 * (decideNextAfterGaps); this only bounds the loop if a model keeps finding
 * critical dimensions forever.
 */
export const MAX_QUESTIONS = 12;

/**
 * Core semantic dimensions of an intent. Every dimension must end up either
 * user-confirmed or covered by an Expert Default in the compiled artifact
 * (D3/G2). Shared by the intent prompts (output vocabulary) and question
 * generation (what to target).
 */
export const CORE_DIMENSIONS = [
  "goal",
  "scope",
  "audience-environment",
  "key-behaviors",
  "edge-cases",
  "acceptance-criteria",
  "integrations",
  "constraints",
] as const;

export type CoreDimension = (typeof CORE_DIMENSIONS)[number];
