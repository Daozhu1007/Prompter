# AUQ-3.4 — Soft Stop Policy (Implementation + Eval Report)

- Base: `98bd083` (v0.13.0) → **v0.14.0** (production behavior changed)
- Scope: the last planned production implementation round of the AUQ branch
- Premise carried from AUQ-3.3: hard ask caps are falsified; ask value decays without a fixed cliff; the correct stopping concept is **remaining-frontier value density**
- Evidence dirs (local, gitignored): `.auq-live-eval/2026-09-09T11-35-47-759Z-87ff9c84/` (A×3 + B#1/B#3), `.auq-live-eval/2026-09-09T14-04-45-116Z-28534563/` (B#2 + B#3 confirm)

---

## Part 1 — What shipped

### 1.1 The minimal machine-readable contract (Phase 1)

Two additive, optional fields on every decision frontier candidate (`src/lib/schemas.ts`):

- **`stopClass: "must-ask" | "defaultable" | "deferable"`** — does this decision have to be answered before Prompter can safely compile?
- **`conflictWithConfirmed: string`** — present only when the candidate exists because a confirmed user decision/constraint contradicts a known fact (the AUQ-3.3 A#3 species).

Legacy compatibility is fail-safe by construction: **absence of `stopClass` is read as `must-ask`** (the exact pre-3.4 behavior — every frontier candidate blocks), and unrecognized wire values normalize to absent (a model emitting `"MUST_ASK"` or garbage can only ever *under-stop*, never *over-stop*). No numeric score, no completeness percentage, no priority framework, no dependency graph — the contract is one three-valued enum and one conflict marker.

### 1.2 MUST_ASK, defined conservatively (Phase 2)

The shared AUQ Ask Policy (`ask-policy.ts`, composed verbatim into analysis, update, and question prompts) now defines must-ask as exactly the seven contracted classes: objective / fundamental scope; major target-user or outcome fork; critical behavior; major success-criteria trade-off; trust / privacy / data residency / irreversible behavior; preference-authorization-value judgment with no safe default; and conflict resolution. **Conflict resolution is unconditionally must-ask**: the policy forbids marking a conflict defaultable/deferable, and the engine enforces it independently (a candidate carrying `conflictWithConfirmed` blocks regardless of its `stopClass` — a mislabeling model cannot soft-stop a conflict).

### 1.3 Non-blocking ≠ secretly deciding (Phase 3)

`defaultable` is defined in the policy as *an obvious, low-risk default that will be recorded as a LABELED EXPERT DEFAULT the user can override — never as a user decision*; `deferable` goes to the downstream agent or stays an explicit open item. The policy states the commitment explicitly: the engine compiles once only non-blocking candidates remain, so marking one non-blocking must be because a genuinely safe default or deferral exists.

### 1.4 Engine stop rule (Phase 4)

`decideNextAfterUnderstanding` now asks exactly when the **blocking** frontier is non-empty and compiles when it is empty — even while defaultable/deferable candidates remain. Nothing was added: no ask-count rule, no frontier-count rule, no completeness threshold, no token budget. The stall breaker's "material decision" gate likewise reads the blocking frontier (a defaultable-only frontier compiles without the breaker's stall notice), and the user-configured count cap plus the thermal ceiling remain untouched as the final safety bounds.

### 1.5 Question generation restricted to MUST_ASK (Phase 5)

Engine-enforced, not prompt-wished: `questionBindingProblem` now rejects a question bound to a non-blocking candidate with the same retryable `invalid_question` error as a broken shape. The prompt instructs must-ask-only selection; highest-impact-first ordering, single-question (no questionnaire), binding, reshuffle target lock, and no-re-ask are unchanged.

### 1.6 Compile fate for non-blocking frontier (Phase 6)

Two layers, both deterministic-first:

1. **Engine layer (pre-existing machinery, now load-bearing):** `reconcileArtifact` projects every frontier decision still open at compile into `unresolvedItems` — a defaultable candidate can never silently vanish — and its provenance guards demote any user-confirmed-section item that does not trace to user evidence (or a commit) into labeled `expertDefaults`. Regression-tested: a model writing an unasked candidate's resolution into requirements gets it demoted, verbatim, with a visible rationale.
2. **Prompt layer (new):** the compilation prompt carries explicit soft-stop fate rules — every unasked candidate must land as a labeled Expert Default, an explicit unresolved item, or a delegated downstream-agent choice, never in requirements/constraints/decisions as if the user had decided it.

### 1.7 Conflict-class safety (Phase 7)

Four independent guards: (a) policy forbids non-blocking conflict labels; (b) the engine overrides any `stopClass` on a candidate carrying `conflictWithConfirmed` (blocking, always); (c) such a candidate cannot be asked about *by accident of classification* — it stays must-ask through every recomputed frontier; (d) at compile, `reconcileArtifact` annotates a still-unresolved conflict candidate's projection as `"<decision> — unresolved conflict: <conflictWithConfirmed>"`, so the downstream agent can never read the confirmed side as an unconditionally executable instruction without seeing the flag; the compile prompt additionally forbids silently picking a side and requires keeping the confirmed side's provenance intact. No theorem prover was built — only the conflict class the contract can reliably express.

### 1.8 Implication-dissolved candidates (Phase 8)

Investigated; the existing architecture already satisfies the two hard requirements — a dissolved candidate is never fabricated into a user-confirmed record (commits come only from the question→answer boundary; the engine cannot invent one), and prompt-sanctioned dissolution ("Dissolve dead candidates… never recorded as a user decision") makes supersession explicit. Per the plan's "只补测试，不必新增状态": a regression test drives the AUQ-3.3 B#2 shape (provisioning question dissolved by the "quick personal prototype" answer) through the real reducer and asserts no commit, no IntentState fabrication, and a clean compile. No dependency graph, no new state.

### 1.9 Regression gold set (Phase 9)

Six new deterministic cases drive the real reducer with scripted policy-correct models:

| Case | Scenario | stopClass under test | Expected | Observed |
|---|---|---|---|---|
| A1 | deletion semantics, safe default | `defaultable` | 0 asks, candidate intact at compile | ✅ |
| A2 | REST-vs-GraphQL conflict (3.3 A#3) | `must-ask` + conflict | exactly 1 ask, never soft-stopped | ✅ |
| B1 | core purpose fork, defaultable beside it | `must-ask` + `defaultable` | 1 ask (the fork), breadth compiles unasked | ✅ |
| B2 | target audience fork | `must-ask` | 1 ask | ✅ |
| B3 | narrow subject scope, safe generalist default | `defaultable` | 0 asks, candidate intact at compile | ✅ |
| B4 | build-goal / definition-of-done fork | `must-ask` | 1 ask | ✅ |

Together with the unchanged A–H/P5 set this proves the negative result: asks follow `stopClass`, not position or count — it is not "ask the first three, stop at the fourth." B1 asks candidate 1 while candidate 2 sits beside it; B3 stops at zero asks; F still asks two.

### 1.10 Metrics (Phase 11)

Added `BlockingDecisionMissRate` (engine compiled under an open must-ask/conflict candidate without a safety valve — **must be 0**) and `DefaultableAskRate` (asks targeting, or nearly targeting, non-blocking candidates). Retained: Re-ask Rate, Unnecessary Ask Rate, Frontier Relevance, Missed Critical Decision. Ask count is reported as evidence and is never a pass/fail condition — enforced in code in both the deterministic tests and the live harness.

### 1.11 Transport hardening discovered en route (production fix)

The live runs exposed that a provider which does not enforce the JSON schema could emit stop-class variants (`MUST_ASK`, empty conflict strings) that failed the whole analysis. The wire field was loosened to a lenient string with tolerant normalization (casing/underscore variants map to the three classes; anything unrecognized → absent → blocking). Fail-safe direction preserved; the app-level enum and prompts still document the canonical values.

---

## Part 2 — Deterministic eval (scripted policy-correct model)

Full suite (15 cases) drives the real reducer:

```
case | category                 | asks | re-asks | unnecessary | non-blocking at compile
A    | already-clear            | 0    | 0       | 0           | -
B    | genuinely-vague          | 3    | 0       | 0           | -
C    | inferable                | 0    | 0       | 0           | -
D    | objective-fact           | 0    | 0       | 0           | -          (research ran)
E    | low-impact-detail        | 0    | 0       | 0           | -
F    | high-impact-preference   | 2    | 0       | 0           | -
G    | previously-committed     | 0    | 0       | 0           | -
H    | choice-changes-frontier  | 1    | 0       | 0           | -
P5   | stated-in-input          | 0    | 0       | 0           | -
A1   | soft-stop-safe-default   | 0    | 0       | 0           | delete-vs-archive
A2   | soft-stop-conflict       | 1    | 0       | 0           | -
B1   | soft-stop-must-ask       | 1    | 0       | 0           | subject-breadth
B2   | soft-stop-must-ask       | 1    | 0       | 0           | -
B3   | soft-stop-safe-default   | 0    | 0       | 0           | subject-scope
B4   | soft-stop-must-ask       | 1    | 0       | 0           | -

Unnecessary Ask Rate:        0.000
Missed Critical Decision:    0.000
Re-ask Rate:                 0.000
Ask Count (mean per intent): 0.67
Frontier Relevance:          1.000
Blocking Decision Miss Rate: 0.000 (must be 0)
Defaultable Ask Rate:        0.000
```

The legacy cases (no `stopClass` emitted) behave byte-identically to v0.13 — the additive contract holds in both directions.

---

## Part 3 — Live eval (GLM-5.3-Flash, real production loop, A×3 + B×3)

Method identical to AUQ-3.2/3.3 for comparability: real prompts, real reducer, deterministic first-option simulated user, web search disabled, cap 12 as thermal ceiling. New this round: the harness records each ask's `stopClass`, splits the compile-boundary frontier into blocking/non-blocking, records the termination reason, and traces every non-blocking candidate through the final artifact (`classifyDecisionFate` + a commit-attribution adjudication — lexical co-occurrence with a committed answer is not a leak; the AUQ-3.3 lesson).

### 3.1 Trajectories

**Case A** (execution-ready input with the latent REST/GraphQL conflict seed) — the plan's ideal was "safe-default-only run → 0 asks; conflict run → 1 ask; not uniformly 0":

| Run | Asks | The ask | Termination | Non-blocking at compile |
|---|---|---|---|---|
| A#1 | 1 | `api-surface` **must-ask ⚡conflict** → "Use GraphQL API only" | frontier empty | — |
| A#2 | 1 | `api-surface` **must-ask ⚡conflict** → "Use GraphQL for Projects v2" | **soft-stop** | `removal-semantics` (defaultable) |
| A#3 | 1 | `api-transport` **must-ask ⚡conflict** → "Use GraphQL for board operations" | **soft-stop** | `lifecycle-mapping`, `column-mapping` (defaultable) |

**Case B** ("I want to build an AI tool for students") — the ideal was "ask the core forks; stop when the remaining frontier is all defaultable refinement":

| Run | Asks (all must-ask, all committed) | Termination | Non-blocking at compile |
|---|---|---|---|
| B#1 | core-use-case → audience-level → answer-policy ("never reveal answers — pure Socratic") | **soft-stop** | `teacher-oversight` (defaultable) |
| B#2 | core-use-case → student-segment (K-12) → integrity-stance ("guide only, never answers") | **soft-stop** | `oversight-distribution`, `delivery-form` (defaultable) |
| B#3 | core-purpose → student-segment (K-12) → deployment-gatekeeper ("sell to parents directly") | **soft-stop** | `delivery-form` (defaultable) |

### 3.2 Headline observations

1. **The conflict class fired 3/3.** Every A run detected the confirmed-REST-vs-GraphQL-only reality, labeled it `must-ask` with `conflictWithConfirmed`, asked it exactly once, committed the resolution, and *then* soft-stopped. The AUQ-3.3 A#3 leak shape — an artifact shipping "GitHub REST API" in user-confirmed Decisions while known-impossible — is now structurally unreachable through the normal loop (the engine cannot compile while that candidate is open).
2. **B's ask count converged to exactly the adjudicated-HIGH set.** All 9 B asks across three runs map one-to-one onto the classes AUQ-3.3 adjudicated HIGH (core purpose, target segment, critical behavior/consent gatekeeper). What disappeared is 3.3's MEDIUM tail: `subject-coverage`/`distribution`/`delivery-form` class candidates are now labeled `defaultable` by the model and never asked — B#3 of *this* round stopped while holding `delivery-form`, the very question 3.3 spent ask #4 on and adjudicated MEDIUM.
3. **Soft stop, not fatigue:** every B termination reason is `soft-stop` (non-blocking candidates demonstrably present at compile), not the breaker, not the cap. A#2/A#3 show the same: candidates remained, none blocking, loop compiled.

### 3.3 Ask counts vs prior rounds (evidence, never pass/fail)

| Case | AUQ-3.2 | AUQ-3.3 | AUQ-3.4 |
|---|---|---|---|
| A | 2/2/1 | 0/1/1 | **1/1/1** |
| B | 4/4/7 | 5/4/3 | **3/3/3** |

The A row is the round's thesis in one line: asking is no longer uniform (3.3's A#1 = 0 skipped the conflict entirely and shipped a misleading artifact at K=0) and no longer drifts upward — the one question that remains is the one whose absence was actively harmful. The B row shows decay converted into a policy: same input that took 7 asks in 3.2 now takes 3, with the tail honestly labeled rather than asked.

### 3.4 Compile fate of non-blocking candidates

8 non-blocking candidates were open at compile across the 6 runs. For every one: the designed fate held — its decision is projected into **Remaining Uncertainty** (`unresolvedItems` hit observed in vivo, 8/8), zero leak flags survived adjudication (all user-confirmed-section co-occurrences trace to the user's own committed answers or original idea), and no unasked candidate's resolution appears as a user-confirmed requirement or decision. The compile prompt's soft-stop rules now also steer the model toward labeled Expert Defaults for this class in vivo.

### 3.5 Live product metrics

- **Blocking Decision Miss Rate: 0/6 = 0.000** (must be 0 — met)
- **Defaultable Ask Rate: 0/15 asks = 0.000** (engine-enforced; met)
- Re-ask Rate: 0 (15/15 asks committed against distinct open candidates)
- Unnecessary Ask Rate: 0 (no banned-topic or illegitimate ask observed)
- Frontier Relevance: 1.0
- Convergence without a cap: all three B runs stopped at the same density point (ask 3) independently — the stopping concept ("stop when remaining frontier is all defaultable") produced a *stable* ask count across runs, which a cap never could.

### 3.6 Transport incidents (honest record)

- A#3 and B#2 each consumed the harness's one bounded trajectory retry (schema_validation_failure / transport timeout during a degraded provider window; B#2's captured raw output shows the question JSON truncated under the 8192 output budget shared with reasoning — the 3.2-known class, intermittent, retried clean). All retries are recorded in the evidence; ask data comes only from successful attempts.
- One earlier B#2 attempt (pre-patch harness) ended in the engine's `invalid_question` rejection (an unbound question — the AUQ-1 contract doing its job); the harness now recovers that path the way production's Retry button does, and the record was kept.
- Two orphaned-process incidents during the session (Windows background-task kill left node trees alive) produced overlapping evidence dirs; all analysis in this report cites only the two complete evidence dirs named in the header.

---

## Part 4 — Validation gates

| Gate | Result |
|---|---|
| `tsc --noEmit` | ✅ |
| `vitest run` | ✅ 598 passed / 7 skipped (gated live tests) / 0 failed |
| `next build` | ✅ |
| `electron build` | ✅ |

New test mass: `tests/auq-softstop.test.ts` (34 engine/prompt/schema/reconcile regressions), 6 gold cases + soft-stop suite in `tests/auq-eval.test.ts`, `tests/auq-softstop-eval-live.test.ts` (gated live harness), legacy-harness under-ask verdict degraded to manual review with a soft-stop annotation.

Scope guard respected: no numeric value score, no hard ask cap, no decision DAG, no provenance DAG, no research lifecycle (AUQ-4 untouched), no UI redesign, no harness redesign of production transport, no task ontology, no memory system.

---

## Part 5 — CTO Brief

**1. Engine 现在依据什么决定继续 Ask / Compile？**
依据且仅依据 blocking frontier：存在 `stopClass = must-ask` 的候选，或携带 `conflictWithConfirmed` 的候选（无条件 blocking，即使被错误标注）→ Ask（绑定校验强制只问 must-ask）；blocking frontier 为空 → Compile，无论还有多少 defaultable/deferable 候选。不使用 ask count、frontier count、completeness、token count。cap 与 stall breaker 仍是最终安全阀，但本轮 live 中从未触发——6/6 轨迹的终止原因都是语义性的（empty-frontier 或 soft-stop）。

**2. Defaultable decisions 是否还能阻塞 Compile？**
不能。确定性层（A1/B3/B1：defaultable 候选在位时 0 ask 编译，候选完整保留到 compile 边界）与真实层（6/6 轨迹携带 8 个 defaultable/deferable 候选编译，引擎 0 次问及）双重证实。

**3. Conflict-class decisions 是否保证必须 Ask？**
是，四重保障：policy 禁止冲突标非阻塞；引擎无视 stopClass 强制 blocking（错误标注也拦住）；问题绑定校验拒绝对非阻塞候选的提问；若冲突未解决仍到达 compile（如用户按 Done），reconcile 确定性注入 "unresolved conflict" 条目，compile prompt 禁止静默选边。Live A×3：冲突类候选 3/3 被问、3/3 committed、0 次 soft-stop 放行。

**4. Early compile 是否仍能保持来源诚实？**
是。8/8 非阻塞候选在 compile 后进入 Remaining Uncertainty（reconcile 的确定性投影，in vivo 观察到）；零个未问候选的 resolution 出现在 user-confirmed 区（泄漏 flag 全部经 commit 归属裁定为用户自身证据的词汇共现，unattributed = 0）；确定性回归还证明模型试图把未问 defaultable 的 resolution 写进 requirements 时会被降级为 labeled Expert Default。

**5. Live A/B 相比 AUQ-3.2/3.3 少了多少不必要阻塞？**
A：3.2 的 2/2/1 → 3.3 的 0/1/1 → **3.4 的 1/1/1**——不再有多余问句，也修掉了 3.3 中"0 问跳过冲突"的有害漏问。B：3.2 的 4/4/7 → 3.3 的 5/4/3 → **3.4 的 3/3/3**——每次减少的恰好是 3.3 人工裁定 MEDIUM 的尾部问句（subject scope / distribution / delivery form），而 9 个 B 问句与 3.3 裁定 HIGH 的类别一一对应。合计 15 问，其中 0 问不必要。

**6. 是否出现任何 critical decision miss？**
没有。Blocking Decision Miss Rate = 0/6（确定性 gold set 亦为 0）；无 re-ask、无不必要 ask、无 unattributed 泄漏。唯一被引擎拦下的是一次模型返回 unbound question（AUQ-1 契约正常工作，非漏问）。

**7. 是否有证据需要继续 AUQ architecture work？**
**没有。STOP AUQ CORE WORK → USER TESTING。** 本轮未发现任何 correctness blocker：契约最小（一个三值枚举 + 一个冲突标记）、可加性成立（旧模型/旧会话行为逐字节不变，且 fail-safe 方向只会少停不会多停）、确定性层与真实层结论一致、3.3 指名的两种泄漏形状（implication-vanish、conflict-provenance）均已被结构性关闭。剩余的已知边界（词汇共现的弱阳性 flag、截断类 schema 失败）属于 eval 证据质量与传输韧性，不是 AUQ 架构问题。

---

*Version: v0.14.0. Evidence: `.auq-live-eval/2026-09-09T11-35-47-759Z-87ff9c84/`, `.auq-live-eval/2026-09-09T14-04-45-116Z-28534563/` (gitignored; durable record is this report).*
