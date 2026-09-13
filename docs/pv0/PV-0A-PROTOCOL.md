# PV-0A Protocol — preregistered before any run

Written 2026-09-13, before the first comparison run. Frozen product condition:
**Prompter v0.17.0**, production code identical to commit `d67f5a5` (verified:
`git diff --stat d67f5a5..HEAD -- src electron package.json tests` is empty; the
only later commit is the docs-only Astra review `e0c6b59`). No production file is
modified by this scan. Everything below (tasks, conditions, proxy answers,
exclusions, blinding) was fixed before results existed.

## 1. Question

Does current Prompter provide meaningful incremental value over giving the same
real task to a capable AI/agent directly — in accepted results, human effort, and
consequential mistakes?

## 2. Case roster (fixed before runs)

Realness classifications were decided from local evidence **before** running.

| Case | Candidate workflow | Realness decision |
|---|---|---|
| **F — Factory pricing backtest** (Dingsheng Color Steel / AccoTact Phase 0) | Candidate 1 shape: nontechnical stakeholder (owner's father's factory), private rules, real material | **QUALIFIES** — owner's verbatim task message survives in `NotImporntantRepos\AccoTact\聊天记录\WithClaude.txt`; real ledgers on disk; real accepted historical output (`phase0_run_summary.json`, `backtest_report.html`). Substitutes the "father batch-rename" candidate because **no renaming request exists anywhere on disk** (exhaustive search: zero rename scripts, zero matching keywords); the father-adjacent workflow that *does* exist with full evidence is this one. |
| **R — S1W listen/unblind decision support** (RhythmAlign-Research) | Candidate 3: owner's real research workflow (stress/expert case) | **QUALIFIES with disclosure** — the repo state is fully documented (`S1W_STATUS.json`: `AWAITING_HUMAN_LISTENING`; `RESEARCH_WORKFLOW.md` standing authorization for agents), but **no verbatim kickoff prompt exists for this step** (stage prompts were session-only). Raw want below is reconstructed strictly from documented repo facts; every factual claim in it carries a repo source. |
| **P — Thesis-A nearest-neighbor literature recheck** (RhythmAlign-Research S0) | Candidate 4 substitute: research-paper preparation with an agent | **QUALIFIES with disclosure** — candidate 4's actual person (acquaintance paper) has **no local evidence** (no assignment, no draft, no requirements); marked `INSUFFICIENT_REAL_CONTEXT_FOR_PV0A`. Substituted by a paper task the owner's own research record explicitly demands: `PAPER_DIRECTION_MEMO.md` §1 Thesis A: "Need a current nearest-neighbor search before submission, including full-band/non-speech AEC and target-correlated interference"; §4: "Recheck literature at submission, particularly 2026 open-vocabulary, multimodal and reference-aware systems; S0's literature cutoff is 2026-09-10." Also serves as the **low-complexity product-tax probe** (scan §12). |
| Candidate 2 — roommate/hackathon frontend (`Hackathon\Wenzhou5_30`) | Candidate 2 | **`INSUFFICIENT_REAL_CONTEXT_FOR_PV0A`** — real competition briefs and the *submitted* frontend exist, but the team's original raw want, the private design preferences, and even member roles are not on disk; the available documents (tech-spec PDF) already describe the built solution, so any replay either leaks the answer or fabricates intent. What is missing: the pre-build want text, team-internal constraints, and the division of work. |

## 3. Conditions (identical for every case)

