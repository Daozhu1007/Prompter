import type { SearchEvidence, SessionState } from "@/lib/schemas";
import { WEB_SEARCH_FAILED_NOTICE } from "./constants";

/*
 * v0.9 activity derivation — the workbench timeline is DERIVED, never
 * fabricated. Every entry below must be traceable to a persisted field of
 * SessionState (researchStatus / researchEvidence / notice); a session that
 * never researched renders no research card, and a notice that the research
 * receipt already covers is not repeated as a generic row.
 *
 * This module is presentation-only: it reads existing contracts (IntentState,
 * UnderstandingState, ResearchNeed, research lifecycle) and never changes
 * them.
 */

export type ResearchReceipt =
  | {
      kind: "running";
    }
  | {
      kind: "ok";
      /** Distinct executed queries, in first-appearance order. */
      queries: string[];
      /** Distinct providers that returned the evidence. */
      providers: string[];
      sourceCount: number;
      /** The normalized evidence rows (title/url/snippet) for the detail view. */
      sources: SearchEvidence[];
    }
  | {
      kind: "failed";
      reason: string | null;
    };

/** The narrow slice of session state the timeline derivation reads. */
export type ActivityInput = Pick<
  SessionState,
  "phase" | "researchStatus" | "researchEvidence" | "notice"
>;

/** "exa" → "Exa" — display only; unknown values pass through untouched. */
function providerLabel(provider: SearchEvidence["provider"]): string {
  return provider === "exa" ? "Exa" : "Parallel";
}

/**
 * The web research receipt for the current session state, or null when this
 * session has no research to show (researchStatus "none" AND not currently
 * researching). The running state comes from the phase itself.
 */
export function deriveResearchReceipt(state: ActivityInput): ResearchReceipt | null {
  if (state.phase === "researching") return { kind: "running" };
  if (state.researchStatus === "ok") {
    // Distinct queries/providers in first-appearance order (evidence rows may
    // share a query across several sources).
    const queries: string[] = [];
    for (const evidence of state.researchEvidence) {
      if (!queries.includes(evidence.query)) queries.push(evidence.query);
    }
    const providers: string[] = [];
    for (const evidence of state.researchEvidence) {
      const label = providerLabel(evidence.provider);
      if (!providers.includes(label)) providers.push(label);
    }
    return {
      kind: "ok",
      queries,
      providers,
      sourceCount: state.researchEvidence.length,
      sources: state.researchEvidence,
    };
  }
  if (state.researchStatus === "failed") {
    return { kind: "failed", reason: extractSearchFailureReason(state) };
  }
  return null;
}

/**
 * v0.8 sets the failure notice as `${WEB_SEARCH_FAILED_NOTICE} (reason)`.
 * The receipt renders the reason; the generic notice row must not duplicate
 * it. Returns null when the notice is absent or shaped differently.
 */
export function extractSearchFailureReason(state: ActivityInput): string | null {
  const notice = state.notice;
  if (!notice || !notice.startsWith(WEB_SEARCH_FAILED_NOTICE)) return null;
  const rest = notice.slice(WEB_SEARCH_FAILED_NOTICE.length).trim();
  const match = rest.match(/^\((.*)\)$/s);
  if (!match) return rest.length > 0 ? rest : null;
  return match[1].trim() || null;
}

export type ActivityNotice = {
  text: string;
  /** warn rows keep the amber voice; info rows are quiet gray. */
  tone: "info" | "warn";
};

/**
 * Non-research system notices that should stay visible on the timeline:
 * restored interrupted runs, unreadable links, skipped images. The web
 * search failure notice is intentionally EXCLUDED — the research receipt
 * renders that outcome (failed variant) and duplicating it would show the
 * same event twice.
 */
export function deriveActivityNotices(state: ActivityInput): ActivityNotice[] {
  const notice = state.notice?.trim();
  if (!notice) return [];
  if (notice.startsWith(WEB_SEARCH_FAILED_NOTICE)) return [];
  const warn = notice.startsWith("One linked source") || notice.includes("could not be read");
  return [{ text: notice, tone: warn ? "warn" : "info" }];
}
