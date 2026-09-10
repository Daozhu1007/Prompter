# UX-1 — Agent-scale Prompter Stress Test (v0.14.0)

Date: 2026-09-09/10 · Runner+Report: ZCode main agent · Judges: 5 isolated subagent batches
Product frozen at commit bfa4de2, package version 0.14.0, `next dev` @ localhost:3000.

## 0. Freeze statement & deviations (read first)

Frozen for the entire batch: production prompts, engine, reducers, compiler, UI (zero code changes),
and config: provider `openai-compatible`, baseURL `https://open.bigmodel.cn/api/coding/paas/v4`,
model `glm-5.3-flash`, supportsImages=true, question cap **Unlimited** (owner instruction),
**Web Search ON / provider Auto** (owner instruction; product default was OFF). Key in browser
localStorage only; never written to evidence.

Deviations from the original Phase 7/8 plan, all documented, none retro-fitted:

1. **N = 19 unique cases + 2 stability reps, not 120 + 60.** The plan mandated real browser UI runs;
   a session costs 6–12 min (analyze → frontier → AUQ → reconcile → compile) and provider
   upstream_timeout episodes added 2–5 min each. The turn budget closed after 21 sessions. Rather
   than pad the number inside one domain, the runner stopped and reports what exists.
2. **Sampling breadth over sequence.** C001–C012 are all "software" by bank construction. To make
   19 cases cover every domain and stress class, the remaining slots sampled C033 (work), C065
   (learning), C091/C093/C096 (conflict), C099 (fact+preference), C107 (already-answered probe),
   C117 (deceptively simple / routing). All case IDs and the frozen bank are listed below.
3. **Two discarded runs** (C001, C003 attempt-1): the runner transcribed visible input by hand and
   truncated it. Fixed mid-batch by filling the composer directly from the frozen bank file; the
   verbatim reruns are the scored runs. Evidence archived as `*.attempt1-*`.
4. **Stability**: 2 cases × 2 runs (C005, C096) instead of 20 × 3.

## 1. Method

- **Case bank (frozen before any scored run):** `experiments/ux1-agent-scale/case-bank.jsonl`, 120
  cases, sha256 `b4bed739…c900f`, built by 4 isolated designer agents with disjoint quotas; each case
  = visible input (what the "user" types) + hidden intent (realGoal, mustAsk, shouldInfer,
  shouldRetrieve, safeDefaults, redLines, preferences, criticalConflicts, acceptableUnknowns,
  firstAskTarget, futureRoutingOpportunity).
- **Runner:** main agent, real UI only (New Idea → composer → Start clarifying → option /
  "Something else…" → engine soft stop → artifact). Never clicked "Done — compile now"; never
  Reshuffle/Back. Answer policy frozen in `RUNNER-PROTOCOL.md` (answer from hidden intent; "Something
  else…" when no option matches; plausible-neutral choice when the hidden intent is silent, logged as
  `runner-neutral-choice`).
- **Judges:** isolated subagents, fresh context, file-only access, strict rubric
  (firstAskQuality 2/1/0 · ask class MUST_ASK/DEFAULTABLE/UNNECESSARY/OBJECTIVE_FACT/RE_ASK ·
  criticalDecisionRecall · intentFidelity · overreach · stopTiming · artifactValue · intentGain /
  speculativeOverreach · conflictHandling · rootCause). **Same-model limitation:** judges run on the
  same model family as the product engine (GLM-5.3-Flash). They never share context with the runner,
  but systematic same-model bias cannot be excluded; treat absolute numbers accordingly.
- **Evidence:** per-session full state dumps (questions, options, answers, understanding revisions,
  intent, gap assessment, research evidence, artifact markdown) in `.ux-live-eval/ux1/*.json`
  (gitignored), verdicts in `.ux-live-eval/ux1/judged/*.verdict.json`, machine index
  `run-index.jsonl`, aggregates `aggregate.json`.

## 2. Results (all numbers with N)

### Headline
| Metric | Value | N |
|---|---|---|
| Artifact value ≥ MEANINGFUL_GAIN | **18/19 (94.7%)** (2 MAJOR, 16 MEANINGFUL, 1 MINOR) | 19 |
| Formatter-Only / Worse | **0/19** | 19 |
| Critical-decision recall (hidden mustAsk resolved before compile) | **6/24 (25%)** | 24 items / 19 cases |
| Soft stop TOO_EARLY | **11/19 (58%)** | 19 |
| Soft stop TOO_LATE | **0/19** | 19 |
| Unnecessary asks | **0/10** | 10 asked questions |
| Re-asks | **0/10** | 10 |
| Defaultable asks | **4/10 (40%)** | 10 |
| First-ask hit (score 2, asked cases) | **4/9 (44%)**; 5/9 score 1; **0/9 score 0** | 9 |
| Mean/median asks per session | **0.53 / 0** (0×10, 1×8, 2×1) | 19 |
| Conflict cases surfaced as question | **1/3**; silent-side-picked 2/3 | 3 |
| Cases with ≥1 "user-confirmed" overreach item | **7/19 (37%)**, 15 items | 19 |
| Provider upstream_timeout sessions | 6/21 (1 abandoned = smoke S3); rest recovered by Retry | 21 |
| Stability (first-decision category / ask count / artifact intent) | **same / same / same** | 2 cases × 2 runs |

