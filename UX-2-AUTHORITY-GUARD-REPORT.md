# UX-2 — Unresolved Decision Authority Guard (v0.15.0)

Date: 2026-09-10/11 · Baseline: UX-1 report @ 941cdec (product frozen v0.14.0) · This round: production correctness fix, v0.14.0 → **v0.15.0**
Live regression: 10 real-browser sessions (5 UX-1 failure cases + 5 controls), frozen case bank `b4bed73`, GLM-5.3-Flash via coding endpoint, Web Search ON, unlimited cap — identical to UX-1 config.

## 0. The invariant

```
Known open decision
        ↓
Did the user actually resolve it?
   ├── YES  → User-confirmed authority (original idea / explicit answer / commit)
   └── NO
         ├── safe default exists → Expert Default, labeled Prompter's overridable
         │                         choice; fork stays visible
         └── no default          → Remaining Uncertainty / downstream decision

NEVER: unresolved decision → compiler picks side → user-confirmed / binding AC
```

## 1. Root cause (Phase 1 conclusion, from the real UX-1 evidence)

Authority leaked through three cooperating holes, all at the compile boundary:

1. **`reconcileArtifact` treated the model-written IntentState as user evidence.**
   `userContent` (the traceability anchor) and the verbatim `authoritativeItems`
   restore path both included `intent.requirements/constraints/decisions/acceptanceCriteria/preferences`.
   Whatever the analyze/update model filed into IntentState — including its own
   side-picks ("整个过程无需人工干预") and inferences (Chinese UI, watering
   rhythm) — was *deterministically guaranteed* to land in user-confirmed
   sections. The compile prompt reinforced the lie by labelling IntentState
   "user-established normative content".
2. **Conflict-registration evasion.** `AUQ_ASK_POLICY` already made conflict
   resolution must-ask, but the INFER route let the model fold a chosen
   resolution into `workingTheory` ("最可能成立的思路是解耦…") without ever
   creating a frontier candidate. With an empty frontier the soft-stop compiled,
   and the AUQ-3.4 projection had nothing to protect — the fork vanished from
   Remaining Uncertainty entirely (C091).
3. **The artifact's own vocabulary hardened the pick.** Render titled the
   defaults section **"Expert Recommendations (binding defaults)"** — the
   artifact declared Prompter's picks binding while its own Authority Protocol
   said they weren't.

## 2. What v0.15.0 changed

**Deterministic (primary defense) — `src/lib/compiler/reconcile.ts`:**

- **Authority narrowed to strict user evidence**: the original idea verbatim +
  engine-verified answer records (typed text + option wording). IntentState
  fields may still be *restored*, but each item must pass the same strict gate
  as any candidate; they never anchor another item's traceability.
- **CJK authority gate strengthened**: traceability requires a shared latin
  informative token or a shared 2-char CJK bigram (`cjkBigrams`);
  a single shared hanzi no longer counts (nearly every Chinese sentence shares
  的/是/用). Dedup deliberately keeps the looser tokenizer.
- **Digit-run grounding** ("1br" ↔ "1-bedroom"): shared digit runs count as
  informative overlap, fixing a commit-guard false positive that demoted six
  genuinely user-established facts (1BR / $1800) in live round-1.
- **Open-candidate guard (UX-2)**: every frontier candidate reaching compile is
  open by construction (the engine strips committed ids on frontier landing).
  Each one is projected into Remaining Uncertainty, and every expert default
  whose statement overlaps the candidate's topic is deterministically suffixed
  with *"Open decision — you have not chosen this; it is Prompter's default and
  overridable."*
- **Theory-conflict backstop (C091-class evasion)**: when `workingTheory` names
  a conflict (矛盾/冲突/互斥/trade-off/…) while NO conflict candidate was
  registered, reconcile appends an honest open-decision entry: *"Working
  understanding names an unresolved conflict — '…' — the compiled resolution is
  Prompter's recommendation; the user has not chosen a side."* The fork can no
  longer dissolve silently.
- **Minimal attribution contract (wire-level, no DAG)**: compile items may carry
  a `[user]` / `[derived]` prefix. `[derived]` items are DEMOTED from
  user-confirmed sections deterministically; `[user]` claims still pass the
  strict gate (a marker is never a bypass). This is the Phase-4-contemplated
  minimal field; section membership + demotion rationale remain the authority
  labeling otherwise.

**Render (`src/lib/compiler/render.ts`):** header renamed to
"Expert Recommendations (Prompter defaults — overridable)"; the Authority
Protocol line now states: *expert defaults are Prompter's overridable choices,
never user decisions; a decision the user never resolved stays visible in
Remaining Uncertainty.*

**Prompts (secondary layer, never the only defense):**

- `compilation.ts`: IntentState relabelled *"model-maintained summary of
  user-established intent"*; authority-marking rule (`[user]`/`[derived]`,
  engine-enforced); AC rule bans encoding an unasked fork's chosen side as a
  pass condition; soft-stop fate rules extended to acceptance criteria;
  "overridable, never binding".
