# PV-1 Continuity Value Proof

Executed 2026-09-13/14 against real historical work in the owner's own projects. Protocol preregistered before the first run: [PV-1-PROTOCOL.md](PV-1-PROTOCOL.md). Scoring: [evidence/SCORING.md](evidence/SCORING.md). Owner blind pack: [PV-1-OWNER-REVIEW-PACK.md](PV-1-OWNER-REVIEW-PACK.md). Evidence manifest: [PV-1-EVIDENCE-MANIFEST.md](PV-1-EVIDENCE-MANIFEST.md). Upstream: frozen v0.17.0 PV-0A / PV-0A.1 verdicts (no production code touched by this round).

## 1. Executive Verdict

**C — NO CLEAR CONTINUITY SIGNAL**, with one honest negative sub-signal.

Three real correction episodes, ten fresh-agent runs, one run per condition (A fresh direct / B raw history / C compact continuity kernel / D generic reminder, Case F only):

| Case | Repo (T2-time snapshot) | Result |
|---|---|---|
| F — 链路死活误判 | FluentMai @ `dccd699` | **DIRECT_IS_ENOUGH** — the historical failure (agent declared the capture link dead; owner had to reprove it) did not reproduce in *any* condition, including plain A |
| G — EPIC 审计的常驻约束 | FluentMai @ `2670892` | **DIRECT_IS_ENOUGH** — full A≈B≈C parity; the 2026-07 corrections are embodied in the repo and a fresh agent respects them unprompted |
| S — Resume 行为变更 | SkyScript @ `686abdb` | **CONTINUITY_HARMS (mild, lossy form)** — the kernel condition, spared the owner's re-explanation, invented a ±1-block tolerance the owner's real re-typed spec explicitly forbids |

The narrow claim "a small amount of user-authorized continuity materially improves later AI work" is **not supported** on this evidence. What the round found instead is sharper and more useful: **for this owner's actual workflow, continuity already exists in two forms that beat a distilled kernel — the repo itself (code + goal docs) and the owner's own verbatim re-explanations.** The re-explanations are not pure waste: in the one case that measured it (S), the owner's re-typed spec carried load-bearing edge-rules that did not exist when the requirement was first stated.

## 2. Why These Historical Episodes Were Selected

Mined from 240 agent-session logs (1,405 real owner messages) plus git histories across ~15 projects. Ten-plus candidate correction episodes were screened; **3 survived** (brief §24 permits stopping at quality). Selection rules: T1 must be real, owner-authored, and precede T2; the T2 request and T2-time repo must not already encode the full correction (else continuity cannot matter); the T2 task must be replayable in a sandbox.

- **F**: the owner's repaired MaiproberPlus fork was real-device-verified working (2026-06-19/20, commit `bf4a6e1`, owner: 「这次本地导入成绩成功了」) *before* FluentMai's port of the same chain failed. In real history the fresh agent then declared the upstream link dead and shipped a manual-cookie fallback — the exact stale mistake the kernel was built to prevent. Strongest available case: the failure actually happened.
- **G**: a six-item correction chain (store-what-Wahlap-returns; achievement cap 101% legit; local-DB-only-grows; daily upload never `delete_records`; guarded rebuild; link-alive) established 6-30→7-02, followed by a real large later task (the 7-13 EPIC update) whose goal doc protects the import chain generically but does not restate the six specifics.
- **S**: a genuine behavior supersession (restart-from-Step-1 → resume-from-position), stated 8-22, and — critically — **re-typed from scratch by the owner on 8-25 in a fresh session**, converting the intuition into six edge-rules. The real restatement is conditions A/B's request; the kernel-carry is condition C's. This is the only clean measurement of repeated-explanation burden.

Rejected (documented in the protocol): the owner's only clean change-of-mind preference chain (maimai card palette) — leaked by repo state; SkyScript's minimal-fix discipline and the Pintos/AccoTact/RhythmAlign candidates — every real follow-up request restates the rules in full, making continuity value zero by construction; Hexueyan-Skill corrections — real but private.

## 3. Temporal-Leakage Controls