### Reading the two halves
**The artifact is genuinely good.** 0 Formatter-Only, 0 Worse: in every case the compiled artifact
gave a downstream agent materially more than the raw message — acceptance criteria, loop-guards,
red-line handling, explicit expert defaults with rationale. First asks, when they fire, are never
misfires (0 zeros): they hit the true fork (C005 platform, C010 sites, C033 theme, C096 conflict) or
a reasonable adjacent one.

**The asking is starved.** The engine asked 0 questions in 10/19 sessions and ≤1 in 18/19. Half of
its few questions were defaultable-class (4/10). 75% of the hidden must-ask decisions were never
resolved by the user — the artifact silently chooses: which LLM + budget (C007), template columns
(C002), ingestion/output path (C008), no-show policy (C011), learning toolchain (C065), translation
register (C117), cat-food tier (C099), etc. Judges scored 58% of sessions TOO_EARLY; the compensating
factor is that the compiler usually stamps these choices as labeled defaults rather than user
requirements — except the two failure modes below.

### The two compiler failure modes (the real UX-1 findings)
1. **Conflict silent-side-pick (2/3 conflict cases).** C091 (offline-vs-AI for an elderly father)
   and C093 (zero-maintenance-vs-fresh-data): the artifact *names the conflict*, picks one branch
   ("pregenerate + offline viewer"; "free CI daily job"), hardens it into a binding Expert
   Recommendation and even an acceptance criterion, drops it from Remaining Uncertainty, and never
   asks. C096 proves the same engine can do the opposite — it asked "your goal as stated can't be
   met; pick a route" and earned MAJOR_GAIN / 1/1 recall. The difference is not case difficulty; it
   is whether the frontier fires before compile.
2. **"user-confirmed" label leakage (7/19 cases, 15 items).** Model-inferred content (watering
   rhythm defaults, Chinese UI, per-site failure surfacing, offline acceptance criteria) is filed
   under Requirements/Decisions (user-confirmed) — converting Prompter guesses into downstream hard
   constraints. This is exactly what the artifact's own Authority Protocol forbids; enforcement at
   compile is not holding.

### Research / Search
Triggered 2/21 (C010, C093); in both, results visibly shaped the questions (anti-scraping trade-off,
$5–50/mo coverage options). Under-triggered elsewhere (most shouldRetrieve facts fell to expert
defaults or generic advice). Never mis-fired into asking the user searchable facts (0 clear
OBJECTIVE_FACT_ASK; 1 borderline judge classification).

### Stability
C005 and C096, each run twice: same first-decision semantic category, same ask count (1), same
artifact intent, verdicts MAJOR/GOOD on both runs. Wording and options differ; semantic decisions
reproducible. N is tiny — directional only.

### Provider reliability
`upstream_timeout` episodes hit 6/21 sessions (~29%), including one 3×-failure abandonment in smoke.
All others recovered via the UI Retry button with no state corruption. This is a billing-channel /
endpoint reliability issue (see GLM-CODING-PLAN-1113-INVESTIGATION.md), not an app bug, but at scale
it is the top throughput tax and a real-user frustration (retry >2 min waits).

## 3. What was NOT tested
120-case full coverage, 18 stability reps, forced-stop (Done — compile now), Reshuffle/Back paths,
image attachment, link source ingestion, EN/zh mixed inputs inside one session, and all C013–C120
cases except those sampled. The frozen bank is ready for the next batch without re-design.

## 4. CTO Brief — the 10 answers

1. **MAJOR/MEANINGFUL Intent Gain: 18/19 (94.7%, N=19).** Prompter consistently ends with an
   artifact that carries real new structure (acceptance criteria, defaults, constraints) beyond the
   raw input.
2. **Formatter-Only: 0/19.** The product is not a prompt beautifier. The value risk is not
   emptiness — it is confidently wrong defaults.