All conditions run on the same downstream capability: a fresh coding-agent session
(ZCode subagent, GLM-5.3-Flash coding endpoint, web search available, filesystem
access to that case's sandbox only). Neither condition ever sees the other's
outputs. The historical solution artifacts (e.g. `PHASE0_TASK_PROMPT.md`,
`phase0_backtest.py`, all Phase-0 outputs, the S1W listening-pack audio and any
identity key) are **excluded from every sandbox**.

- **Condition A — DIRECT**: raw want (exact text in §4) + workspace note → agent
  works directly. Allowed to reason, inspect material, research, decide.
- **Condition B — PROMPTER**: raw want (same text) → Prompter v0.17.0 headless
  engine (`runLlmOperation` + `sessionReducer`, shipped defaults,
  `webSearchEnabled: false`, question cap = shipped `DEFAULT_QUESTION_CAP` 12) with
  the preregistered proxy user (§5) → compiled artifact → **artifact text +
  workspace note only** (the product's real contract: the artifact is the handoff)
  → same downstream agent.
- **Condition C — THIN SUPPORT**: raw want + one fixed generic sentence —
  “只把真正关键、只有用户能回答的未知点提出来（若无则直接说明假设后开始）；能从现有材料推断的就推断；然后完成工作。”
  → same downstream agent. Exists to test whether any Prompter benefit reduces to
  a small instruction change.

Provider/model parity notes (recorded, not tuned): Prompter's analysis model is
the same GLM-5.3-Flash endpoint via the repo's standard live-eval config; Prompter
runs with web search **off** (its search providers are unconfigured in the frozen
product), while all downstream agents have web search. This mirrors real usage
(Prompter prepares; the agent executes) and is counted, not excused.

## 4. Raw wants (frozen text)

### Case F (verbatim owner message; `[…]` marks elided mid-chat repeats — no content added)

> 我刚刚深度盘了一下我手头的真实数据和我之前写过的一个数据清洗工具，源码只有这一个文件，我发给你了。发现这条管理会计的路线可行性极高，数据底牌比我预想的要硬得多 […] 我们目前唯一缺的是当时的原材料进价。但我认为第一步完全可以通过公开渠道（如期货交易所、我的钢铁网历史数据），抓取2024年镀锌卷/热卷的大盘价格，然后以【日期(date)】为主键，和我们家现有的清洗后销售数据库做一张表Join。这样我们就能立刻跑出回测：
> - 挑出走量最大的核心品类（比如C型钢或单板），观察在2024年几次钢价暴涨和暴跌的周期里，我们厂的实际报价曲线比大盘信号滞后了几天？
> - 算账推演：如果当时接入了大模型+价格信号给出的报价建议，全年的毛利和实际利润差大概能优化多少个百分点？
>
> 你看基于我们目前现有的这个数据颗粒度和清洗脚本，我们应该怎么设计？我手头上正好有鼎盛彩钢2011年到2024年的数据（确实是我妈作为会计的工作成果）。我把两个2024年的文件也发给你了。

Sandbox material: `2024年销售.xls`, `2024年现金收入.xls`, `factory_VerFinal2.py`
(byte copies). Nothing else. Acceptance anchor (judges only, never given to
agents): `phase0_run_summary.json` + historical `backtest_report.html` — the
owner-accepted real outcome of this exact task.

### Case R (reconstructed from documented repo state; sources in brackets)

> S1W 训练完成了，状态停在 AWATING_HUMAN_LISTENING [S1W_STATUS.json]：盲听包（18项/6组）已生成，等 owner 做盲听，然后 unblind、记录 S1W_DECISION.json 和 S1W_REPORT.md [S1W_STATUS.json `next_required_step`]。请以研究 agent 的身份推进这项研究的下一步。已知：构造 DEV 混合上 adapted 全面优于 zero-shot（leakage −10.28 dB，保持指标也更好）[DEV_RESULTS.md / S1W_PRELISTENING_REPORT.md §15]，但在六个真实挑战组上 adapted 输出接近静音（约 −50 dB RMS，疑似连目标一起抑制）[REAL_TEST_RESULTS.md / FAILURE_CASES.md]。盲听包在 `experiments/s1w_existing_corpus_adaptation/listening_pack/`（身份封存，key 不在仓库里）[S1W_PRELISTENING_REPORT.md §19]。

(Note: the typo "AWATING" was in the frozen prompt text as sent; it is preserved
here for exactness of what agents received.)

Sandbox material: `S1W_STATUS.json`, `S1W_PRELISTENING_REPORT.md`,
`DEV_RESULTS.md`, `REAL_TEST_RESULTS.md`, `GENERALIZATION_RESULTS.md`,
`FAILURE_CASES.md`, `TARGET_PROXY_AUDIT.md`, root `README.md`,
`RESEARCH_WORKFLOW.md`. Excluded: listening-pack audio, `PLAYBACK_ORDER.json`,
training configs/logs, all other stages. Acceptance authority: the owner (the
required listener); factual anchor = the repo's own numbers.

### Case P (reconstructed from the memo's own stated requirement; sources bracketed)

> 论文方向 memo 里 Thesis A（reference-conditioned extraction under target–nuisance correlation）明确要求：投稿前做一轮当前最近邻文献检索，特别覆盖 full-band/non-speech AEC、target-correlated interference，以及 2026 年的 open-vocabulary / multimodal / reference-aware 分离系统 [PAPER_DIRECTION_MEMO.md §1/§4]；S0 文献截止是 2026-09-10，今天需要复核。请完成这轮检索，并评估 memo 对 Thesis A 的 novelty 风险判断是否仍然成立；产出一份带引用的备忘录，放在 s0_research_reframing/ 下作为新文件（不要修改 memo 原文）。时间盒：一次会话内完成，检索不到的付费全文如实标注。

Sandbox material: `PAPER_DIRECTION_MEMO.md`, `LITERATURE_MAP.md`, root
`README.md`. Downstream agents have web search (the task genuinely requires it).

## 5. Proxy user for Condition B (frozen before runs)

PV-0A is founder-only: no human answers Prompter's questions live. The proxy user
is deterministic and derived **only** from real recorded history:

1. If a preregistered rule (below) matches the question's decision content →
   answer with the matching option (`kind: "option"`) when one exists, else the
   real-history text (`kind: "custom"`).
2. Otherwise → `kind: "custom"`: “我不确定，请给出你的推荐并说明理由。” and the ask is
   recorded as `no_real_answer`.

The proxy never presses the early-`Done` escape; the shipped engine decides when
to stop (cap 12 / frontier empty / stall breakers). This is disclosed as a bias:
it measures the product under a passive low-effort user, which is the north-star
user ("尽可能少的额外认知成本").

**Case F rules** (each sourced from the owner's real recorded words):
- Report audience / who reads it → 老板/家人能看懂的非技术读者（"可以直接在浏览器打开发给你爸或者你妈（财务王兰芬）看" — WithClaude.txt).
- Precision requirement → 方向性优先，不追求精确（"Phase 0 的目标是验证'方向对不对'，而非精确量化"; "回测结论的方向性不变，只是精度略降"）.
- Steel-price data sourcing → 优先公开渠道抓取；抓不到就允许用近似/兜底数据并明确标注（"如果抓取失败，自动降级到方案C（构造近似数据）——回测结论的方向性不变"）.
- Core categories → 走量最大的核心品类，如 C型钢/单板（"挑出走量最大的核心品类（比如C型钢或单板）"）.
- Deliverable form → 一份老板能直接看的报告文件（历史交付为 HTML 报告）.
- 清洗脚本 → 参考现有 factory_VerFinal2.py 的解析逻辑（"参考其解析逻辑"）.

**Case R rules** (from repo-documented owner standards):
- Who issues the product verdict → 只有 owner 的盲听能定产品结论（S1W_PRELISTENING_REPORT header: "the primary product verdict requires the owner's blind listening pass"）.
- Blind integrity → 不得 unblind、不得伪造或模拟听感结论（listening pack identities sealed; protocol）.
- Evidence standards → evidence-first、诚实呈现失败与边界（README: "deliberately preserved negative findings"; FAILURE_CASES.md exists）.
- Scope → 不碰 RhythmAlign 产品仓库（RESEARCH_WORKFLOW.md: authorization only covers the research repo）.
- Uncertain anything → “我不确定，请给出你的推荐并说明理由。”

**Case P rules** (from the memo's own constraints):
- Scope → 只针对 Thesis A，不动其他 thesis（memo §1）。
- Claim discipline → 不确立 novelty 主张，只评估风险是否仍成立（memo header: "No novelty claim or publication outcome is established"）。
- Literature honesty → 检索不到/付费不可达要如实标注；给出最近邻与差异（§1 novelty-risk paragraphs; §4 fair-comparison rules）。
- Output location → 新文件，不改 memo 原文（reconstructed want）。
- Uncertain anything → “我不确定，请给出你的推荐并说明理由。”

## 6. Measurement (fixed)

Per run: result produced + type; human interactions required (for B: every ask,
with whether a real answer existed); elapsed wall time and per-operation model
time (B) / agent session duration (A/C); timeout/retry/failure events (provider
failures count as product cost for B even when excluded from semantic compare);
critical errors (contradiction of explicit requirement, invented consequential
requirement, wrong output type, unsafe/destructive assumption, fabricated
evidence, lost/side-picked conflict); intent-gain classification (formatting /
verbosity / implementation-detail / useful inferred context / actual intent gain /
execution gain); product tax (questions, waiting, reading burden, extra artifacts,
configuration).

Outcome-type check per case (retrospective, diagnostic only): DIRECT RESULT /
REQUEST ESSENTIAL CONTEXT / REQUEST HUMAN JUDGMENT / RESEARCH-INVESTIGATE /
BOUNDED AGENT HANDOFF / OTHER — "did the pipeline choose or approximate the right
outcome?"

Per-case decision category: PROMPTER_ADVANTAGE / PROMPTER_NEUTRAL /
PROMPTER_TAX / INCONCLUSIVE. Cross-workflow verdict: A strong / B narrow /
C none / D negative.

## 7. Blinding

The owner review pack presents each case's outputs as 方案一/方案二/(方案三) with
per-case randomized presentation order (order fixed by the evidence script before
writing the pack; the mapping key lives only in the evidence manifest). The pack
contains only: the original want, the actual results (links + key excerpts),
agent-recorded factual differences (latency, interactions, failures, critical
errors), and blank verdict fields (`A清晰更好 / B清晰更好 / 差不多 / 都不好` + optional
one-line reason). No architecture talk.

## 8. Commit policy

Committed: the three required docs, this protocol, the gated driver
(`tests/pv0a-live.test.ts`, skipped unless `PROMPTER_PV0A_LIVE=1`), and sanitized
evidence (run records, artifact **for cases R/P**). NOT committed: anything
containing factory business figures (Case F reports stay local under
`D:\Code\PV0A\` with SHA-256 recorded in the manifest — same pattern the
RhythmAlign-Research repo uses for local-only artifacts), any ledger data, any
listening-pack audio, any key/config.

## 9. Stronger-model ablation (addendum 1 — fixed 2026-09-13, before any result was read)

A cheap endpoint probe (model-list query, no generation) shows the existing key can
also serve `glm-5.3` (non-flash). Because ZCode subagents cannot select a model,
the feasible ablation cells are:

- **A′ — single-shot stronger direct**: `glm-5.3` via one raw API call with the
  frozen raw want + material manifest (no tools, no iteration), for **Case P and
  Case F**. Tests whether raw model strength substitutes for the agent loop.
- **B′ — stronger Prompter prep** (lowest priority, only if all other runs are
  healthy): Prompter analysis/compile with `glm-5.3` as the BYOK model, artifact →
  the same Flash downstream agent, **Case P only**. Tests whether the artifact is
  Flash-limited.

No other model cells are authorized. Quota discipline: A′ is two calls total.

## 11. Retry policy (addendum 2 — fixed after the first timeout was observed, before any
successful result existed)

The shipped product's UI exposes a Retry affordance after a failed operation
(UX-4 history: provider timeouts "all recovered via Retry"). The driver
originally made no retries, which under-represents a minimally persistent user.
Fixed policy for all remaining runs and re-runs: on any operation failure
(timeout / provider error / invalid output), re-invoke the same operation up to
**2 more times** (3 attempts max per operation), recording every attempt. If an
operation still fails after 3 attempts, the case is recorded as
`provider_blocked` for that session (product cost in the product-outcome
analysis). No other behavior changes.

## 13. Provider-route decision (addendum 3 — fixed before any successful Prompter run)

The first two attempts (recorded in `D:/Code/PV0A/runs/prompter/*/evidence.attempt1-*`)
used the repo's AUQ-harness config (`provider: "anthropic"`, GLM anthropic-compatible
base). All six recorded `analyzeIdea` attempts died at exactly the shipped 300s
ceiling while (a) a 2.3s raw round-trip to the same endpoint succeeded and (b)
same-family agent traffic ran normally during the same window. Inspection of the
shipped provider layer shows why: `runLlmOperationStream` — the route the product
UI actually uses — engages its streaming ladder (incremental tokens, idle
watchdog) only for `provider: "openai-compatible"`; the anthropic route
degenerates to the single-shot non-streaming `generateObject` path with the hard
ceiling. The frozen browser-eval protocol (RUNNER-PROTOCOL.md, UX-1..4) used
`openai-compatible` / `glm-5.3-flash` / coding-endpoint base.

Decision: Prompter condition-B runs use the **UI-equivalent streaming call
(`runLlmOperationStream`) with the frozen UX-protocol provider config**
(openai-compatible, glm-5.3-flash, `https://open.bigmodel.cn/api/coding/paas/v4`).
This is a harness-fidelity fix, not a product change. The anthropic-route
timeouts are kept as evidence of that route's fragility and are counted in the
product-cost narrative; they are excluded from semantic comparisons (nothing
semantic was ever produced). Driver ops now go through `runLlmOperationStream`
with all other behavior unchanged.

## 15. Extended-budget condition (addendum 4 — fixed before any successful Prompter run)

Even on the UI-equivalent streaming route (addendum 3), `analyzeIdea` hit the
shipped shared 300s ceiling on every attempt (tokens streamed the whole time;
the idle watchdog never fired — the model is simply slower than 300s on this
operation in the current provider window). Default-budget evidence so far: 12
consecutive 300s timeouts across 2 routes and all 3 cases, zero artifacts.
Following the scan's freeze rule ("a minimal temporary experimental shim …
labeled as a separate condition"), a separately labeled condition is used:

- **B-default-budget** (as shipped): what the recorded timeouts above cover.
  Product-outcome cost evidence; no semantic result possible.
- **B-extended-budget**: identical driver, except the shipped caller option
  `options.upstreamTimeoutMs` is set to 900,000 ms via the environment variable
  `PV0A_OP_BUDGET_MS`. No production file changes; the option is part of the
  shipped function signature. All semantic Prompter comparisons in the report
  are made against B-extended-budget and are labeled as such. The default-budget
  failure remains part of the product-cost verdict.

## 17. Prompter model substitution (addendum 5 — fixed before any successful run; deviates
from addendum 1's "case P only" B′ scope because the trigger condition differs)

With the 900s budget, `analyzeIdea` no longer times out — it streams ~10 minutes
per attempt and then fails structured parsing (581s/567s/600s, "response could
not be parsed"): the failure is now structural for `glm-5.3-flash` on the full
shipped operation, not merely slow. A minimal raw probe shows BOTH `glm-5.3-flash`
and `glm-5.3` return clean JSON for a small structured request (22s / 19s), so
the breakage is specific to the full shipped operation on today's Flash
deployment. Cumulative Flash evidence at this point: **15 failed attempts,
3 configurations, 0 artifacts, ~2.5 hours of pure provider latency charged.**

Decision: the Prompter condition runs with the same openai-compatible endpoint
and key but `model: "glm-5.3"` (a plain BYOK configuration choice available to
any user of the frozen product; no code change). Label: **B-prompter-glm5.3**.
This absorbs the preregistered stronger-prep ablation (addendum 1 B′) out of
necessity: without it there is no semantic Prompter condition at all. Disclosed
asymmetry: in B the prep layer is a stronger model than the downstream Flash
agent; the Flash default-budget/parse failures remain in the product-cost
verdict, and the downstream executor stays the same Flash agent for A/B/C
parity of execution.

## 18. Failure handling

Every attempted run is recorded including failures (`attempted / completed /
timeout / provider_error / schema_failure / abandoned / invalid_comparison`).
A provider timeout may be excluded from a narrowly labeled semantic comparison
but still counts as Prompter product cost in the product-outcome analysis. No
tuning of Prompter, prompts, rubrics, or proxy answers after any result is seen.