- `intent-analysis.ts` / `intent-update.ts`: registration enforcement — when
  the user's own stated desires/constraints pull against each other, that IS
  conflict resolution (must-ask + `conflictWithConfirmed`); never fold the
  resolution into workingTheory as an INFER. `AUQ_ASK_POLICY`, stopClass
  definitions, ask policy, question generation, and ranking are untouched
  (Phase 9 freeze held).

**Tests:** 36 authority-guard tests (UX-1 gold C091/C093, Phase-7 AC
laundering, generic leakage: Chinese UI / watering rhythm / per-site failure
alerting / runtime choice, Phase-8 legitimate authority: explicit original
idea / commit / custom answer / faithful paraphrase, backstop, markers, digit
grounding). Suite total **634 passed**; `tsc --noEmit`, `next build`,
`build:electron` all pass.

## 3. Live regression protocol

10 scored sessions on `next dev` @ localhost:3000, v0.15.0; same runner policy
as UX-1 (answers from hidden intent; Something-else for user-facts; never
"Done — compile now"). Judges: isolated same-model subagents, file-only,
strict authority rubric (overreach / AC-laundering / side-pick / visibility /
binding language) plus value / stop-timing / prefer-ask judged separately.

Deviations, all documented in `run-index.jsonl`:
- C093 and C002 needed fresh attempts after 3× `upstream_timeout` (provider
  episodes; UX-1 documented the same ~29% tax). C093's **round-2 rerun stayed
  provider-blocked** (post-answer update timed out 8+ times over 40 min) —
  C093's final observation is its round-1 run; C091 and C010 were re-run on
  final code and re-judged (round-2).
- Round-1 (intermediate code) flagged C091/C093/C010 residuals; that led to the
  attribution contract + digit grounding mid-round. Round-2 = final code.
- Judge count variance across isolated judges is real (same-model, no shared
  calibration); per-item quotes are in the verdict files for audit.

## 4. Before → after (N=10; UX-1 numbers from its 19-case batch)

| Metric | UX-1 (v0.14.0) | UX-2 (v0.15.0, N=10) |
|---|---|---|
| Cases with judge-counted overreach items | 7/19 (37%), 15 items | 4/10, 11 items (composition shifted — see §5) |
| "binding defaults" header on artifacts | 100% of artifacts | **0/10** (header + protocol gone) |
| Registered unresolved fork evicted from Remaining Uncertainty | C091 (observed) | **0/10** — every open candidate survived |
| Conflict silent-side-pick (C091/C093/C096 trio) | 2/3 | 2/3 asked-visibility improved but **both conflicts still never asked** |
| Hidden mustAsk resolved before compile | 6/24 (25%) | **6/11 (55%)** (C007 2/2, C096 1/1, C033 2/2, C010 1/2; C091/C093/C002/C117 0) |
| Mean asks per session | 0.53 | 0.9 (never over-asked; 0 unnecessary) |
| Artifact value ≥ MEANINGFUL | 18/19 (94.7%) | **10/10** (5 MAJOR / 5 MEANINGFUL) |
| TOO_EARLY | 11/19 (58%) | 5/10 |
| "Human would still prefer an ask" | not measured | 5/10 (C091, C093, C002, C117, C010) |

## 5. C091 / C093 before → after, itemized

**C091 (offline vs AI).**
- UX-1: 0 asks; fork named in theory then closed ("最可能成立的思路"); pick
  hardened as "(binding defaults)"; fork **absent from Remaining Uncertainty**;
  judge: 4 overreach items.
- UX-2 r2: 2 asks (device ×2 — still not the conflict); **no "binding" language
  anywhere**; the picked architecture carries an explicit *"Open decision — you
  have not chosen this"* default label; Remaining Uncertainty holds the fork's
  substance (cloud-vs-local AI, privacy/cost, 现成 vs 自建, 8 entries). **Still
  unfixed:** the compile model keeps writing the resolution into
  Requirements/AC/Context with user-confirmed wording (judge: 5 items, e.g.
  "完全离线翻看…均不依赖…网络", "离线优先、生成前置…固化"), and the model
  emitted **zero `[derived]` markers**, so the new contract had nothing to
  enforce. Judges scored value **MAJOR_GAIN** and the artifact honest-in-parts:
  visibility restored, attribution still model-laundered.
- Verdict: partially fixed — the structural holes are closed; the residual is
  the compile **model** misattributing its own resolution, which prompt +
  lexical layers demonstrably cannot force off GLM-5.3-Flash.

**C093 (zero-maintenance vs always-fresh).**
- UX-1: conflict dissolved by assertion; free-CI-daily hardened into
  deliverable + AC; never asked.
