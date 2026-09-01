export const INTENT_SCHEMA_VERSION = "1";
export const ARTIFACT_SCHEMA_VERSION = "2";

/**
 * G1 safety cap, not a target: clarification terminates on completeness
 * (decideNextAfterGaps); the cap only bounds the loop if a model keeps finding
 * critical dimensions forever. It is user-configurable (C1) with these
 * presets; "unlimited" removes the count cap entirely (C2) — termination then
 * relies on completeness rules, Done, the stall breaker, and the thermal
 * ceiling below. Any missing or unknown stored value resolves to
 * DEFAULT_QUESTION_CAP.
 */
export const QUESTION_CAP_PRESETS = [5, 8, 12, 20] as const;
export type QuestionCap = (typeof QUESTION_CAP_PRESETS)[number] | "unlimited";
/** Plain numeric literal so arithmetic/comparisons stay ergonomic. */
export const DEFAULT_QUESTION_CAP = 12;

/**
 * Absolute thermal ceiling for Unlimited mode (C3): even with no artificial
 * count cap, the loop compiles after this many answered questions.
 */
export const UNLIMITED_THERMAL_CEILING = 30;

/**
 * Stall breaker (C3): after this many consecutive UpdateIntent rounds without
 * a meaningful intent delta while the assessment still claims remaining
 * critical dimensions, the engine forces compile and shows STALL_NOTICE.
 */
export const STALL_BREAKER_ROUNDS = 2;
export const STALL_NOTICE =
  "Stopped asking — answers were no longer changing the understood intent.";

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
