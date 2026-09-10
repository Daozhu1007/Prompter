# UX-1 Failure Clustering (Phase 11)

Evidence: .ux-live-eval/ux1/*.json + judged/*.verdict.json. N=22 sessions (20 unique + 2 stability reps), single provider/model (GLM-5.3-Flash via coding endpoint), web search ON.

Failure counts below count CASES unless stated. A case can appear in >1 cluster.

## C1. Soft-Stop under-ask (AUQ Ask Policy × Soft-Stop boundary) — the dominant cluster
- 8/16 unique cases judged TOO_EARLY stop; 0 TOO_LATE.
- 14/20 hidden must-ask decision items went unresolved (0.30 resolution rate).
- Mechanism (from verdict notes): the frontier often FINDS the decision but labels it defaultable, so the soft-stop policy compiles. C002 is the cleanest probe: the engine surfaced the 12-column template gap in its own reasoning, then compiled without asking.
- The asymmetry is by design in v0.14.0 (asks only when the blocking frontier is non-empty; absence of stopClass = must-ask). Live effect: under-ask, never over-ask — 0 UNNECESSARY, 0 RE_ASK in 9 asked questions across 22 sessions.

## C2. Compilation authority leakage (Decision commit/authority)
- Silent side-picking on user-vs-reality conflicts: 2/3 conflict cases (C091 offline-vs-AI → pregenerate; C093 zero-maintenance-vs-fresh → free-CI-daily). The artifact NAMES the conflict ("核心矛盾"), picks one branch unilaterally, hardens it into an Expert Recommendation / acceptance criterion, and removes it from Remaining Uncertainty — never asks. C096 proves the engine CAN surface the same shape perfectly when the frontier question fires.
- "user-confirmed" label leakage: 4/16 cases put model-inferred content under user-confirmed/binding headings (11 overreach items total; C006×3, C091×4, C093×3, C010×1). Examples: watering-rhythm defaults, Chinese UI, failure-surfacing requirement — all labeled as if the user said them.
- These are compiler-side (authority protocol enforcement at compile), not AUQ-side.

## C3. Research/Search under-triggering (Research/Search)
- Web search fired in only 2/22 sessions (C010, C093) — but in both it materially sharpened the questions (anti-scraping trade-off; blocked-site costs). The 20-case bank contained ~14 shouldRetrieve-style objective facts; the engine neither asked the user for them (good: 0 misdirected questions) nor searched for most (under-trigger), leaving them to Expert Defaults.
- 1 borderline OBJECTIVE_FACT_ASK classification (C093 "which city") — user-held fact, judge-taxonomy noise, not counted as a product failure.

## C4. Provider/model instability (Provider/Model)
- upstream_timeout episodes touched ~6/22 sessions (~27%), including the very first AUQ-3 smoke (3 consecutive failures → abandoned) and C093 (2 retries). All others recovered on Retry; zero data corruption; error UI correct and honest ("Code: upstream_timeout").
- Throughput drag: sessions average 6–12 min; timeouts add 2–5 min per episode.

## C5. UI/UX
- 1/22: compile step interrupted → workbench auto-navigated home → session resumed compile from scratch on reopen (S1 smoke). Intermittent; not reproduced in 21 subsequent sessions. No other UI defects observed; Settings, Back, Reshuffle, Something else…, Suggested badge all functioned.

## C6. Harness (not product)
- 2 discarded runs: runner transcription of visible input (C001, C003) before switching to verbatim bank-fill.
- IAB wait-transport timeouts ~6× (runner-side polling only).
- Judge taxonomy drift: askNecessity includes counterfactual entries for un-asked decisions; aggregation uses first-askCount entries as the asked set.

## What this cluster structure implies
The two clusters that matter for the next development round are C1 (under-ask at the Soft-Stop/frontier-labeling boundary) and C2 (compile-time authority leakage). C1 and C2 are related: when the frontier defers a decision, the compiler currently resolves it silently instead of routing it to Remaining Uncertainty or a blocking question. Fixing C2 (compile-time guard: never convert a named-but-unresolved fork into binding defaults or acceptance criteria) is independent of AUQ policy and lower risk; C1 needs frontier stopClass calibration against live prompts.
