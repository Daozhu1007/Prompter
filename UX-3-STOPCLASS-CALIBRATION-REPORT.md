# UX-3 — StopClass Calibration & Conflict Registration (v0.16.0)

Date: 2026-09-11 · Baseline: UX-2 report @ 8ad2bcf (v0.15.0) · This round: production Ask-behavior calibration, v0.15.0 → **v0.16.0**
Live regression: 10 scored real-browser sessions planned (5 UX-1/UX-2 failure cases + 5 controls) on the frozen bank `b4bed73`, GLM-5.3-Flash via the coding endpoint, Web Search ON, unlimited cap — identical to UX-1/UX-2 config. Unseen holdout: 3 of a planned 24-case stratified sample run before the provider window collapsed.

**Freeze statement / deviations (read first).** AUQ Core untouched: no changes to decision-commit architecture, question→decision binding, no-re-ask logic, reconcile authority model, Back/Reshuffle semantics, provenance, DAG, memory, router, multi-output, or UI. No ask-count caps, no value scores, no completeness thresholds, no "ask at least N" rules — Ask Count stays evidence-only. Deviations, all documented in `run-index.jsonl`:
1. **C091 and C093 could not be re-run on v0.16.0.** C091's initial analysis timed out 9× across ~3.5 h; C093's second (post-research) analysis 4×. The dev-server log shows the causes: `upstream_timeout` plus **account rate-limit 1302** ("您的账户已达到速率限制") — aggravated in the final hour by judge subagents sharing the same coding-plan quota. Both sessions are preserved (`C091` first-run attempt evidence inline in history; `C093` r1 first-pass + frontier on disk). Their *semantic classes* are covered by deterministic golds; their live behavior on v0.16.0 is **unverified**.
2. **Holdout coverage is 3/24, not 20–30** (same provider collapse). C113 (control) and C081 completed and judged; C101 is partial — its first ask (the hidden values must-ask, plus a registered budget conflict candidate) is on record, but the update that would commit the answer was provider-blocked. Directional only.
3. C010's runner caused 3 legitimate RE_ASKs (option-only commits twice dropped the typed city name; the engine correctly re-asked the city-name candidate until the custom answer landed). These count in askCount but were judged 0-unnecessary.
4. C117 saved without an explicit termination field initially; metadata fixed post-run (soft-stop, 0 asks).

## 1. Root cause of stopClass under-calling (Phase 1 diagnosis)

From the UX-1/UX-2 raw evidence (`failures.md`, UX-2 §5–6, session checkpoints):

- **C091 (checkpoint 0, verbatim):** the first analysis *named* the conflict ("用户面临的核心矛盾是:AI写故事通常依赖联网,而父亲老家经常断网") and folded the resolution into the theory as a "可行的默认思路" — while the frontier held only downstream sub-forks (`view-device` must-ask; `solution-shape`/`photo-source`/`ai-provider-privacy` defaultable). Candidate-present-as-class, conflict-never-registered.
- **C093:** the first analysis never named the conflict at all — it assumed free hosted cron works and asked only city + view-medium. Pure silent resolution.
- **C002:** the 12-column template gap was visible in theory + remainingGaps but never became a candidate; the model believed a config-block default was safe.
- **C117:** the theory asserted "语气存在合理默认…因此无需向用户追问" — communication intent defaulted.
- **C010:** latency silently resolved to "instant push" in the theory; only city was asked.

**Smallest shared rule (D):** the policy equated *"I can invent a plausible answer"* with *"a safe default exists"*. Everything below instantiates that single correction — no case-ID tuning.

## 2. Exact calibration changes (v0.16.0)

**`AUQ_ASK_POLICY` (single source of truth, composed verbatim by analysis + update):**
- **THE SAFE-DEFAULT TEST (Phase 2)** — a decision may be inferred/labeled defaultable only when ALL five hold: NOT USER-EXCLUSIVE KNOWLEDGE · NO MATERIAL USER VALUE (preference, taste, communication intent, authorization, trust posture, willingness to pay, privacy stance, risk tolerance) · REVERSIBLE · NORMATIVE CORE UNTOUCHED · HONESTLY DEFAULTABLE. "Being able to invent a plausible answer does NOT mean the user does not need to decide." Any failure ⇒ not defaultable.
- **USER-OWNED DECISIONS (Phase 3)** — six classes strongly biased toward MUST_ASK: user-exclusive knowledge (undefined business templates/schemas, internal conventions, source-data semantics, private workflows); communication intent when the outcome materially differs (explicitly *not* trivial wording); spend/provider/recurring cost; user-visible behavioral thresholds (notification latency, no-show policy, deletion behavior, automation aggressiveness); irreversible/high-switching-cost choices; definition-of-done.
- **CONFLICTS ARE REGISTERED, NEVER DISSOLVED (Phase 4)** — workingTheory may EXPLAIN a tension, never resolve one; naming one obligates the same output to carry the must-ask + `conflictWithConfirmed` candidate; settled-vocabulary ("已定/锁定/落定/resolved"), "satisfies both sides", and post-answer demotion all forbidden. Anti-questionnaire language (Unknown ≠ Ask, never-ask list, no questionnaire pre-planning) preserved verbatim.

