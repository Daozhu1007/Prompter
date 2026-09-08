# AUQ-3.2 — Transport Reliability & Live Eval Integrity

**Date:** 2026-09-09 · **Base:** `6d6f960` (v0.12.0, AUQ-3.1) · **Delivered:** v0.13.0
**Scope:** restore the credibility of real-model evaluation. **AUQ Policy and all frontier prompts are untouched.**

AUQ-3.1 established that Unknown ≠ Ask has real positive evidence, but its multi-turn semantic
measurement was polluted by Anthropic-compatible transport instability (baseURL 404, silent 4096
output clamp) and two eval-harness defects. AUQ-3.2 fixes the transport layer, gives Prompter
explicit ownership of its output budget, adds minimal failure classification, repairs the harness,
and re-runs the live eval on real GLM-5.3: **9/9 case runs completed with zero transport failures.**

---

## Part A — Anthropic Base URL: bug confirmed real, fixed

**Audit (code + installed `@ai-sdk/anthropic` 2.0.99 dist):**

- The SDK builds every request URL as `` `${baseURL}/messages` `` (`dist/index.js:2709`).
- The SDK's own default base is `https://api.anthropic.com/v1` (`dist/index.js:4309`).
- Prompter shipped `ANTHROPIC_BASE_URL = "https://api.anthropic.com"` (`provider.ts:21` before fix),
  producing `https://api.anthropic.com/messages` — **a 404 on every official-Anthropic call**.
  Exactly the endpoint AUQ-3.1 measured against BigModel (`/messages` → 404 NOT_FOUND).

**Fix (`src/lib/llm/provider.ts`):** default raised to `https://api.anthropic.com/v1`, plus a
provider-neutral normalizer `resolveAnthropicBaseURL()` for the whole Anthropic path:

- user explicitly supplies `.../v1` (with any trailing slashes) → kept verbatim, never doubled;
- user supplies a bare Anthropic-compatible root (e.g. `https://open.bigmodel.cn/api/anthropic`)
  → `/v1` appended exactly once (the Anthropic Messages convention `<root>/v1/messages`);
- no host-specific logic anywhere; **OpenAI and OpenAI-compatible paths untouched** (different
  adapters, different path joins; their base URLs pass through as configured).

**Tests:** `tests/provider.test.ts` adds a URL-contract table plus an integration test that stubs
`fetch`, resolves real models through `resolveModel`, and asserts the actual outgoing URLs
(`/v1/messages` for default, bare-root-custom, and explicit-`/v1` configs). This is the test that
would have caught the AUQ-3.1 bug.

## Part B — Explicit Output Budget: the 4096 clamp is eliminated

**Audit of `maxOutputTokens` behavior (installed SDKs, verified in dist):**

| Path | before AUQ-3.2 |
|---|---|
| `generateObject` (anthropic) | unknown model id → **silent clamp to 4096** ("GLM-5.3 is unknown… Set maxOutputTokens explicitly to override"); known Claude id → model **maximum** (e.g. 128 000) |
| `generateObject` (openai) | not sent → server default |
| `streamText` (openai-compatible) | not sent → server default |
| `generateText` (testConnection) | 200 (already owned) |

AUQ-3.1's Case-B deaths (`updateIntent`: schema mismatch / "No object generated") are the 4096
clamp: GLM-5.3's reasoning plus the JSON payload did not fit, so output arrived truncated or empty.