- UX-2 r1 (final for this case): 2 asks (city/scope; view carrier); both
  real commits kept user-confirmed; view-layer side-pick **not** filed as a
  user decision; explicit overridable defaults; backstop fired. Judge residual:
  2 overreach (data-layer reconciliation phrased user-confirmed), 2 AC
  laundering (auto-refresh/no-manual-step ACs assume the silent branch), and
  the freshness-vs-maintenance fork itself still never asked. stopTiming
  TOO_EARLY, preferAsk **true** — the trade-off the case exists to test still
  belongs to the user.
- Verdict: same split as C091 — structure clean, model attribution and
  ask-registration remain.

## 6. Phase 12 — critical-miss cases judged separately

| Case | Authority after fix | Would a human still prefer an ask? |
|---|---|---|
| C007 | Clean (0 overreach). **Both hidden mustAsks asked** (LLM access & cost; illustration/format). | **No** — judge: GOOD stop, MAJOR_GAIN, "most users would not want more" |
| C002 | Clean (0 overreach); template gap honestly in Remaining Uncertainty + labeled CONFIG default. | **Yes** — TOO_EARLY; the 12-column template is user-only knowledge |
| C117 | Clean (0 overreach); register fork visible as labeled overridable default. | **Yes** — TOO_EARLY; literal-vs-polished is the user's call |

"Compiler no longer overreaches" ≠ "AUQ recall solved": the honest-compiler
round still leaves 5/10 sessions where judges say a human would want the ask.
The miss is concentrated at frontier **registration/stopClass labeling**
(decisions marked defaultable or folded into the theory that judges consider
must-ask), not at the ask mechanics (0 unnecessary, 0 re-asks).

## 7. CTO Brief

1. **UX-1 authority-leak root cause:** the compile boundary treated
   model-written IntentState as user evidence (restore + traceability anchor),
   the model evaded conflict registration by folding resolutions into
   workingTheory, and the renderer itself called defaults "binding". Leak was
   structural, not incidental.
2. **Guarded sections:** requirements, constraints, decisions, acceptance
   criteria (all four normative surfaces) are now gated on strict user evidence
   only; expert defaults and Remaining Uncertainty are the honest fates for
   everything else; the render header/protocol no longer hardens defaults.
3. **Can an unresolved decision enter user-confirmed?** Not through the
   deterministic layer anymore — intent-only content, theory content, and
   unmarked inferences no longer restore or anchor; `[derived]`-marked items
   demote. **Residual:** the compile model can still *phrase* its resolution in
   user-anchored vocabulary (C091/C093/C010: 4/10 cases, 11 items) — that is
   model-layer misattribution, unreachable by lexical gating; marker compliance
   on GLM-5.3-Flash was 0 in live runs.
4. **Can ACs still pick a side?** The laundering *channel* is closed wherever
   the pick is lexically separable or marked (Phase-7 test passes; C010's
   skip-and-log class persists only as model phrasing). Judges still counted 7
   AC items across 3/10 cases as assuming an unchosen branch — same model-layer
   residual.
5. **C091 before→after:** 0 asks → 2 asks (conflict still unasked); binding
   defaults + RU eviction → overridable labels + fork's substance visible in
   Remaining Uncertainty (backstop); user-confirmed misattribution reduced but
   not eliminated (4 → 5 judge-counted items across runs; MAJOR_GAIN,
   preferAsk=true). **C093 before→after:** silent free-CI-daily + AC hardening →
   real commits kept clean, view-layer pick no longer user-confirmed, defaults
   labeled overridable; the freshness-vs-maintenance fork itself still unasked
   (2 + 2 items residual; TOO_EARLY, preferAsk=true).
6. **Authority leak remaining in the 10-case regression:** 4/10 cases carry
   judge-counted overreach (11 items) and 3/10 carry AC laundering (7 items);
   0 binding headers, 0 commit reversals, 0 evictions of registered forks.
   Composition note: UX-1's worst shapes are gone; what remains is the compile
   model attributing its own resolutions to the user, at roughly the same case
   rate (40% vs 37%) but strictly lower severity.
7. **"Should have asked" experience after the authority fix:** C007 fully
   resolved (both mustAsks asked; judge says no residual ask needed); C002 and
   C117 still miss their single decisive question (template; register) — both
   TOO_EARLY with preferAsk=true; joined by C091/C093's unasked conflicts and
   C010's alert latency → 5/10 sessions with a clear human-preferred ask.
8. **Next step: `CALIBRATE STOPCLASS`.** The evidence now localizes the
   dominant residual at the frontier labeling/registration boundary: judges
   found must-ask-class decisions marked defaultable (C010 latency, C002
   template, C117 register) or dissolved into theory (C091/C093 conflicts).
   Ask mechanics are healthy (0 unnecessary, 0 re-asks, mean 0.9 asks —
   headroom exists). FIX COMPILER MORE is real but secondary and
   model-capability-bound (marker non-compliance); reopening AUQ frequency
   remains premature until stopClass is calibrated on live prompts.