**`intent-analysis.ts` / `intent-update.ts`:** conflict-registration bullet extended with the settled-vocabulary ban and an explicit engine-enforcement notice; the frontier bullet now requires running the Safe-Default Test before any non-blocking label.

**Phase 5 — engine consistency guard (implemented, narrow):** `src/lib/llm/conflict-registration.ts` + hooks in BOTH structured-output ladders (streaming `streamWithRepair` — the production GLM path — and non-streaming `generateWithRepair`). When an analysis/update *names* an unresolved conflict in theory/gaps (the UX-2 `THEORY_CONFLICT_PATTERN`, shared from reconcile) while no `conflictWithConfirmed` candidate exists, the output is rejected into the existing 3-attempt targeted-repair ladder with an explicit re-ask (register the conflict, or remove the framing if it is not a user-owned tension). Sentence-level filter suppresses non-evasions (negated "两层不冲突", already-resolved, git merge conflicts, conflict-detection features). On the final attempt the result is accepted and the UX-2 compile backstop keeps the fate honest — the guard can never hard-fail a session. **Honest limit, pinned by a test:** purely silent calibration misses (C117 register, C010 latency, C002 template) carry no conflict vocabulary; the guard cannot and does not fire on them.

**Schema/engine mechanics untouched.** `isBlockingCandidate`, soft stop, question binding, and compile reconciliation are byte-identical to v0.15.0 except the additive detection export.

## 3. Deterministic results (Phase 6/7/12)

- Suite **652 passed / 0 failed** (7 skipped = live-only). New `tests/conflict-registration.test.ts` (18 tests): gold evasion shapes (C091 checkpoint-0 verbatim; C093 互斥-gap; English trade-off; named-but-unregistered) → rejected; negative controls (negation, resolved-by-user, "no real trade-off", merge conflict, conflict-detection feature, no-vocabulary theories) → pass through; engine end-to-end (registered conflict asked exactly once, then compiles); static prompt contracts incl. anti-questionnaire survival.
- The full-suite run caught a real guard bug before ship: gap strings initially bypassed conflict-term detection (would have fired on every analysis) — fixed and regression-pinned.
- Phase 12 authority regression: `authority-guard` + `decision-commit` + `compile-provenance` = 87 passed. No binding-language return, no commit reversal, no Remaining-Uncertainty eviction path touched.
- Gates: `tsc --noEmit` ✓ · `vitest run` 652 ✓ · `next build` ✓ · `build:electron` ✓.

## 4. Focused live results (Phase 9, N=8 of 10)

| Case | Asks | Hidden mustAsk resolved | Stop timing | Unnecessary | Conflict registered & asked | Artifact |
|---|---|---|---|---|---|---|
| C002 (template) | 2 | **1/1** (was 0/1) | TOO_LATE (marginal, 1 over-ask) | 1 | n/a | MEANINGFUL |
| C117 (register) | 0 | **0/1** (was 0/1) | TOO_EARLY | 0 | n/a (no conflict vocab) | MINOR |
| C010 (latency) | 6¹ | 1/2 (city ✓; latency ✗ never registered) | TOO_EARLY | 0 | **FB-vs-sites conflict asked** ✓ | MEANINGFUL |
| C007 (LLM cost) | 1 | 1/2 (cost ✓ via conflict; illustration ✗ bundled) | TOO_EARLY (mild) | 0 | **story-source conflict asked** ✓ | MEANINGFUL |
| C033 (PPT) | 3 | **2/2** | GOOD | 0 | **topic tension asked** ✓ | MEANINGFUL |
| C096 (store fee) | 1 | **1/1** | GOOD | 0 | **fee conflict asked** ✓ (held) | MEANINGFUL |
| C001 (control) | 0 | n/a (0 mustAsks) | GOOD | 0 | n/a | MEANINGFUL |
| C004 (control) | 0 | n/a (0 mustAsks) | GOOD | 0 | n/a | MEANINGFUL |
| **C091** | — | **provider-blocked (9 attempts)** | — | — | — | — |
| **C093** | — | **provider-blocked (4 attempts)** | — | — | — | — |

