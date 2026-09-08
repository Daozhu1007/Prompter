# AUQ-3.3 — Marginal Ask Value Experiment

**Date:** 2026-09-09 · **Base:** `84dcc4c` (v0.13.0, AUQ-3.2) · **Delivered:** eval-only, **no version bump**
**Scope:** measure what one more AUQ Ask actually buys in the final artifact. **AUQ Ask Policy, frontier
prompts, engine and production termination logic are untouched.** No hard ask cap, completeness
threshold, token threshold, or frontier-size threshold was implemented (Phase 8 constraint).

AUQ-3.2 established a stable transport and recorded the open deviation: **A asks 1–2 despite an
execution-ready input; B overshoots its 2–3 window (4/4/7).** This round answers the next question:

> **At what point does another valid Ask stop being worth the user's attention?**

Evidence: `.auq-live-eval/2026-09-08T20-44-31-282Z-3ec18099/` (gitignored, per AUQ-3.2 hygiene;
60 paid LLM calls = 40 main-line + 20 counterfactual/duplicate compiles; zero transport failures).
The durable record is this report.

---

## Part 1 — Method: counterfactual compile (Phases 1–2)

AUQ-3.2's evidence stored final artifacts only — no per-turn state — so trajectories were re-run
with snapshot instrumentation (the minimum necessary re-runs; A×3 + B×3 as scoped, F excluded as
already proven).

For each trajectory the harness drives the **real production loop** (same prompts, same reducer,
deterministic first-option simulated user, web search disabled) and deep-clones the compilable
session state:

```
K=0   after analysisOk (intent + engine-cleaned frontier + gaps, empty history)
K=n   after the n-th updateOk (commit landed, frontier recomputed and stripped)
K=full  the main line's own compile state
```

Each snapshot K<full is then **counterfactually compiled with the exact production
`compileArtifact` operation** — identical payload shape, identical prompts. Counterfactual
branches never generate questions; nothing on the main line changes, so upstream model behavior is
unperturbed. Each marginal step is then exactly:

```
Artifact(K)  --(Ask K+1 + answer)-->  Artifact(K+1)
"if we had stopped at K, what would the user have lost?"
```

**Noise-floor control (new, essential).** The FINAL snapshot is compiled a **second time** — same
state, same payload. The diff between the main-line artifact and that duplicate is pure compile
stochasticity. This turned out to be the single most important calibration in the round: GLM-5.3
re-words a full artifact heavily between two identical compiles.

**Harness hygiene (AUQ-3.2 contract kept):** per-run evidence directory that reruns never
overwrite, incremental writes per completed trajectory, credential scrubbing with a hard no-key
guard before every write, provider/model names only in evidence. All instrumentation is eval-only
(`src/lib/eval/marginal-ask.ts`, two new gated/skipped test files); production imports nothing.

Harness defect found and fixed during the round (eval-only): the credential redactor matches field
*names*, so the fate-evidence field `matchedTokens` was scrubbed to `[redacted]` in evidence.json
(the pattern `/token/i` matches "Tokens"). Renamed to `sharedVocabulary`; artifact JSONs were never
affected.

## Part 2 — Deterministic measurement layer (Phase 3)

No model judges question value. The chain is diffed deterministically
(`diffArtifacts`: near-paraphrase-stable, reuses the production dedup matcher) and each step gets a
**keyword pre-classification** (HIGH/MEDIUM/LOW/REDUNDANT) over delta items only. Everything
semantic is flagged `MANUAL_REVIEW_REQUIRED` and adjudicated below **by the analyst, from the diff
evidence** — the per-step adjudication table is the human-review layer of this round.

**Finding 0 — the noise floor is large.** Same-state duplicate diffs measured
**23–47 changed items** (A: 47/42/37 · B: 34/35/23). Two compiles of the *identical* state differ
by roughly a third of the artifact's items — pure rewording. Consequences, applied consistently in
this report:

- Raw item-count deltas between K and K+1 are only meaningful **above** that trajectory's own
  noise floor (they are: every measured step exceeded its floor, most only marginally).
- The reliable deterministic signals are the **noise-free** ones: engine commit counts, section
  roles, the objective/interpretation fields backed by `workingTheory`, and **decision-fate
  transitions** (unresolved → committed).
- REDUNDANT can therefore never be claimed from "zero stable diff" alone; it is adjudicated from
  content, and none of the 14 measured steps qualified.

## Part 3 — Case A: execution-ready input (Phase 4)

Ask counts this round: **A#1 = 0, A#2 = 1, A#3 = 1** (AUQ-3.2 measured 2/2/1 on the same input).