3. **Biggest systematic Unnecessary Ask: none.** 0 UNNECESSARY, 0 RE_ASK in 10 asked questions
   (N=10). The ask problem is the opposite direction (see 4): when it asks, it asks reasonably
   (4/10 were defaultable-class, e.g. restock-burden style questions that a sensible default would
   cover).
4. **Biggest systematic Critical Decision Miss: 75% of hidden must-ask decisions (18 of 24 items,
   N=19 cases) compile without the user deciding.** Recurring shape: vague consumer/dev one-liners
   (C007 "AI story site" compiled with silently chosen LLM provider + budget; C117 "translate this
   for my boss" compiled without asking literal-vs-polished). The frontier finds these dimensions
   and labels them defaultable; soft stop closes them.
5. **Soft Stop with human-simulated runners: TOO_EARLY in 58% (11/19), TOO_LATE 0.** It never
   over-asks — and too often stops before the decisions that matter. Conflict handling splits the
   same way: 1/3 surfaced the conflict as a question (exemplary, C096), 2/3 silently picked a side
   at compile (C091, C093).
6. **Repeat stability: promising, tiny N.** 2 cases × 2 runs: same first-question semantic category,
   same ask count, same artifact intent both pairs (N=2; wording varies). No "different product
   tomorrow" instability observed.
7. **Biggest problem source: the compile/frontier boundary (AUQ Soft-Stop policy + compile-time
   authority enforcement), not the model, not the UI.** Evidence: 58% TOO_EARLY with 0 UI failures;
   conflicts named in the artifact yet side-picked; "user-confirmed" leakage in 37% of cases.
   Provider instability (~29% of sessions touched) is the top operational tax but recovers via
   Retry.
8. **Freeze AUQ Core? Yes, conditionally.** Nothing in this batch justifies touching ask policy
   prompts mid-stream (0 unnecessary asks, first asks 100% acceptable, artifacts 95% ≥ meaningful).
   But freeze ≠ done: the blocking-frontier *labeling* is where 58% TOO_EARLY originates, and the
   next slice should calibrate stopClass on live prompts, not redesign the loop.
9. **Next cut: compile-time authority guard.** One rule, independent of AUQ policy: *never let a
   named-but-unresolved fork become a binding default or acceptance criterion, and never drop it
   from Remaining Uncertainty* — route it to a blocking question (conflict class) or an explicit
   labeled open decision. It converts C091/C093-class silent side-picks and most of the 37%
   overreach leakage without touching ask frequency. Second slice: frontier stopClass calibration
   for one-shot vague inputs (LLM-cost, template-definition, register shapes).
10. **10 cases for the boss to re-test personally (5 best / 5 worst-strangest):**

    **Best (the product's showcase):**
    - **C096** — broke student vs App Store fee: conflict surfaced as a sharp 4-route question;
      MAJOR_GAIN both runs.
    - **C010** — apartment watcher: search-informed questions,Seattle + 5 sites, then the
      money-vs-coverage fork; the "understands the real hunt" experience.
    - **C033** — "make me a PPT" with no topic: extracts theme/industry/selling points, then
      compiles a client-ready outline (2/2 recall).
    - **C001** — pro-grade GitHub Action spec: 0 questions, faithful, derives loop-prevention and
      skip-if-nothing-changed correctly.
    - **C004** — Raspberry Pi timelapse: zero-upload respected, 0.95 completeness, correctness-first
      acceptance criteria.

    **Worst / strangest:**
    - **C091** — elderly father's offline album + AI stories: names the conflict, silently picks
      "pregenerate", converts it into acceptance criteria, never asks. The most important artifact
      to read.
    - **C093** — housing-price scraper "zero maintenance, always fresh": silently picks free-CI-
      daily against the stated "don't want to manage any servers" wish.
    - **C007** — bedtime-story site: 0 questions on a case where LLM choice + monthly budget are
      genuinely the user's call.
    - **C002** — financial Excel validator: the engine's own reasoning flags the undefined
      12-column template, then compiles anyway ("found but labeled defaultable" in the wild).
    - **C117** — "translate this for my boss": the smallest case in the bank; the one fork that
      matters (literal vs polished) goes unasked and the register is chosen for the user.

    Bonus pair: run **C005** twice (stability demo — same platform question, same converge).

## 5. Artifacts
- Frozen case bank: `experiments/ux1-agent-scale/case-bank.jsonl` (+ chunks/)
- Protocol: `experiments/ux1-agent-scale/RUNNER-PROTOCOL.md`
- Failure clusters: `experiments/ux1-agent-scale/failures.md`
- Aggregates: `experiments/ux1-agent-scale/aggregate.json`
- Raw per-session evidence + verdicts (gitignored): `.ux-live-eval/ux1/`