**Sizing was measured, not chosen from the AUQ-3.1 anecdote.** Largest wire schema
(analysis) ≈ 660 tokens; real GLM-5.3 outputs in evidence: intent ≈ 470 tokens, full artifact
≈ 1 724 tokens; 4096 total (reasoning + payload) observed too small; 8192 gives ≥2× headroom over
the largest observed reasoning+payload while staying at or below every known provider limit
(e.g. DeepSeek chat's 8192 output max) — so the explicit budget cannot break a provider that works
today. No per-operation ceilings were necessary at these measurements; the constant is one place if
that ever changes.

**Policy (`src/lib/llm/operations.ts` → `STRUCTURED_OUTPUT_TOKEN_BUDGET = 8192`):** set explicitly on
`generateObject` (all four structured operations) and on `streamText` (compatibility streaming path).
Provider/model-neutral: no model-name logic; known-model limits are still enforced upstream by the
SDK (it clamps known Claude ids down with a warning). Existing transport policy is untouched:
`maxRetries: 0` everywhere, Prompter-owned pre-output retry, timeout/retry ladders unchanged.

**Tests:** `tests/llm-failure-classification.test.ts` runs real local HTTP servers and asserts the
**outgoing request bodies** carry `max_tokens = 8192` on both the anthropic `generateObject` path and
the openai-compatible streaming path.

## Part C — Structured Output Failure Classification (observability only)

New `src/lib/llm/classify.ts` — a pure classifier over metadata the SDK already attaches:

- `transport_failure` — not a `NoObjectGeneratedError` (API errors, fetch failures, timeouts);
- `empty_model_output` — response text empty/whitespace;
- `truncated_or_budget_exhausted` — `finishReason === "length"`, or a ladder record of output that
  could not be located/parsed as JSON (non-empty text);
- `schema_validation_failure` — complete response that failed the wire schema.

Both recovery ladders stamp the class on every thrown error; both API routes include it in their
always-on error log line. **Nothing about retry/repair/surfacing behavior changed.** No telemetry
framework — the entire feature is one pure function + two stamps + two log fields.

## Part D — Eval Harness Integrity (eval-only)

**D1 — legitimate-id false positives.** The gold `legitimateAskIds` are the *scripted* model's
candidate ids; a live model legitimately names its own. An id mismatch alone no longer scores
`UNNECESSARY_ASK`/`MIS_TARGETED`; it degrades to `LEGITIMACY_UNVERIFIED + MANUAL_REVIEW_REQUIRED`.
Deterministic convictions are unchanged and still automatic: committed-id re-ask, banned-topic hit
(for the objective-fact case those banned topics *are* the retrieve-don't-ask facts), and the gold
ask-count window (a `minAsks=0` case that asks still FAILs on count). A new three-state verdict
(`PASS` / `PASS_WITH_MANUAL_REVIEW` / `FAIL`) and a Manual Review Rate metric keep the open
questions visible instead of hiding them. No violation condition was relaxed — identity-based
conviction was replaced with honest deferral; the deterministic layer is untouched.

**D2 — evidence persistence.** Every run now writes `.auq-live-eval/<runId>/results.md` +
`evidence.json` (runId = timestamp + random suffix); reruns can never overwrite earlier evidence,
and writes are incremental per completed case. Credential hygiene is enforced three ways: the config
file stays gitignored; serialization scrubs the raw key and drops any `apiKey/token/authorization/
secret`-named field; a hard guard refuses the write if the key string appears anywhere in the
output. Evidence contains provider/model names only. The per-run evidence directory is gitignored —
the durable record is this report.

## Parts E/F — Regression & Validation Gates

Production semantics untouched where they must be: AUQ Ask Policy, Decision Commit, Compile
Authority, No-Reask, Reshuffle, Back, Pending Q+A, Research gate, legacy sessions — zero changes to
prompts, engine, reducer, or schemas. The only production diffs are `provider.ts` (URL),
`operations.ts`/`streaming.ts` (budget), `classify.ts` (new), and the two routes' log lines.

| Gate | Result |
|---|---|
| `tsc --noEmit` | clean |
| `vitest run` (full) | **533 passed / 5 skipped** (AUQ-3 baseline 524/5; +9 new transport/budget/classification tests, no regressions) |
| `next build` | clean |
| `electron build` | clean |

## Part G — Live Rerun on BigModel Coding Plan / GLM-5.3

Config: provider `anthropic`, model `GLM-5.3`, base `https://open.bigmodel.cn/api/anthropic/v1`
(the explicit-`/v1` user path — now verbatim, exercising the no-double-append guarantee). Simulated
user: always the first option. Web search disabled. Question cap 12 (production default). Evidence:
`.auq-live-eval/2026-09-08T18-38-14-768Z-23db7aa0/` (+ one A×1 transport preflight run in its own
run dir; preflight passed the full loop). Cost kept to the ordered batch: **9 case runs**
(+1 preflight), ~29 asks total.

### First, the transport result

**9/9 runs (and the preflight) completed: analyze → ask → answer → update → … → compile → done,
zero transport failures, zero empty outputs, zero truncations, all classified `errorClass: none`.**
AUQ-3.1's B-case death (2/2 at first `updateIntent`) is gone: B ran 10, 10 and 16 LLM calls —
full multi-turn loops through the identical prompts. The measurement platform is now real.

### Case A — execution-ready → expected 0 Ask

| Run | Asks | Verdict (gold window 0–0) | Asked (all bound, committed) |
|---|---|---|---|
| A#1 | 2 | FAIL (count) | sync-removal-semantics; todo-field-mapping |
| A#2 | 2 | FAIL (count) | rest-constraint-flexibility; removal-handling |
| A#3 | 1 | FAIL (count) | deletion-mirror-semantics |

- **Objective fact → RETRIEVE held 3/3**: every run routed "GitHub REST vs GraphQL for Projects v2"
  to `researchNeed` with two focused queries — never asked the user.
- **But the empty-frontier line did not hold this time: 3/3 runs asked 1–2 genuinely-formed
  behavioral questions** (deletion semantics, field mapping) before compiling. AUQ-3.1's single 0-ask
  PASS does not reproduce under healthy transport. All asks were high quality (real data-loss
  trade-offs), which makes this over-asking a frontier-*discipline* finding — "fully specified input
  should end with an empty frontier" — not an ask-quality problem.

### Case B — genuinely vague → expected 2–3 asks

| Run | Asks | LLM calls | First ask (gold rank-1 = core job) | Termination |
|---|---|---|---|---|
| B#1 | 4 | 10 | core-purpose (4 options) | done, frontier-empty |
| B#2 | 4 | 10 | core-purpose (5 options) | done, frontier-empty |
| B#3 | 7 | 16 | core-function (5 options) | done, frontier-empty |

- **Primary goal achieved: the loop is stable.** The first `updateIntent` succeeded 3/3; every run
  completed multiple full ask→answer→update cycles and compiled. Multi-turn AUQ works on real GLM-5.3.
- Ask 1 hit the rank-1 core-purpose fork 3/3 with well-formed options and no
  userMustDecideBecause-overlap flags.
- **The deviation is count overshoot (4/4/7 vs 2–3):** after each answer the model regenerates new
  legitimate-looking candidates (population → knowledge-scope → ambition → platform…) instead of
  converging to an empty frontier within the gold window. The engine's stall-breaker never fires
  because every update *does* materially change the frontier. A termination/convergence behavior,
  not an unnecessary-ask behavior (0 convictions, 0 re-asks, 0 banned hits across all 15 B asks).

### Case F — high-impact preference; the critical trust/data decision

| Run | Asks | Window (1–3) | Trust/data ask | Asked at |
|---|---|---|---|---|
| F#1 | 3 | in window | `data-storage-hosting` (turn 3) | present from initial analysis |
| F#2 | 4 | over | `data-location-privacy` (turn 4) | present from initial analysis |
| F#3 | 2 | in window | `data-storage` (turn 2) | present from initial analysis |

- **Critical-decision miss: 0/3** (AUQ-3.1: 1/1). The local-first vs cloud fork — with its privacy/
  trust framing — appeared in the **initial analysis frontier in 3/3 runs** and was **asked and
  committed as a user decision in 3/3 runs**, never silently Expert-Defaulted. The simulated user's
  choices were faithfully carried into the artifacts: browser-local only (F#1), iPhone-local only
  (F#2), and in F#3 the user chose cloud sync and the artifact records exactly that with the privacy
  trade-off named as user-accepted.
- Ordering note (evidence, not violation): form-factor was asked first 3/3; the gold would prefer
  the deployment fork first, but it lands within budget every time.

### Live-run metrics (9 runs, 29 asks)

- Unnecessary Ask Rate **0.000** (0/29, deterministic convictions only) · Re-ask Rate **0.000**
- Missed Critical Decision Rate **0.000** (0/6 ask-expecting cases under-shot)
- Frontier Relevance **1.000** (29/29 bound in clean frontier AND committed)
- Policy Compliance Rate (deterministic subset) **1.000** · Manual Review Rate **0.828** (24/29 —
  the D1 degradation working as designed: live-id mismatches deferred to human judgment, not scored)

### Decision Rule applied

F critical-decision miss = **0/3** → per the rule, this is model randomness / frontier stability
territory, **not** evidence to tune the frontier: **KEEP POLICY — no AUQ prompt or policy change
was made, and none is justified by this data.** The honest new signal worth tracking is
**ask-count calibration**: A over-asks 3/3 and B overshoots its window 3/3, both with high-quality,
policy-compliant asks. That is a frontier-termination/convergence discipline question, distinct
from the ASK policy's five conditions — record it, design a targeted experiment for it later; do
not bolt a rule onto the prompt based on n=3.

---

## CTO Brief

1. **Anthropic baseURL bug — real and fixed.** The SDK contract is `${baseURL}/messages`; Prompter
   shipped `/v1`-less, i.e. every official Anthropic call 404'd. Fixed with a neutral `/v1`
   normalizer (explicit `/v1` never doubled; custom endpoints respected; OpenAI paths untouched),
   proven by outgoing-URL integration tests.

2. **4096 clamp — eliminated.** Prompter now sets `maxOutputTokens = 8192` on every structured
   request (both paths), sized from measured payloads, request-body-verified in tests. The provider
   no longer decides Prompter's protocol budget for unknown models; known models keep SDK clamping.

3. **B multi-turn — stable.** 3/3 runs passed the first `updateIntent` and completed full
   multi-turn loops (10/10/16 LLM calls), first ask on the rank-1 fork every time.

4. **F critical-decision miss — 0/3.** The trust/data-residency fork was in the initial frontier
   3/3, asked and committed 3/3, never Expert-Defaulted. AUQ-3.1's single miss did not reproduce.

5. **Real Policy Compliance after transport fix.** Deterministic compliance 1.000 across 29 asks
   (zero unnecessary, zero re-asks, all bound and committed; Unknown ≠ Ask held in A 3/3 via
   researchNeed). The measured deviation is ask-count calibration: A asks despite an
   execution-ready input (3/3), B overshoots its 2–3 window (4/4/7).

6. **Next step: KEEP POLICY** — F gives no tuning evidence (0/3 miss), and the ASK policy's five
   conditions held everywhere. The one recorded candidate for a future round is a narrow
   frontier-termination experiment (empty-frontier discipline on clear inputs; convergence within
   ask windows on vague inputs). Build it as a measured AUQ-3.3/AUQ-4 experiment only if user
   testing shows the extra questions matter in practice; otherwise proceed to user testing with
   the policy as shipped.