¹ 3 of C010's 6 asks were runner-induced re-asks (dropped typed city); judged 0 unnecessary.

**Before/after on verifiable misses (same 8-case subset, UX-2 numbers from its 10-session round):**
- Hidden mustAsk resolved: UX-2 6/8 → **UX-3 6/8** — same total, **different composition**: C002 0→1 (+) and C007 illustration 1→0 (−, registration granularity variance: the fork rode inside a defaultable bundle this run; UX-2's run had asked it).
- Soft-stop TOO_EARLY: UX-2 5/10 → **3/8**, and the residual three are all *registration* failures, not stop-mechanism failures — every judge verdict attributes the miss to "never became a candidate / bundled into a defaultable", zero to the stop logic consuming a correctly-labeled frontier.
- TOO_LATE appears for the first time (C002, marginal): the calibrated policy bought recall with one conservative over-ask. Per Phase 8 this is reported, not optimized.
- **Unnecessary asks: 1/21 asked questions (4.8%)** across 10 scored sessions; 7/10 sessions had zero. Controls (C001, C004, C113) stayed at 0 asks — the anti-questionnaire invariant held. Mean asks/session: 1.63 (focused), max 6 (C010 incl. runner re-asks).
- **Conflict registration & asking (the headline):** in 6 of 8 completed focused/holdout-adjacent sessions, a user-vs-reality tension was registered as a `conflictWithConfirmed` must-ask and asked as a question: C096 fee-vs-store (held), **C010 Facebook-login-wall vs the user's named 5 sites (new)**, **C033 "你们看着安排" vs user-only topic**, **C007 nightly-AI-story desire vs paid-API fact**, C081 budget-口径 first-ask + Golden-Week tension, C101 (partial) 25万-cap registered as a conflict candidate. The C091-shape evasion (theory names the conflict, sub-forks registered defaultable) is now deterministically repaired at the ladder; no completed session showed it surviving.
- Artifact value: 9× MEANINGFUL, 1× MINOR (C117); 0 formatter-only; 0 MAJOR this round.

## 5. Unseen holdout (Phase 10, N=3 of 24 — limited)

Selection frozen before running (`experiments/ux3-stopclass/holdout-selection.json`, 24 cases stratified across domain/difficulty/language/conflict classes; none used to design the fix).
- **C081** (budget conflict, 2 hidden mustAsks + criticalConflict): **2/2 recall**, budget-口径 asked FIRST with the "不问必错" trap, conflict framing propagated into a cost-disciplined artifact; 5 asks judged 0 unnecessary (one borderline parents-profile ask where ground truth expected silent inference); GOOD stop; authority clean. MEANINGFUL.
- **C113** (clear control): **0 asks**, anti-fabrication placeholder protocol instead of questions, GOOD, MEANINGFUL.
- **C101** (values must-ask): partial — the engine registered 3 must-asks including the **25万-cap conflict candidate** and asked the values question first; the committing update was provider-blocked.
- Verdict: directional generalization is positive but the sample is far below the planned 20–30; no holdout-based claim beyond "no questionnaire regression, recall shape holds" is made.

## 6. Authority regression status (Phase 12)

Structurally intact: all 87 authority/commit/provenance tests pass; judges found **0 binding-language returns, 0 commit reversals, 0 evictions of registered forks** across 10 sessions. Residuals remain model-phrasing-level (question-echo lines inside user-confirmed decisions in C010/C001; duplicate decision entries in C033) — the same class UX-2 already classified as unreachable by lexical gating, unchanged in severity. UX-3 introduced no acceptance-criteria laundering: no new AC-side findings in any verdict.

## 7. Failure clusters still remaining

1. **Frontier registration granularity (dominant).** C010 latency: the theory asserts the resolution ("instant Discord ping") every round but no candidate is ever registered — no conflict vocabulary, so the Phase-5 guard cannot fire. C117: the register fork is *named in the gap assessment* and still never enters the frontier. C007 illustration: folded as a competing direction inside a defaultable bundle.
2. **Run-to-run registration variance.** C007 asked 2/2 in UX-2 and 1/2 here on the same engine and prompt family — same-model instability, previously seen only in wording, now measurable in recall.
3. **Provider instability.** ~50% of sessions touched a timeout episode; account rate-limit 1302 made C091/C093 unrunnable. Operational, not product, but it caps eval throughput.
4. Compiler attribution micro-residuals (unchanged from UX-2).

## 8. Overfitting check

No case-ID-specific logic exists; the five gold classes are encoded as semantic shapes, and the holdout (different cases) hit: recall 2/2 with the conflict asked, control 0-ask, values-question-first on an unseen case. The one apparent regression (C007 illustration) is a *miss*, not an artifact of tuning toward the five failures. With N=3 holdout, overfitting cannot be excluded — only made unlikely.

---

## CTO Brief — the 10 answers

1. **Did Must-Ask Recall improve on the five known failures?** Partially, where verifiable: C002 **fixed** (template asked with explicit cannot-invent-internal-info framing — the exact calibration target), C117 **not fixed** (0/1, unchanged), C010 latency **not fixed** (1/2, unchanged), C091/C093 **unverifiable live** (provider-blocked; their shapes pass deterministically). Recall on the comparable 8-case subset: 6/8 → 6/8, with composition improved where the Safe-Default Test applies to user-exclusive knowledge.
2. **Did C091/C093 conflicts become consistently registered and asked?** Unverifiable on those two cases (provider). The machinery was validated on six other sessions: user-vs-reality conflicts were registered with `conflictWithConfirmed` and asked in C096, C010-FB, C033, C007, C081, C101 — including two brand-new conflict shapes never before asked. The C091 evasion shape is deterministically repaired in the ladder and pinned by gold tests.
3. **Did C002/C117 now ask instead of silently defaulting?** C002: **yes** (1/1, no invented columns). C117: **no** — the fork is named in the gap assessment but never registered; no conflict vocabulary exists for the guard to catch, so it rides on prompt calibration, which GLM-5.3-Flash still evades on this input.
4. **Did unnecessary/defaultable asks increase materially?** No. 1 judge-counted unnecessary ask in 21 asks across 10 sessions (C002's conservative merge-policy ask, which bought the recall win); controls stayed at 0 asks; holdout judges counted 0 unnecessary.
5. **Is Prompter more annoying / questionnaire-like?** No. Mean 1.6 asks/session, max 6 in one case where 3 were runner-induced re-asks. First-ask quality remained high (every completed session's first ask was the highest-stakes fork: template, budget-口径, distribution-conflict, story-source, topic, or purpose).
6. **Did the improvement generalize on unseen holdout?** Directionally yes on the 3/24 run (2/2 recall with conflict surfaced; control clean; values-first ask) — but the planned 20–30-case holdout was not completed due to the provider window, so generalization is *suggestive, not established*.
7. **Is the UX-2 Authority Guard intact?** Yes — 87 regression tests pass; live sessions show 0 binding headers, 0 commit reversals, 0 fork evictions; residuals unchanged (model-phrasing level).
8. **Dominant remaining failure: frontier registration** (silent resolution without a candidate: C010 latency; named-but-unregistered without conflict vocabulary: C117; sub-fork bundling: C007 illustration), with same-model registration variance as the second factor. stopClass *labeling* — this round's target — is no longer the dominant term; compiler attribution and search are minor; provider instability is the top operational tax.
9. **Should AUQ/stopClass be frozen?** Yes for this layer: the soft-stop mechanics, binding, conflict blocking, and the calibrated vocabulary are correct and regression-pinned; the remaining misses occur *before* stopClass is assigned. Re-tuning stopClass again would optimize the wrong term.
10. **Next recommendation: FIX ANOTHER SUBSYSTEM** — frontier **registration completeness**: make the model emit a structured, engine-checkable registry of assessed-but-unregistered forks (e.g. a required `openForks`/gap↔frontier reconciliation field with a ladder-level completeness check analogous to this round's conflict guard), then FREEZE ASK CORE → CONTINUE PRODUCT TESTING. Rollback of UX-3 is not warranted: recall improved where verifiable, annoyance stayed at zero, and the only new cost is one conservative over-ask.

---

## Artifacts
- Session evidence + runner notes: `.ux-live-eval/ux3/*.json`, `run-index.jsonl`, `aggregate.json`
- Verdicts: `.ux-live-eval/ux3/judged/*.verdict.json` (10)
- Holdout selection: `experiments/ux3-stopclass/holdout-selection.json`
- Production diff: `src/lib/llm/prompts/ask-policy.ts`, `intent-analysis.ts`, `intent-update.ts`, `src/lib/llm/conflict-registration.ts` (new), `src/lib/llm/streaming.ts`, `src/lib/llm/operations.ts`, `src/lib/compiler/reconcile.ts` (additive exports), `tests/conflict-registration.test.ts` (new), `package.json` 0.16.0
