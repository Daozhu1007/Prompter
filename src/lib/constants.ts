export const INTENT_SCHEMA_VERSION = "1";
export const ARTIFACT_SCHEMA_VERSION = "3";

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

// ---------------------------------------------------------------------------
// v0.5 Rich input — images + user-supplied URL sources (cited background)
// ---------------------------------------------------------------------------

/** Images attach to the IDEA (first message) only, at most this many. */
export const MAX_IDEA_IMAGES = 3;
/** Client-side downscale target: long edge ≤ 1568px, JPEG ~0.85. */
export const IMAGE_LONG_EDGE = 1568;
export const IMAGE_JPEG_QUALITY = 0.85;
/**
 * Combined base64 budget for the analyze payload (data URLs are ~4/3 of the
 * binary size). Three downscaled screenshots land far below this; a larger
 * attachment is rejected with a visible notice instead of shipping a payload
 * that could break the API route.
 */
export const MAX_TOTAL_IMAGE_PAYLOAD_BYTES = 4_000_000;

/** Server-side source fetcher budgets (Phase 2 spec): never block the loop. */
export const SOURCE_FETCH_TIMEOUT_MS = 10_000;
export const SOURCE_FETCH_MAX_BYTES = 500_000;
export const SOURCE_TEXT_MAX_CHARS = 6000;

/** F4: visible notice when images are attached but the model is not vision-capable. */
export const VISION_OFF_NOTICE =
  "The configured model does not support images — attached images were skipped and the run continues text-only.";

// ---------------------------------------------------------------------------
// v0.8 Web Research — Prompter-owned search layer (model-agnostic)
// ---------------------------------------------------------------------------

/**
 * Alpha cap: at most TWO focused search queries per research cycle (spec §4).
 * Shared by the schema normalizer (query list clamp) and the search layer.
 */
export const MAX_SEARCH_QUERIES = 2;

/**
 * §10: search is augmentation, never a hard dependency. When research fails,
 * clarification continues from the first-pass understanding with this small
 * non-fatal notice (the concrete reason rides the thinking panel).
 */
export const WEB_SEARCH_FAILED_NOTICE =
  "Web search was unavailable — continuing with the initial understanding.";

// ---------------------------------------------------------------------------
// v0.6.1 Sidebar v3 — responsive breakpoints
// ---------------------------------------------------------------------------

/**
 * Sidebar drawer breakpoint (px). Single source of truth for the JS matchMedia
 * listener in the sidebar; the media query in globals.css keeps the same
 * literal in sync (CSS cannot read TS constants).
 *
 * - ≤ SIDEBAR_DRAWER_MAX_WIDTH: the off-canvas drawer takes over (hamburger in
 *   the main header); the rail never renders here.
 * - Above it the sidebar is user-controlled (v0.7.4 removed the forced
 *   ≤900px auto-rail): expanded by default, the 56px icon rail only when the
 *   persisted sidebarCollapsed preference is set.
 */
export const SIDEBAR_DRAWER_MAX_WIDTH = 640;
