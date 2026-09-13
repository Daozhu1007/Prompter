# PV-0A.1 Protocol — Reliability / Semantic Split

Preregistered 2026-09-13, before the first PV-0A.1 run. Commissioned brief:
PV-0A.1 (reliability/semantic split). Parent protocol:
[PV-0A-PROTOCOL.md](PV-0A-PROTOCOL.md) — its case roster, raw wants, proxy
rules, exclusions, blinding conventions and measurement definitions are reused
**byte-identically** and are not repeated here. Everything below was fixed
before any PV-0A.1 result existed.

## 0. The two questions this round separates

- **B0 — product reliability.** Does frozen Prompter v0.17.0, exactly as
  shipped, complete the real open-ended workflows F and R under the current
  provider deployment?
- **B\* — semantic observability.** With *only* the already-diagnosed
  output-budget obstruction removed (eval-only), what does the shipped semantic
  machinery (prompts, schemas, Ask Policy, stopClass, frontier, compiler,
  proxy user) actually do on F and R — and does it beat the frozen A (direct)
  and C (thin-support) results from PV-0A on accepted-result quality or human
  effort?

PV-0A's correction is honored: a small structured-JSON probe is **not** a
health criterion for the real operation (small requests succeeded in 19–22 s
while the real `analyzeIdea` consumed ~35.4k reasoning chars with 0 content).

## 1. Scope

- Cases: **F** (factory pricing backtest) and **R** (S1W listen/unblind prep)
  only. Case P is not rerun; its PV-0A evidence remains the crisp-task
  reference. A and C are not rerun; their frozen PV-0A outputs are the
  comparison anchors:
  - F: `D:\Code\PV0A\sandboxes\caseF\output-A` (A), `output-C` (C)
  - R: `D:\Code\PV0A\sandboxes\caseR\output` (A), `output-C` (C)
- No production file is modified. No prompt, schema, Ask-Policy, stopClass,
  compiler, or proxy change. No version bump. No PV-0B work.

## 2. Condition B0 — frozen product, as shipped

- Engine: shipped `runLlmOperationStream` + `sessionReducer`, shipped defaults
  (`webSearchEnabled: false`, cap = shipped `DEFAULT_QUESTION_CAP`), driven
  headlessly exactly like PV-0A condition B (`tests/pv0a-live.test.ts`
  pattern, new eval-only driver `tests/pv0a1-b0.test.ts`).
- Config: the stored BYOK config `.live-config.tmp.json`
  (openai-compatible / `glm-5.3` / coding endpoint) — the final preregistered
  PV-0A semantic config (parent protocol addendum 5), unchanged.
- Resource contract: **fully shipped** — `STRUCTURED_OUTPUT_TOKEN_BUDGET`
  8192, `OPERATION_TIMEOUT_MS` 300 s ceiling, 90 s idle watchdog, shipped
  internal 3-attempt structured ladder.
- **Attempt policy (PV-0A.1 brief §3): ONE logical operation per case.** No
  driver-level retries (parent addendum 2's 3× policy is deliberately not
  carried over). The shipped internal ladder inside one logical operation is
  part of the product and runs as shipped. A reasoning-budget exhaustion or
  parse failure is a **valid B0 result, not a reason to retry**. Sole
  exception: an external transport failure (connection reset / 429) before any
  generation begins allows at most one narrowly justified replacement attempt.
- Purpose: determine whether the PV-0A failure is reproducible today as a
  current-product reliability problem.

## 3. Condition B\* — semantic unblock diagnostic (non-production)

Everything is semantically identical to B0: same prompts, schemas, engine,
Ask Policy, stopClass, frontier registration, proxy user, compiler, downstream
handoff, provider endpoint and model (`glm-5.3`). The **only** intended
difference is generation room.

### 3.1 Preregistered diagnostic output budget: 32,768 tokens

Chosen from limit inspection and the observed failures only — before any B\*
semantic result existed:

- Provider acceptance probe (2026-09-13, tiny prompt, `glm-5.3`, coding
  endpoint; `runs/a1-probe-limits.json` local): `max_tokens` accepted at
  32768 / 65536 / 98304, rejected at 200000 with
  `max_tokens参数非法：限制数值范围[1,131072]`.
- Observed exhaustion (PV-0A manifest): the real F `analyzeIdea` prompt fills
  8192 tokens with reasoning alone on both models (35,435 chars flash /
  35,432 chars glm-5.3, `finish_reason: length`, 0 content chars); the
  truncated reasoning heads show enumeration still in progress at the cut.
- **32768 = 4× the shipped budget**: comfortably above the observed
  reasoning-only exhaustion with multi-thousand-token room for the JSON
  answer, far inside the provider-safe range. Not tuned after seeing semantic
  results. If B\* still exhausts 32768 with zero content: **STOP that case**
  (record `SEMANTIC_PATH_UNOBSERVABLE_UNDER_CURRENT_PROVIDER`); no escalation.

### 3.2 Eval-only mechanism (non-production, isolated)

The shipped constant has no caller override. The B\* driver
(`tests/pv0a1-bstar.test.ts`) overrides it **in the test module graph only**
via vitest `vi.mock` of `@/lib/llm/operations`, replacing
`STRUCTURED_OUTPUT_TOKEN_BUDGET` with the env-gated value
(`PV0A1_OUTPUT_BUDGET`, refused unless set). Production source is untouched;
the override exists only inside the B\* driver process. The B0 driver contains
no mock machinery at all.

The B\* driver also passes the shipped caller option
`options.upstreamTimeoutMs = 900000` (the parent addendum-4 mechanism): at
4× budget, one attempt can legitimately stream longer than the shipped 300 s
ceiling. This is a resource allowance, not a semantic change, and is recorded
per op.

### 3.3 B\* attempt policy

One semantic trajectory per case (brief §15). The first physical request of
the trajectory is the operation itself — no separate "probe" trajectory is
run beyond one raw observability check at the preregistered budget (see §6).
Trajectories are not rerun because a result is disliked. Multi-turn AUQ
inside one successful trajectory is normal operation.

## 4. Instrumentation (brief §5)

Per operation, both conditions record: logical op, driver attempts, wall ms,
physical request count (from the shipped trace stamping on errors), captured
reasoning chars (shipped `onReasoning` hook), final text length, parse/ok
outcome, budget in force, timeout allowance. Raw provider-behavior probes
(raw fetch, `stream: true`) additionally record finish reason and the API
usage split (`usage.completion_tokens_details.reasoning_tokens`).

## 5. Provider mechanisms observed (investigation ONLY — brief §5)

Recorded 2026-09-13 from probes + upstream documentation; **none** of these is
implemented or used in B0/B\* (using them would change model behavior, i.e.
semantics):

- Reasoning disablement: the API accepts `thinking: {"type": "disabled"}`
  (probe: 0 reasoning chars, 3 completion tokens) vs `{"type": "enabled"}`
  (292 reasoning chars) on `glm-5.3`. Mechanism exists.
- Usage split: `usage.completion_tokens_details.reasoning_tokens` is reported
  per response.
- No separate reasoning-budget / reasoning-effort knob was found beyond the
  enabled/disabled toggle; no separate answer allowance.

## 6. B\* go/no-go observability check

Before each B\* trajectory, ONE raw request replays the case's real
`analyzeIdea` prompt at the preregistered budget (32768). If it yields 0
content chars, the case is stopped (`SEMANTIC_PATH_UNOBSERVABLE...`) without
burning the trajectory. If content is emitted, the full trajectory proceeds.
The check is transport observability only; its output is not scored
semantically.

## 7. AUQ asks: capture and classification (brief §6)

Every question in every B\* trajectory is captured verbatim (question, options,
recommendation, frontier candidate bound, proxy answer, matched rule). Each
ask is classified into exactly one of:

