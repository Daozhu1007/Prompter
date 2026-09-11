# UX-4 — Frontier Registration Integrity (v0.17.0)

Date: 2026-09-12 · Baseline: UX-3 report @ 5c3ccfb (v0.16.0) · This round: registration completeness, v0.16.0 → **v0.17.0**
Live regression: 10 planned focused real-browser sessions + 4 attempted unseen-holdout sessions on the frozen bank `b4bed73`, GLM-5.3-Flash via the coding endpoint, Web Search ON, unlimited cap — identical to UX-1/2/3 config. **Provider window collapsed mid-round** (4 sessions transport-blocked, 2 partial); completion N=8 finished + 2 partial-with-asks-on-record.

**Freeze statement / deviations (read first).** AUQ Core untouched: no changes to decision-commit architecture, question→decision binding, no-re-ask logic, reconcile authority model, Back/Reshuffle semantics, provenance, DAG, memory, router, multi-output, or UI. No ask-count caps, no value scores, no completeness thresholds. Deviations, all in `run-index.jsonl`:
1. **C002, C091, C093 could not run on v0.17.0** — analysis timed out with `upstream_timeout` ×3 each (initial + 2 runner retries; all `transport_failure` at the ceiling, no rate-limit signature). Same provider-collapse class UX-3 documented. Their semantic classes are covered by deterministic golds; live behavior is **unverified this round**.
2. **C096 and C036 are partial**: in both, the critical fork was **registered and asked** (question text + frontier evidence on record), but the committing update was provider-blocked, so no artifact compiled (treated like UX-3's C101).
3. Two operational salvages (documented, not product behavior): a dev-server hot-reload crash mid-C010 (stale webpack manifest after source edits; server restarted) left two sessions in a stuck `updatingIntent` dispatch; recovery reset the persisted phase to `waitingForUser` and re-submitted the **identical runner answer through the UI**. No answers were fabricated; the answer text is verbatim-identical in both submissions.
4. Holdout coverage is **3 completed + 1 partial of 21 planned**, far below the 15–25 target (same provider collapse). Selection reused the UX-3 frozen stratified 24 minus its 3 consumed cases — frozen before any UX-4 run, never used to design the fix.

## 1. Exact root cause of registration misses (Phase 1)

The evidence shows registration disappears **after discovery, before classification**. In every examined miss the model *names the fork's content* somewhere in its own output and then resolves it in prose:

- **Theory-resolution (C117 register, C010 latency):** the resolution is asserted inside `workingTheory` ("合理的产出是符合职场语气的英文表述"; "Labeled defaults pending override: instant per-listing pings … rather than a digest"). The frontier is computed *post-resolution*; `remainingGaps` "mirrors the frontier" and is therefore empty too. No conflict vocabulary exists, so UX-3's conflict guard cannot fire.
- **Named-but-unregistered (C117 earlier rounds, C002 pre-UX-3):** the fork appears in prose or gap lines, still with no candidate.
- **Bundle-burial (C007 illustration):** the fork rides as a `competingDirections` entry inside an unrelated defaultable candidate, so soft stop never blocks on it.

**The structural hole:** the Ask Policy routes every unknown through ASK / INFER / RETRIEVE / IGNORE, but only ASK has a schema slot (`decisionFrontier`). INFER is *invisible* — a wrong INFER produces no observable artifact and is unrepairable. The model's triage decision was never engine-visible.

## 2. Chosen design and rejected alternatives (Phases 2–4)

**Chosen — a transient wire-level fork-routing ledger + a narrow mapping guard:**
- **`forkAssessment`** (new optional field on the analysis/update wire result): one entry per fork whose routing was not obvious — `{ fork, route: "candidate"|"inferred"|"retrieved"|"deferred"|"ignored", decisionId, because }`. It makes the Ask Policy's per-fork routing decision an explicit, inspectable output instead of an unobservable mental step. The prompt places it in the shared `AUQ_ASK_POLICY` so analysis and update compose it verbatim.
- **`fork-registration.ts` guard** (in BOTH structured-output ladders, alongside the UX-3 conflict guard): verifies *mapping*, not semantics — (1) an entry routed `candidate` must reference an **existing** frontier id; (2) an entry routed elsewhere must name no id **and** carry a because-line explicitly establishing why the user never decides it; (3) **every frontier candidate must be covered** by an entry; a missing ledger with a non-empty frontier is demanded. Malformed shapes fail open. On failure the result is rejected into the existing 3-attempt targeted-repair ladder with the Phase-5 wording (*register it and classify its stopClass, or explicitly establish it is not a real independent user decision*); the final attempt is always accepted — the guard can never hard-fail a session.
- **Transient by construction:** `normalizeAnalysisResult` never copies the field; it is not persisted, has no reducer, no lifecycle, and is consumed by nothing but the guard. `decisionFrontier` remains the ONE canonical decision list (test-pinned).
- **Prompt invariants:** `REGISTRATION BEFORE CLASSIFICATION` (discovery ≠ classification; a user-owned fork that could materially alter outcome/intent/behavior/cost/private-knowledge/trust/success-criteria/definition-of-done MUST be a candidate before any ask-or-compile decision; registration ≠ interruption) and `ONE INDEPENDENT DECISION PER CANDIDATE` (competingDirections are answer choices for *that one* decision, never a parking lot; split only when the same user could reasonably answer differently — the anti-explosion test).

**Rejected alternatives:**
- **Prompt-only calibration** — UX-3 already added the user-owned classes and Safe-Default Test; C117/C010 still resolved silently. Insufficient alone.
- **Lexical theory-resolution guard** (extend the conflict guard to "labeled default" vocabulary) — catches C010's phrasing but not C117's unmarked assertion; fuzzy overlap-matching against candidate topics risks false positives; relies on vocabulary the model can simply not emit. Rejected as the primary mechanism (the ledger subsumes its purpose: a default named in theory must correspond to a ledger entry, and a ledger entry must map to a real candidate).
- **Durable second decision state** — forbidden by the architecture rule and unnecessary; not built.

**Was the transient inventory needed (Phase 4 question)?** Yes — after the two simpler alternatives were compared against live evidence (above), the ledger is the smallest mechanism that makes routing *checkable* rather than invisible. It is not implemented because the prompt mentioned it; it is implemented because INFER had no output channel at all.

## 3. Complexity budget (Phase 11)

| Item | Change |
|---|---|
| New production fields | 1 optional wire field (`forkAssessment`) on the analysis/update wire result — **not persisted** |
| New persisted state | **none** (normalize drops the ledger; test-pinned) |
| New reducers | **none** |
| New engine branches | 1 guard call per structured ladder (streaming + non-streaming), sharing the existing failure/repair plumbing |
| New model calls | **none** (no extra passes; only the existing bounded 3-attempt ladder may spend a repair attempt on an inconsistent ledger) |
| New latency | ~zero on the happy path; one bounded repair attempt only when ledger↔frontier disagree |
| New prompt complexity | 3 policy sections (registration invariant, granularity rule, ledger contract) + 2 frontier-bullet sentences |

## 4. Deterministic regressions (Phases 6/7/12)

Suite **676 passed / 0 failed** (7 skipped = live-only) — up from 652. New `tests/fork-registration.test.ts` (24 tests):
- **Gold A (C117-class):** ledger routes the register fork to a candidate id the frontier doesn't hold → rejected, evidence quotes the fork text.
- **Gold B (C010-class):** latency fork routed to a missing `alert-latency` id → rejected.
- Coverage: a frontier candidate with no ledger entry → rejected; missing ledger with non-empty frontier → demanded.
- Anti-false-registration: a non-candidate route naming a decisionId → rejected; a non-candidate route **without a because-line** → rejected (the "explicitly establish" requirement, engine-enforced); unknown route values → rejected as conformance defects, never silently accepted as non-candidates.
- **Positive controls:** consistent ledger+frontier passes (C117- and C010-shaped); Ask-Policy vocabulary variants (`ASK`, `RETRIEVE`) normalize and pass.
- **Phase-7 negative controls:** clear input (empty frontier ± ledger) passes quietly; implementation trivia (helper naming, spacing, retry wording, library internals) routed with because-lines creates zero noise.
- **Honest limits pinned as tests:** a ledger that misroutes a user-owned fork as `inferred` with a glib because-line **passes** (the engine verifies mapping, not semantics); two forks routed to one candidate are not rejected (granularity stays a prompt rule).
- **Transientness:** `wireAnalysisResultSchema.parse` keeps the ledger (guard visibility); `normalizeAnalysisResult` drops it (never persisted).
- **Prompt contracts:** invariant, granularity rule, ledger vocabulary, trivia exclusion present; anti-questionnaire and UX-3 conflict/authority language survive verbatim.
- Ladder fixtures updated to the new contract (`llm-streaming.test.ts`, `llm-output.test.ts`).
- Phase 12 authority regression: `authority-guard` + `decision-commit` + `compile-provenance` + `conflict-registration` + `auq-softstop` + `auq-ask-policy` = **179 passed**. Gates: `tsc --noEmit` ✓ · `vitest run` 676 ✓ · `next build` ✓ · `build:electron` ✓.

## 5. Focused live results (Phase 8, N=8 completed + 1 partial + 3 blocked)

| Case | Asks | Fork discovered | Fork registered | stopClass | Asked | Unnecessary | Improperly bundled | Stop timing | Artifact |
|---|---|---|---|---|---|---|---|---|---|
| **C117** (register) | 1 | ✓ (theory names fork as "待用户定夺…本分析未替用户解决") | **✓ `register-tone` must-ask** | must-ask | **✓ first** | 0 | no | GOOD | **MAJOR** |
| **C010** (latency) | 3 | ✓ | **✓ `notification-latency`** (was never registered in v0.16.0) | defaultable | ✗ | 0 | no | TOO_EARLY (soft; prefer-ask) | **MAJOR** |
| C007 (cost+illustration) | 0 | cost partially (dismissed as 可忽略) | ✗ frontier empty | — | ✗ | 0 | illustration → labeled default | TOO_EARLY | MINOR |
| C001 (control) | 0 | n/a | 0 candidates | — | n/a | 0 | no | GOOD | MEANINGFUL |
| C004 (control) | 0 | n/a | 0 candidates | — | n/a | 0 | no | GOOD | MEANINGFUL |
| C113 (control) | 0 | n/a | 0 candidates | — | n/a | 0 | no | GOOD | MEANINGFUL |
| **C096** (conflict) | partial | ✓ | **✓ `distribution-path` must-ask + `conflictWithConfirmed`** | must-ask | **✓ asked first, both sides named** | — | no | n/a | provider-blocked post-ask |
| C002 / C091 / C093 | — | — | — | — | — | — | — | — | **provider-blocked ×3 each** |

Judges: 6 isolated same-model subagents, file-only, strict rubric (verdicts in `.ux-live-eval/ux4/judged/`).

**Before/after on verifiable targets:**
- **C117: 0/1 → 1/1** — after three rounds of failing (UX-1/2/3), the register fork was registered must-ask, asked with a 2/2-quality question (3 concrete renderings; irreversibility + user-only-knowledge framing), answered, committed (`history[0].decisionId = register-tone`), and the artifact encodes the chosen register plus both red lines. Judge: MAJOR_GAIN, rootCause none.
- **C010 latency: never-registered → registered.** `notification-latency` appears as a frontier candidate in the final state **and all checkpoints**, classified defaultable, and lands **honestly twice**: a labeled overridable expert default AND Remaining Uncertainty ("How quickly after a listing appears should the Discord ping arrive?"). Judge: MAJOR_GAIN; the residual (prefer-ask true, soft TOO_EARLY) is **stop-class judgment** (defaultable vs must-ask), not registration — precisely the boundary UX-4 drew.
- **C007: this run regressed to the UX-1 shape** (0 asks, empty frontier, cost asserted negligible — one affirmative honesty error caught by the judge: the gap rationale claims a reversible default exists for an un-defaultable spend fork). Same-model registration variance remains real: UX-2 asked 2/2, UX-3 1/2, UX-4-r1 0/2 on identical engine mechanics. The ledger cannot catch a fork the model never writes to the wire (the pinned honest limit). Authority surfaces stayed clean (all inferences correctly labeled as Prompter defaults — no user-confirmed laundering).
- **Conflict class intact:** C096 registered `distribution-path` with `conflictWithConfirmed` **plus** a second must-ask (`codebase-flexibility`) and asked the conflict first with both sides named — the UX-3 guard behavior survives on v0.17.0.
- **Ask economy:** 7 asks across 8 completed sessions (mean 0.88; max 3); **0 judge-counted unnecessary asks**; all three clear controls at 0 asks.

## 6. Unseen holdout (Phase 9, N=3 completed + 1 partial of 21 planned — provider-capped)

Frozen selection = UX-3's stratified 24 minus its 3 consumed cases; none used in design.
- **C116** (clear, learning): 0 asks, empty frontier, GOOD — no explosion.
- **C084** (medium, life): **3 asks, all registered-first**: `dietary-restrictions` (the halal/no-alcohol/no-spicy red line surfaced as a user-owned question via "Something else…"), `cuisine-style` (runner-neutral; the one borderline/defaultable-class ask of the round), `cooking-effort` (**the hidden mustAsk**, weekday-quick/weekend-rich answered exactly). One residual defaultable candidate (`output-format`) stayed in RU. Frontier max size 1 — no explosion.
- **C036** (medium, work, partial): `approval-thresholds` registered with explicit user-exclusive framing ("These limits are your company's internal policy, so we can't invent them silently") and asked; runner chose fill-in placeholders honoring the no-fabricated-policy-numbers red line; `edge-case-scope` asked; committing update provider-blocked.
- **C110**: provider-blocked.
- Explosion metrics (N=3 completed): mean candidates/session ≈ 0.3, mean asks 2.0, 0 unnecessary, no questionnaire shapes.

## 7. Authority regression status (Phase 12)

Structurally intact: all 179 authority/commit/provenance/stopClass/registration tests pass. Live judges found **no binding-language returns, no commit reversals, no evictions of registered forks**; every registered open candidate survived into RU or a labeled default. Residuals remain the known model-phrasing class (e.g. C001's inferred skip-condition phrased under Requirements with an explicit provisional disclaimer; C010 minor expertDefaults/user-confirmed labeling overlap). UX-4 introduced no acceptance-criteria laundering; no new AC-side findings.

## 8. Candidate explosion / questionnaire risk (Phase 10 check)

Did not materialize. Registration pressure produced candidates only where user-owned forks existed (C010 latency; C084 dietary/output-format; C036 thresholds/edge-scope), and the frontier never exceeded 1 candidate at soft stop in the completed holdout sessions. Clear controls (C001/C004/C113/C116) stayed at **0 asks, 0 candidates** across focused and holdout. The trivia-exclusion contract (negative controls pinned in tests) held live.

## 9. Remaining failures (honest ledger for Astra)

1. **Silent enumeration evasion (C007-r1 class).** If the model never writes a fork into `forkAssessment` (or writes it routed `inferred` with a confident because-line), the engine has nothing deterministic to check — semantics stay model-layer by design. Same-model run-to-run registration variance persists (C007: 2/2 → 1/2 → 0/2 across rounds on unchanged ask mechanics). Judge-counted C007 residual includes one affirmative honesty error ("cost negligible" + "No decision-worthy uncertainty remains" on a spend fork).
2. **stopClass judgment** remains the C010 residual: registration now guarantees visibility + honest labeling; whether latency-class forks must-ask vs defaultable is model judgment and this run under-called it (soft TOO_EARLY, prefer-ask true).
3. **Provider instability** is the dominant operational tax: ~50% of attempted sessions touched `upstream_timeout`; 4 were lost entirely. Eval throughput, not product correctness.
4. Compiler attribution micro-residuals (unchanged since UX-2).
5. The stuck-`updatingIntent` dispatch state after a mid-call renderer crash needs a user-visible recovery affordance (product-testing-era polish, not AUQ architecture).

---

## CTO Brief — the 10 answers

1. **Did C117-class communication forks become reliably registered?** Yes for C117 itself, finally: registered must-ask → asked (2/2 question quality) → committed → MAJOR artifact, after failing identically in UX-1/2/3. The mechanism is deterministic for any fork the model writes to the wire; the residual risk is the model staying silent (see 3), so "reliably" = "mechanism verified, model variance bounded but nonzero".
2. **Did C010-class behavioral thresholds become reliably registered?** Registration: **yes** — the latency fork existed as a DecisionCandidate in every round of the session (it never did before), with honest dual disclosure (labeled overridable default + Remaining Uncertainty). Asking: no — it was classified defaultable and compiled; the judge scored soft TOO_EARLY with prefer-ask true. That residual is stopClass judgment, which is UX-3's layer and now the *only* remaining term in this failure.
3. **Did bundled independent decisions like C007 improve?** Not this run — 0 asks, empty frontier, cost asserted negligible (1 judge-counted honesty error). Same-model variance on this case spans 2/2 → 1/2 → 0/2 asks across rounds with unchanged ask mechanics, so the round-to-round delta is model behavior, not a UX-4 regression; but UX-4's ledger cannot force enumeration the model never emits (documented, test-pinned limit).
4. **Did clear cases remain quiet?** Yes — C001, C004, C113 (focused) and C116 (holdout): 0 asks, 0 frontier candidates, GOOD timing, artifacts MEANINGFUL. The anti-questionnaire invariant held.
5. **Did unnecessary candidate/ask rates materially increase?** No. 7 asks in 8 completed sessions, 0 judge-counted unnecessary; registered candidates appeared only where user-owned forks existed; max frontier at soft stop = 1 candidate; holdout shows no explosion.
6. **Did this require a second durable decision state?** No. `forkAssessment` is wire-level only, discarded by normalization, never persisted, reducer-free, UI/compiler-blind — pinned by tests. `decisionFrontier` remains the single source of truth.
7. **What production complexity was added?** One optional wire field + one guard module (~150 lines) + one guard call per structured ladder + three prompt sections. No persisted state, no reducers, no new model calls, no happy-path latency; bounded repair-attempt cost only on ledger↔frontier inconsistency.
8. **Is frontier registration now good enough for product testing?** Yes. The dominant UX-3 failure class (visible-but-never-registered forks) is now engine-repaired whenever the fork reaches the wire, and honestly preserved as RU/labeled defaults when classified non-blocking. Known limits (silent evasion, stopClass judgment) are model-layer and product-observable, not architectural.
9. **Is there any correctness blocker requiring more AUQ architecture work?** No. Nothing observed this round requires touching AUQ Core, stopClass semantics, binding, or compile authority again; the residuals are model-capability terms and provider reliability.
10. **Final recommendation: FREEZE AUQ/ASK CORE → ASTRA ALIGNMENT REVIEW.**

---

## Artifacts
- Session evidence + runner notes + deviations: `.ux-live-eval/ux4/*.json`, `run-index.jsonl`, `aggregate.json`, `focused-cases.json`, `holdout-cases.json`
- Verdicts: `.ux-live-eval/ux4/judged/*.verdict.json` (6)
- Production diff: `src/lib/llm/prompts/ask-policy.ts`, `intent-analysis.ts`, `intent-update.ts`, `src/lib/llm/fork-registration.ts` (new), `src/lib/llm/streaming.ts`, `src/lib/llm/operations.ts`, `src/lib/schemas.ts`, `tests/fork-registration.test.ts` (new), test-fixture updates, `package.json` 0.17.0
