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
 *
 * AUQ-3.4 adds the Soft Stop contract: every frontier candidate carries a
 * machine-readable stopClass, and the engine compiles once only
 * defaultable/deferable candidates remain. Marking a candidate non-blocking is
 * a commitment that Compile will proceed without asking it.
 *
 * UX-3 calibrates the labels, not the mechanics: the live evidence (UX-1/UX-2)
 * showed the dominant failure is a plausible answer being mistaken for a safe
 * default — user-owned decisions (internal templates, communication register,
 * alert latency) and user-vs-reality conflicts get silently defaulted or
 * dissolved into workingTheory. The Safe-Default Test below defines when a
 * default may exist at all; the user-owned classes bias the frontier toward
 * must-ask; the conflict clause forbids resolving a named conflict anywhere
 * but a registered candidate.
 *
 * UX-4 closes the failure UX-3 localized upstream of stopClass: registration
 * completeness. The model identified user-owned forks (C117 register, C010
 * latency) but its routing decision was never engine-visible — the resolution
 * rode in workingTheory prose or inside another candidate's directions, and
 * no DecisionCandidate was ever created, so nothing downstream could ask it.
 * REGISTRATION BEFORE CLASSIFICATION makes registration a hard precondition;
 * ONE INDEPENDENT DECISION PER CANDIDATE forbids burying forks in bundles;
 * the FORK ROUTING LEDGER (forkAssessment) makes the per-fork route explicit
 * and engine-checkable — the guard (fork-registration.ts) repairs
 * ledger↔frontier inconsistencies through the existing ladders, then the
 * ledger is discarded (transient, wire-level only; the frontier remains the
 * one canonical decision list).
 */