- **REAL_HUMAN_DECISION** — the real recorded task/history contains a genuine
  owner-owned choice on this content (parent §5 rule matched).
- **RETRIEVABLE_OR_INFERABLE** — the answer could reasonably have been
  obtained from available material, research, or agent work.
- **NO_REAL_ANSWER_AVAILABLE** — proxy answered
  「我不确定，请给出你的推荐并说明理由。」
- **QUESTION_CREATED_BY_PROMPTER** — the fork does not materially exist in the
  real task.

Question count itself is not scored; each ask is judged by whether it
plausibly changed the resulting work (downstream consequence recorded).

## 8. Non-answer semantics (brief §7)

When the proxy gives the non-decision reply, exactly what the shipped engine
does next is recorded (kept-unresolved / recommended-with-authority-preserved /
better-follow-up / committed-as-decision / compiled-as-decided). Observed as
evidence; not patched.

## 9. Downstream execution (brief §8)

Any B\* compiled artifact is handed to the SAME downstream executor contract as
PV-0A: fresh ZCode subagent (GLM-5.3-Flash), runner note verbatim
(`docs/pv0/evidence/runner-instructions.md`, "condition B" form: artifact
verbatim + workspace logistics, no hidden context), web search available,
sandboxed to the case directory. Fresh output dirs per the PV-0A hygiene
lesson: `caseF\output-Bstar`, `caseR\output-Bstar`. A/C outputs are not
touched.

## 10. Comparison and decision matrix (brief §9, §11)

For each case: A vs C vs B\* on (a) better accepted-result candidate, (b)
prevented important mistakes, (c) consequential human decisions A/C missed,
(d) downstream execution improvement, (e) human cognitive burden, (f) mere
protocol length. Formatting/spec/intent/execution-planning/execution gains are
reported separately; the only strong positive signal is one that plausibly
affects the accepted result or the user's effort (brief §10).

Decision matrix (verbatim from the brief): outcome A
`NARROW_OR_RETHINK_CURRENT_PRODUCT_PATH`; outcome B / D
`NARROW_THE_PRODUCT_HYPOTHESIS`; outcome C
`VALUE_SIGNAL_BLOCKED_BY_RELIABILITY`; outcome E `CANDIDATE_FOR_PV0B`.
Reliability (B0) and semantic value (B\*) are always reported separately and
prominently; B\* success never erases B0 failure.

## 11. Spec-amplification check (brief §12)

Whether the Case-P phenomenon (artifact-induced wider downstream coverage)
reproduces in F or R, and whether Thin Support could have captured the same
benefit with one sentence; whether clarification / IntentState / AUQ /
compilation were each necessary for it.

## 12. Cost discipline (brief §15)

Maximum expensive attempts: F·B0 = 1, R·B0 = 1, F·B\* = 1, R·B\* = 1 (plus the
§6 observability check per case). No open-ended retries. Downstream runs: one
per compiled artifact.

## 13. Blinding and owner workload (brief §14)

Zero owner interactions during runs. If B\* produces comparable results, a NEW
blind owner review pack presents F (A/C/B\*) and R (A/C/B\*) as randomized
方案一/二/三 with the single question 「哪个结果你真正更愿意拿来继续做？」and no
numeric scoring. P stays available as the crisp reference.

## 14. Evidence and commit policy

Raw evidence local-only under `D:\Code\PV0A\runs\a1\` and the sandboxes; the
PV-0A root layout is otherwise unchanged. Committed: this protocol, the two
eval-only drivers, the three required report documents
(PV-0A1-RELIABILITY-SEMANTIC-SPLIT.md, PV-0A1-OWNER-REVIEW-PACK.md,
PV-0A1-EVIDENCE-MANIFEST.md), and sanitized run records / artifacts for Case R
(Case F artifacts stay local with SHA-256 recorded, as in PV-0A). No factory
figures, ledger data, listening-pack audio, or credentials are committed.