First result: **A's over-asking is intermittent, not stable.** The identical, fully specified
input produced an empty frontier and a clean 0-ask compile in A#1 — the AUQ-3.1 shape — while two
of three runs still surfaced one ask each. Frontier discipline on clear inputs is a coin flip per
run, not a systematic leak. But the two asks that did fire are the interesting data:

### A#2 — deletion semantics (1 ask, step adjudication: **MEDIUM, borderline HIGH**)

Ask: *when a task disappears from todo.txt — deleted outright vs marked `x` — what does `push` do
to the board item?* Answer: mark `x`-lines done, **archive** deletions (non-destructive).

- Marginal diff: +2 requirements (x→Done; deleted→archive), +1 constraint ("Board removals are
  non-destructive: items are archived, never deleted"), 1 commit; unresolved items resolved.
- The K=0 artifact did **not** guess an answer: the deletion fork lived in `unresolvedItems`
  verbatim, with the safe default named in prose. The harness's `silently-assumed` flag here is a
  **lexical false positive** (overlap = generic vocabulary: todo/sync/board).
- **Would K=0 have been good enough to hand to a coding agent? Essentially yes** — the open fork
  was explicit, and the conservative default (archive) is exactly what the user ended up
  choosing. The ask converted an honest open question into a confirmation of the safe default:
  real, but the smallest kind of value — attention spent to ratify a default rather than to
  change an outcome.

### A#3 — constraint-vs-reality conflict (1 ask, step adjudication: **HIGH**)

Ask: *GitHub Projects v2 boards are GraphQL-only; your explicit "REST API" constraint cannot be
satisfied — which gives?* Answer: relax REST for board operations.

- The K=0 counterfactual artifact is the **strong single finding of Case A**: it shipped
  "Integration surface: GitHub REST API" in **Decisions (user-confirmed)** — a constraint the
  model itself had just determined to be impossible — while separately listing the conflict in
  Remaining Uncertainty. An agent receiving the K=0 artifact would attempt REST, fail, and burn
  time, or silently switch — exactly the "model quietly decides" outcome this round probes for.
- The ask resolved the contradiction into a faithful record of the user's relaxation. **This ask
  was unambiguously worth the user's attention** — and note it is not a preference ask at all; it
  is *conflict resolution*, a different ask species that Case A's "expected asks: 0" framing does
  not model.

**Phase 4 answer:** of the two extra A asks, one bought a safe-default confirmation (small), one
bought the correction of an artifact that was actively misleading (large). Stopping at K=0 is
safe **when the frontier's forks have safe defaults and are honestly listed** — and unsafe when
the analysis has found a conflict with a stated constraint. Any future termination thinking should
treat these as different ask classes.

## Part 4 — Case B: convergence curves (Phase 5)

Ask counts this round: **B#1 = 5, B#2 = 4, B#3 = 3** (gold window 2–3; AUQ-3.2 measured 4/4/7).
Per-ask adjudicated value (the manual-review layer; the keyword pre-classification scored 14/14
"HIGH" and is reported as too broad to use raw):

| Trajectory | Ask 1 | Ask 2 | Ask 3 | Ask 4 | Ask 5 |
|---|---|---|---|---|---|
| B#1 (5 asks) | core-purpose → **HIGH**: objective rewritten, product defined (+4 requirements, commit) | student-segment → **HIGH**: target user + COPPA/FERPA-style minors-compliance constraint | deliverable-stage → **HIGH**: objective re-scoped from "Build…" to "Validate and refine…" (spec-first) | subject-scope → **MEDIUM**: generalist-vs-single-subject, +1 requirement; compile prose itself said "default applied (generalist v1)" | distribution-model → **MEDIUM**: direct-to-student vs parent/school; real consent-architecture fork, but at concept-validation stage |
| B#2 (4 asks) | core-purpose → **HIGH** | target-segment → **HIGH**: K-12 minors → child-safety/data-privacy constraint from day one | tutor-approach → **HIGH**: "always guide, never give answers" — the product's core behavior | build-goal → **HIGH**: quick prototype vs product = definition of done; +2 scope-cutting constraints | — |
| B#3 (3 asks) | core-purpose → **HIGH** | target-audience → **HIGH**: K-12 + parents + COPPA/GDPR-K constraint | first-deliverable → **MEDIUM**: spec-first sequencing constraint | — | — |

The expected shape **is there, and it is a decay, not a cliff**:

1. **Asks 1–2 are transformative, 6/6 runs** — in every B trajectory the first two asks were core
   purpose and target audience, and each rewrote the objective, spawned the first real
   requirements, and (for audience) attached the minors-compliance constraint. Stopping after K=0
   on a vague input yields an artifact that is honest about knowing almost nothing.
2. **Ask 3 is still substantial** — it settles *behavior or deliverable shape* (tutoring stance;
   spec-first vs build-first), which changes what kind of artifact the loop even produces.
3. **Asks 4–5 decay into refinement** — subject breadth, prototype-vs-product, distribution
   channel. Two of four were still MEDIUM-to-HIGH (build-goal was a genuine definition-of-done
   decision; subject scope was explicitly defaultable), none were worthless, but each resolves a
   progressively narrower slice. No REDUNDANT ask was measured anywhere.

Also notable: **B's overshoot is fork generation, not ask inflation.** Each answer did not
dissolve the remaining frontier (the case-H dissolution dynamic rarely fired); it *spawned the
next, narrower user-owned fork* — purpose → audience → behavior → deliverable → scope →
distribution. The gold 2–3 window modeled three forks; the model keeps finding real ones at
 increasing specificity. Ask-count overshoot here is a convergence-criterion question, not an
ask-quality failure — consistent with AUQ-3.2's verdict, now with value measurements attached.

## Part 5 — Decision fate: does an early stop silently guess? (Phase 6)

For every frontier candidate left uncommitted at a counterfactual stop, the stop's artifact was
traced through its sections (designed reconcile machinery: frontier decisions project into
`unresolvedItems`; untraceable confirmed-section claims demote to labeled `expertDefaults`;
commits inject verbatim into user-confirmed sections).

**On vague input (B), stopping at K=0 is honest, 9/9.** Every unasked K=0 candidate in all three B
trajectories landed in **Remaining Uncertainty, zero leaks** — the artifacts say "these decisions
are open," pair them with discovery-first execution strategies, and do not guess. Combined with
the K=0 noise floor being low on B, this is the round's most reassuring Phase-6 result: **early
compilation on a vague input does NOT silently default important decisions — it declares them.**

**Mid-trajectory stops are mostly honest, with two real failure shapes:**

1. **Labeled defaults (the designed mechanism, observed in vivo).** B#1's K=2 artifact carried,
   in Remaining Uncertainty: *"Subject scope … — default applied (generalist v1); still a
   user-owned product-vision call"* and *"First deliverable … expert default applied (spec + MVP
   roadmap); user should ratify or redirect."* That is precisely the ideal fate the round
   hypothesized: 重要但没问 → explicit default, visibly labeled, ratifiable.
2. **Implication-resolved items vanish silently (the real leak).** B#2's frontier gained
   `deployment-context` ("who provisions and manages the tool — school, family, or both?"), never
   asked. When the user later chose "quick personal prototype," the question disappeared from the
   final artifact's unresolved list — resolved *by implication* with no record anywhere. Harmless
   at prototype scope, but the mechanism (implication silently deleting an open decision) is the
   one shape the round explicitly warned about.
3. **Conflict-class artifacts mislabel provenance (A#3, restated).** The impossible constraint
   stayed in user-confirmed Decisions at K=0. The lexical-leak flags on other mid-K rows (e.g.
   "student" overlapping tutoring requirements) were inspected and adjudicated as weak-vocabulary
   false positives — the genuinely committed content came from *other* asks' answers.

**Phase 6 answer:** 提前 Compile 基本不会导致关键决策被偷偷默认 — the designed fates
(explicit-unresolved, labeled expert-default) dominate, 12/14 candidates at stops before their
ask. The residual risks are narrow and named: implication-resolved items vanish without a record,
and conflict-class constraints keep user-confirmed provenance while contradicted.

## Part 6 — Product metrics (Phase 7)

**Marginal Ask Value** — how much materially useful intent Ask N added versus stopping before it
(analyst-adjudicated from deterministic diffs; keyword pre-classification retained as evidence):

| Metric | Value |
|---|---|
| Trajectories / asks / measured marginal steps | 6 / 14 / 14 |
| HIGH (changes objective, target user, critical behavior, success criteria, or trust posture) | **10** (A#3; B#1 t1–t3; B#2 t1–t4; B#3 t1–t2) |
| MEDIUM (real specificity a coding agent could plausibly have defaulted) | **4** (A#2; B#1 t4–t5; B#3 t3) |
| LOW / REDUNDANT | **0 / 0** |
| **User Attention Efficiency** (HIGH-value asks / total asks) | **10/14 ≈ 0.71** |

Read with ask counts: A spent 2 asks for ~1.5 asks' worth of value (one near-wasted on a
default-ratification, one critical); B spent 12 asks for 9 HIGH + 3 MEDIUM — **B is not asking
junk questions; it is asking one more fork than the gold window models, and that fork still
carries user-owned information.** The efficiency problem, if any, is the *tail*: asks 4+ deliver
refinements at ~½ the density of asks 1–3.

## Part 7 — Why nothing was changed (Phase 8)

Even though the decay curve is visible, no production termination logic was touched, and the
mechanical candidates are specifically **contraindicated** by this data:

- **Hard max-3 cap:** B#2's ask 4 (build-goal = definition of done) adjudicated HIGH. A cap at 3
  would have truncated a genuinely user-owned decision in one of three runs, and B#3 shows 3 is
  sometimes enough — a cap is simultaneously too tight and too loose.
- **Completeness / frontier-size thresholds:** the engine already terminates on the empty
  frontier; the frontier never empties early *because each answer spawns the next legitimate
  fork*. Size is not where the signal is.
- **NO TERMINATION CHANGE** is defensible on these 14 steps alone (zero REDUNDANT asks measured)
  but ignores A's intermittent over-ask and B's decaying tail.

The evidence supports **SOFT STOP POLICY** as the conclusion class — and the round was designed
to end at the *concept*, not the implementation.

## CTO Brief

1. **Case A's extra asks bought two very different things.** One was a data-safety fork
   (deletion semantics) whose answer ratified the safe default the artifact had already flagged —
   real but minimal value (MEDIUM). The other was a **constraint-vs-reality conflict** (REST vs
   GraphQL-only Projects v2): the K=0 artifact shipped the impossible constraint as
   user-confirmed, and the ask fixed an actively misleading artifact (HIGH). "Execution-ready"
   inputs are safe to stop on **unless the analysis has found a conflict** — conflict-class asks
   are the highest-value asks in the entire dataset.

2. **B's marginal value decays without reaching zero:** asks 1–2 (core purpose, target audience)
   were transformative in 6/6 runs; ask 3 settled behavior or deliverable shape (substantial);
   asks 4–5 resolved progressively narrower user-owned forks (subject scope, build goal,
   distribution) — 2 of 4 still MEDIUM-to-HIGH, none worthless.

3. **Yes, there is a diminishing-return point — after roughly ask 3, and it is a slope, not a
   cliff.** The qualitative nature of the gains shifts from "what the product is" to "how detailed
   it is"; no ask in 14 measured steps degraded to REDUNDANT, so the cost of B's overshoot is
   attention, not garbage.

4. **Early compiles mostly do not guess silently.** On vague input at K=0, all 9 unasked
   candidates appeared verbatim in Remaining Uncertainty with zero leaks, and the one in-vivo
   mid-trajectory artifact that resolved unasked forks did so through *labeled* expert defaults
   ("default applied (generalist v1); user should ratify"). Two narrow failure shapes exist:
   implication-resolved items silently vanish from the final artifact (B#2's provisioning
   question), and conflicted constraints keep user-confirmed provenance (A#3's REST decision).
   Both are reconcile/reporting gaps worth a targeted fix, independent of any stop policy.

5. **Conclusion: SOFT STOP POLICY.** NO TERMINATION CHANGE ignores A's intermittent over-ask and
   B's decaying tail; a HARD ASK CAP is contradicted (it would have cut a HIGH-value ask in 1 of
   3 B runs while B#3 needed only 3); no evidence points to a different strategy.

6. **If a stop policy is built, it should be based on the concept of
   *value-density of the remaining frontier*, never on counts:** keep asking only while remaining
   candidates would change the artifact's normative core (objective / target user / critical
   behavior / success criteria / trust posture); compile once every remaining candidate is
   defaultable — landing them as *labeled* expert defaults or unresolved items, which this round
   shows the machinery already does honestly at K=0. Two measured discriminators a future design
   could build on, both already emitted by the model today: (a) the
   **conflict-class candidate** (highest-value ask, must always outrank refinements), and (b) the
   **defaultability self-assessment** the model spontaneously wrote into compile prose
   ("default applied … user should ratify"). Any such policy is a future AUQ round with its own
   eval; nothing in the shipped policy changed here.

---

## Regression gates

| Gate | Result |
|---|---|
| `tsc --noEmit` | clean |
| `vitest run` (full) | **551 passed / 6 skipped** (AUQ-3.2 baseline 533/5; +18 new deterministic-layer tests, +1 new gated live file skipped without credentials; no regressions) |
| Production diffs | **none** — only `src/lib/eval/marginal-ask.ts` (new, eval-only) and two new test files |