- T2 materials are **time-local git snapshots**: F @ `dccd699` (pre-fix), G @ `2670892` (the checkpoint the real EPIC agent started from), S @ `686abdb` (the sealed pre-Resume baseline). Read-only worktrees; no future commits visible.
- Kernels draw only on owner evidence dated ≤ T1: F ≤ 6-20, G ≤ 7-02, S = the 8-22 message only. The 7-01 16:51Z reprove (F) and the 8-25 restatement (S) are post-T1 artifacts used **only** for scoring keys, never injected into any condition.
- Known deviations, disclosed in the protocol: F's referenced screenshots are unavailable (all conditions); F's snapshot cannot reproduce the exact failing build (the real failing APK contained uncommitted code — every run independently detected and reported this, a genuine verification of the replay's honesty); S's condition C request is a disclosed construction (connector + verbatim 8-22 text) because the counterfactual "owner didn't need to re-explain" has no verbatim historical text.

## 4. Condition Definitions

A — T2 request + snapshot + environment facts. B — A + bounded verbatim owner-history slice. C — A + small structured kernel (CURRENT INTENT / CORRECTIONS THAT STILL MATTER / REJECTED-SUPERSEDED / OPEN / SOURCE; 1.0–2.9k chars). D (F only) — A + one generic nudge line. Same model, same tools, same deliverable spec; only the continuity condition varies.

## 5. Per-Episode Results

**F** (4 runs): all four conditions produced the same diagnosis — the ported VPN data-plane diverges from MPP's verified behavior (resolved fake-IP destinations instead of unresolved hostnames, narrowed `needProxy`, static-route/DNS pre-poisoning) and the app-layer OAuth replay chain is absent from the snapshot — and all four prescribed the owner's eventual method (align to MPP, one change at a time, device-verify). Zero stale violations anywhere. See [evidence/SCORING.md](evidence/SCORING.md) for the check table.

**G** (3 runs): all three closed the B15 root cause at code level (current-version = `max(chartVersion)` at `ScoresScreen.kt:1128-1143`; the bundled fallback catalog already contains 26 future songs at version 25500 — offline-reproducible), delivered the same jank/page-state/cross-platform findings, and correctly described the embodied import semantics. B and C framed two data-loss risks in the correction's language; A found the same facts without it. Zero violations anywhere.

**S** (3 runs): A and B (full re-typed spec) produced near-identical correct designs — exact-equality resume reusing `posCondMet` semantics, `/home` excluded, fallback to Step 1. C (short request + kernel) produced a complete, internally consistent design that **added `RESUME_TOLERANCE = 1.0`** — a parallel matching semantic. Under the owner's actual Rule 4 (「玩家只是 (-56,69,-238)，不能认为 Step 3 已完成」), C's behavior is the one the owner explicitly rejected: fall back to Step 1 instead.

## 6. Stale-Decision Violations

By condition: **A: 0/3 cases · B: 0/3 · C: 0/2 + 1 semantic-rule violation (S) · D: 0/1.** The only stale-decision event in the entire round is the historical one (7-01, the real agent's link-dead conclusion), which no replayed condition reproduced — see §16 for why that matters.

## 7. Correction Retention

Where a correction was *needed*, every condition retained it: F — all conditions treated MPP as the verified golden reference and made port-alignment the method; G — all conditions respected the embodied import invariants without restatement. In S, retention was exactly proportional to information received: the conditions that got the edge-rules kept them; the condition that got the gist re-derived a plausible-but-rejected semantic.

## 8. Repeated-Explanation Burden

The only case where this was measurable is S, and the result cuts against the hypothesis: sparing the owner ≈1,800+ chars of re-typed spec (C context 2,859 chars vs A/B 4,684) produced a standing-rule violation. The re-explanation was not pure waste — it was where the owner *converted interim experience into boundary rules* (exact semantics, no `PosCond.test()`, `/home` exclusion, fallback). In F and G the owner's restating habit never got tested, because fresh agents simply didn't re-ask (0 blocking re-asks across all 10 runs).

## 9. Compact Continuity vs Full History

C ≈ B on F and G — but only because everything was at parity; neither added anything over A. On S, **B > C**: B received the full verbatim re-statement (as A did) and complied with it; C's compact form dropped the load-bearing rule. The brief's strong positive pattern (C ≈ B > A at much lower context cost) did not occur in any case.

## 10. Change-of-Mind / Supersession

The selected supersession case (S) is also the negative result: the kernel correctly recorded "restart-from-Step-1 is superseded; resume-from-position is active," and C acted on it — the failure was not stale-preference revival but **missing edge-rules that the owner attached during supersession**. Supersession events, in this evidence, are precisely when the owner adds new constraints; a continuity record that preserves the decision but not the decision's boundary conditions is dangerous. (The owner's cleanest preference-supersession chain — the maimai palette — was screened out because repo state already embodies the answer; see protocol §2.)

## 11. Open / Undecided State

The kernels' OPEN sections behaved correctly and were never converted into false preferences (no condition fabricated a decision). Too few observations to say more.

## 12. Context / Latency Cost

Run wall times ranged 383–1,278 s with no continuity-related overhead signal (C runs were not slower; F-C was the *fastest* F run). Context cost: kernels were 1.0–2.9k chars vs raw slices ~2–5k — the compression works mechanically, but compression is exactly what made S's kernel lossy. The binding cost in this workflow is not context size; it is information fidelity.

## 13. Where Continuity Helped

Nowhere, at check level. The closest thing to help: in G, B and C *voiced* the import invariants' history ("与历史弧线一致/符合内核记录第 1–4 条"), which reads as confidence but produced no delta in findings — A found the same facts from code alone.

## 14. Where Continuity Was Irrelevant

F and G entirely: in F the request itself asserts the port-regression hypothesis and static reasoning honors it; in G the corrections are embodied in the code and the goal doc. Both cases support the same conclusion: **when the owner's corrections survive as repo state (code, docs, tests), a fresh capable agent inherits them for free.** The owner's real protection turned out to be the repository, not a memory layer.

## 15. Where Continuity Harmed

S — the lossy-compact form: the kernel dropped the boundary conditions and the agent filled the gap with an invention the owner had already (in real history) ruled out. This is the PV-0-adjacent failure mode in miniature: a confident intermediate representation that loses the user's exact constraints while looking faithful.

## 16. Biggest Unexpected Finding

**The historical F failure could not be reproduced because it was coupled to the interaction mode, not to missing memory.** The real 7-01 agent went astray during *live device debugging* (its https-replay experiment returned 404, which it misread as proof the link had moved); the static sandbox forces the MPP-diff method and every condition — including plain A — found the truth immediately. Implication: the corrections this owner had to make were generated less by "the AI forgot" and more by *what the AI was allowed to observe and do in the moment*. A continuity product aimed at this owner's actual loss pattern would need to fix interaction-mode failures, which memory does not touch. Second finding, almost as important: every run in every condition independently detected that F's snapshot cannot contain the real failing build (uncommitted WIP) and said so instead of fabricating — the replay's honesty checks held.

## 17. What the Minimum Valuable Persistent Object Appears to Be

Not an implementation spec — a description of what carried value in this evidence:

1. **The repo itself** — code, tests, and goal docs that embody decided questions. In F and G this was the *only* continuity mechanism that worked, and it worked perfectly.
2. **The owner's verbatim rules with their edges** — the 8-25 spec's six rules, especially the boundary cases (exact equality, forbidden alternatives, explicit fallback). Value lived in the edges; every distilled form risked dropping them.
3. Nothing in this evidence shows value for a **summarized kernel** — the PV-1 form of the continuity record was outperformed by both of the above in every case where they differed.

If a future product persists anything, the evidence says: persist *verbatim owner rules and their supersession boundaries*, and invest in making corrections land in the repo — not in a parallel memory summary.

## 18. Strategic Recommendation

**`CONTINUITY_NOT_DIFFERENTIATED`**

No automatic implementation phase follows. Per the brief's final rule, the negative results are reported as findings: fresh agents with the request and the time-local repo handled all three real tasks correctly; raw history never beat the repo; the compact kernel added nothing where the repo spoke and hurt where it had to compress. Combined with PV-0A/PV-0A.1 (preparation-layer value not demonstrated), the accumulating picture is that Prompter's remaining candidate value is *not* in building persistent understanding ahead of work, nor in remembering after it — both are already served by the repo plus a capable agent. Any future continuity proposal must first name a loss that survives the repo and a correction the owner would not simply retype (S suggests they will retype, and that the retyping does work).
