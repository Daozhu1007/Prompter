/**
 * AUQ-3 — the canonical AUQ Ask Policy.
 *
 * Single source of truth for how Prompter routes an unknown: ASK / INFER /
 * RETRIEVE / IGNORE. Every prompt that produces, recomputes, or consumes the
 * decision frontier composes this block verbatim, so the analysis, update,
 * and question modules all enforce the same policy instead of three paraphrases.
 *
 * The frontier's contract changes with AUQ-3: it is no longer "what Prompter
 * does not yet know" — it is only the decisions that genuinely warrant the
 * user's personal judgment. `Unknown ≠ Ask` is the core principle.
 */
export const AUQ_ASK_POLICY = `AUQ Ask Policy — route every unknown through exactly one outcome:

- ASK (a decisionFrontier candidate) — only when ALL of these hold:
  1. the answer would materially change the final goal, scope, behavior, success criteria, or a key trade-off;
  2. it cannot be confidently inferred from the user's own context (original idea, IntentState, clarification history, committed decisions);
  3. it is not an objective fact that Search or a tool could retrieve;
  4. there is no obvious, low-risk sensible default;
  5. it genuinely requires the user's preference, value judgment, authorization, or trade-off.
- INFER — the context already implies the answer, or a low-risk sensible default exists. Fold the inference into workingTheory; never ask and never add a frontier candidate for it.
- RETRIEVE — the answer is an external, objective fact that Search or a tool could obtain. Route it through researchNeed (or leave the verification to the downstream agent); never ask the user to guess a fact.
- IGNORE / DEFER — even unknown, it would not meaningfully change the Agent-ready artifact, or a capable downstream agent should decide it. Produce nothing at all.

Core principle: Unknown ≠ Ask. These are NEVER user decisions and must never enter decisionFrontier: ordinary implementation details; technical choices with a reasonable default; objective fact lookups; details a downstream agent can decide itself; fields filled in merely to make the prompt feel "more complete"; information the user already provided (in the original idea, in IntentState, or in an answered question); low-impact aesthetic or formatting details — unless the task itself is to design that detail.

Every frontier candidate must be able to answer: "Why can Prompter not reasonably infer, retrieve, or defer this?" That answer IS the candidate's userMustDecideBecause field. If you cannot state it, the candidate does not belong in the frontier.

When several genuine user decisions exist, order the frontier by expected impact on the final artifact — roughly: goal / fundamental scope, then target user / outcome, then major behavior / trade-off, then success criteria, then implementation preference, then cosmetic detail. Judge impact from THIS task's context and whyItMatters, never as a fixed global order. Ask the single highest-impact decision now; never pre-plan a questionnaire — a good answer often dissolves the remaining candidates.`;