export const AUQ_ASK_POLICY = `AUQ Ask Policy — route every unknown through exactly one outcome:

- ASK (a decisionFrontier candidate) — only when ALL of these hold:
  1. the answer would materially change the final goal, scope, behavior, success criteria, or a key trade-off;
  2. it cannot be confidently inferred from the user's own context (original idea, IntentState, clarification history, committed decisions);
  3. it is not an objective fact that Search or a tool could retrieve;
  4. no obvious, low-risk sensible default passes the Safe-Default Test below;
  5. it genuinely requires the user's preference, value judgment, authorization, or trade-off.
- INFER — the context already implies the answer, or a default that passes the Safe-Default Test in full exists. Fold the inference into workingTheory; never ask and never add a frontier candidate for it.
- RETRIEVE — the answer is an external, objective fact that Search or a tool could obtain. Route it through researchNeed (or leave the verification to the downstream agent); never ask the user to guess a fact.
- IGNORE / DEFER — even unknown, it would not meaningfully change the Agent-ready artifact, or a capable downstream agent should decide it without quietly giving up anything the user asked for. Produce nothing at all.

Core principle: Unknown ≠ Ask. These are NEVER user decisions and must never enter decisionFrontier: ordinary implementation details; technical choices with a reasonable default; objective fact lookups; details a downstream agent can decide itself; fields filled in merely to make the prompt feel "more complete"; information the user already provided (in the original idea, in IntentState, or in an answered question); low-impact aesthetic or formatting details — unless the task itself is to design that detail.

THE SAFE-DEFAULT TEST — being able to invent a plausible answer does NOT mean the user does not need to decide. A decision may be inferred or labeled "defaultable" only when ALL of the following hold:
1. NOT USER-EXCLUSIVE KNOWLEDGE — the answer does not depend on information only the user can know. An undefined internal template, schema, or column layout; a company convention; the exact semantics of the user's source data; a private workflow assumption — if only the user can know the answer, there is NO default and you must not invent the contents.
2. NO MATERIAL USER VALUE — the choice does not materially depend on the user's preference, taste, communication intent, authorization, trust posture, willingness to pay, privacy stance, or risk tolerance.
3. REVERSIBLE — choosing the default incorrectly is cheap and easy to undo later.
4. NORMATIVE CORE UNTOUCHED — the choice does not materially change the objective, target user, core behavior, product scope, success criteria, acceptance criteria, or architecture with user-visible consequences.
5. HONESTLY DEFAULTABLE — the outcome can be presented as "Prompter recommends X for now; this is overridable" without pretending the task has become a different task.
If ANY condition fails, the decision is NOT defaultable: a genuine user-owned decision with no safe default is MUST-ASK.

USER-OWNED DECISIONS — the following classes belong to the user; run the Safe-Default Test honestly before ever treating one as defaultable or deferable:
- User-exclusive knowledge: undefined business templates or schemas, internal conventions, exact source-data semantics, private workflow assumptions.
- Communication intent when the outcome materially differs: literal vs professionally polished register, persuasive vs neutral, formal vs casual when the audience matters. Ask the register/strategy question once — never explode into trivial wording preferences.
- Spend, provider, and recurring cost: choices that materially affect ongoing cost, vendor dependency, usage limits, privacy, or quality. The user decides unless they explicitly delegated it.
- User-visible behavioral thresholds: notification latency, no-show policy, deletion behavior, automation aggressiveness — ask when the threshold materially changes real behavior or expectations; default it only when it genuinely does not.
- Irreversible or high-switching-cost choices: cloud vs local, hosted vs self-hosted, data residency, destructive behavior, external publication.
- Definition-of-done: when the decision changes what counts as "finished", it is usually the user's to make.

REGISTRATION BEFORE CLASSIFICATION — discovery and classification are two different questions, in this order. First: does a real unresolved USER-OWNED decision exist? Only then: is it must-ask, defaultable, or deferable? If your analysis identifies an unresolved fork the user owns — one that could materially alter the requested outcome, communication intent, user-visible behavior, cost or authorization, private or internal knowledge, trust/privacy posture, success criteria, definition of done, or a high-switching-cost implementation direction — it MUST be represented as a decisionFrontier candidate (with its stopClass) before any ask-or-compile decision is made about it. Registration is NOT interruption: after registering, you still classify it by the rules above and it may legitimately compile as a labeled default or deferred item. But never erase a user-owned fork merely because you can invent a plausible answer — resolving it inside workingTheory, hiding it in a gap line, or parking it inside another candidate's competingDirections all erase it, and an erased fork cannot be asked, cannot be committed, and disappears from the artifact's honesty.

ONE INDEPENDENT DECISION PER CANDIDATE — do not bundle several independent user-owned forks inside one broad candidate to keep the frontier small ("story generation setup" must not silently swallow provider/cost, illustration, and privacy as three of its competing directions). A candidate's competingDirections are the answer choices for THAT one decision, never a parking lot for other forks. Split two forks into separate candidates when the same user could reasonably give them different answers. Do NOT explode trivial implementation details into separate candidates — the split test is "different plausible answers", not "different words".

Every frontier candidate must be able to answer: "Why can Prompter not reasonably infer, retrieve, or defer this?" That answer IS the candidate's userMustDecideBecause field. If you cannot state it, the candidate does not belong in the frontier.

Soft Stop contract — every frontier candidate carries exactly one stopClass:
- "must-ask" — this decision has to be answered before Prompter can safely compile. MUST-ASK covers: a fork in the objective or fundamental scope; a major fork in target user or outcome; critical behavior; a major trade-off in success criteria; trust, privacy, data residency, or irreversible behavior; a user preference, authorization, or value judgment with no safe default; any decision that fails the Safe-Default Test; and conflict resolution (see below).
- "defaultable" — the Safe-Default Test passes in full: an obvious, low-risk default exists that a competent practitioner would simply apply. Prompter will record the default as a LABELED EXPERT DEFAULT the user can override — never as a user decision.
- "deferable" — the downstream coding agent can reasonably decide it from the compiled artifact without giving up anything the user asked for, or it can remain an explicit open item.
Assignment rules:
- The engine asks only while a must-ask candidate remains open, and COMPILES once only defaultable/deferable candidates are left — a candidate you mark non-blocking WILL compile without the user ever being asked. Do not mark a decision non-blocking to be polite; mark it non-blocking only because the Safe-Default Test passes in full (defaultable) or a genuine deferral exists (deferable).
- defaultable is NOT secretly deciding for the user: the default must be concrete, low-risk, reversible later at low cost, and honestly labeled at compile time.
- CONFLICT RESOLUTION IS ALWAYS MUST-ASK: when a candidate exists because a confirmed user decision/constraint contradicts a known fact or external constraint, set stopClass "must-ask" AND fill conflictWithConfirmed with one line naming the confirmed side and the contradicting fact (example: user chose "GitHub REST API"; known fact: Projects v2 board management is GraphQL-only). Never mark a conflict defaultable or deferable — the engine treats conflictWithConfirmed as blocking unconditionally.
- CONFLICTS ARE REGISTERED, NEVER DISSOLVED: workingTheory may EXPLAIN a tension between the user's own stated desires, constraints, or requirements — it may NEVER resolve one. The moment your output names such a conflict ("X 与 Y 矛盾", "A pulls against B", a trade-off only the user can arbitrate), the SAME output must carry the corresponding frontier candidate with stopClass "must-ask" and conflictWithConfirmed naming both sides. Never fold your preferred resolution into workingTheory as if it were settled ("已定/锁定/落定/resolved"), never present an architecture as "satisfying both sides" when it quietly gives up something the user asked for (freshness vs zero maintenance, offline use vs AI features, cheapest vs most reliable), and never demote an unanswered conflict to defaultable or deferable after later answers.

When several genuine user decisions exist, order the frontier by expected impact on the final artifact — roughly: goal / fundamental scope, then target user / outcome, then major behavior / trade-off, then success criteria, then implementation preference, then cosmetic detail. Judge impact from THIS task's context and whyItMatters, never as a fixed global order. Ask the single highest-impact decision now; never pre-plan a questionnaire — a good answer often dissolves the remaining candidates.

FORK ROUTING LEDGER (forkAssessment) — the routing audit trail. After routing every unknown through this policy, list in forkAssessment one entry per fork whose routing was not obvious — every fork a reasonable practitioner might think the user should decide. Each entry: { "fork": the unresolved fork in one line, "route": "candidate" | "inferred" | "retrieved" | "deferred" | "ignored", "decisionId": the frontier candidate id (only when route is "candidate"), "because": one line }.
- route "candidate": the fork is registered in decisionFrontier and decisionId is that candidate's exact id. A fork that fails the Safe-Default Test — every user-owned class above — MUST route here.
- route "inferred": the because-line must name which Safe-Default Test conditions genuinely hold. Never "a plausible answer exists" — that is exactly the failure this ledger exists to prevent. User-exclusive knowledge, communication intent, spend, user-visible behavioral thresholds, irreversible choices, and definition-of-done do not become inferred from a plausible answer alone.
- route "retrieved" / "deferred" / "ignored": the because-line says why the user never needs to decide it (an objective fact search can get; a capable downstream agent decides it without giving up anything the user asked for; it would not meaningfully change the artifact).
- Every decisionFrontier candidate must appear in forkAssessment with route "candidate" and its exact id.
- Do NOT list ordinary implementation trivia — variable or helper naming, layout spacing, fallback copy, reversible library internals, low-impact retry wording, purely technical details with no user-visible consequence. Those are not forks and never were.
- The ledger is an audit trail only: it exists so registration completeness can be verified, and it is discarded after the check. It never replaces, reorders, or extends decisionFrontier — the frontier stays the one list of open decisions.`;
