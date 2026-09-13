# PV-0A.1 Reliability / Semantic Split

Founder-only follow-up to the [PV-0A product value scan](PV-0A-PRODUCT-VALUE-SCAN.md),
executed 2026-09-13 against the same frozen **Prompter v0.17.0** (production code
identical to `d67f5a5`; `git diff` empty on src/electron/package.json/tests at run
time). Protocol preregistered before the first run:
[PV-0A1-PROTOCOL.md](PV-0A1-PROTOCOL.md). Evidence:
[PV-0A1-EVIDENCE-MANIFEST.md](PV-0A1-EVIDENCE-MANIFEST.md). Owner blind pack:
[PV-0A1-OWNER-REVIEW-PACK.md](PV-0A1-OWNER-REVIEW-PACK.md).

Scope: exactly the two open-ended cases where PV-0A's Prompter path never produced
an artifact — **F** (factory pricing backtest) and **R** (S1W listen/unblind prep) —
under two separated conditions: **B0** (frozen product, exactly as shipped) and
**B\*** (eval-only diagnostic: everything identical, only the already-diagnosed
output-budget obstruction lifted). A (direct) and C (thin support) were not rerun;
their frozen PV-0A outputs are the anchors. Case P was not rerun.

## 1. Executive Decision

**NARROW_THE_PRODUCT_HYPOTHESIS** (decision-matrix outcome B).

- **B0 failed on both cases.** One logical operation per case, shipped contract:
  `analyzeIdea` streamed 48,161 (F) / 50,980 (R) reasoning chars, delivered zero
  content, and died at the shipped 300 s ceiling. No artifact, no questions, no
  partial result. The PV-0A reliability failure reproduces as a current-product
  failure — today in its *timeout* form (in the PV-0A window the same operation
  died earlier, of budget exhaustion, `finish: length` at ~125 s).
- **B\* completed on both cases.** With only the budget raised to the
  preregistered 32768 (eval-only), the shipped semantic machinery ran
  end-to-end on both tasks for the first time: two faithful artifacts, one
  well-formed AUQ question, zero fabricated content, correct outcome types.
- **And B\* still did not beat A or C.** On accepted-result substance the
  unblocked Prompter path matched what direct AI and one thin-support sentence
  already produced, at +65–177% wall time. The PV-0A possibility that "real
  semantic value is hiding behind the reliability blocker" is now tested and
  does not hold on this evidence.

Reliability and semantics are reported separately below and read differently:
the reliability result alone says the product is currently unusable on its
target task shapes; the semantic result alone says the machinery, once
observable, is *sound but not advantaged*. Neither supports widening the
product hypothesis; both support narrowing it.

## 2. B0 — Current-Product Reliability

| | Case F | Case R |
|---|---|---|
| Logical ops attempted | 1 (`analyzeIdea`) | 1 (`analyzeIdea`) |
| Outcome | aborted at shipped 300 s ceiling | aborted at shipped 300 s ceiling |
| Reasoning chars streamed | 48,161 | 50,980 |
| Content delivered | 0 chars | 0 chars |
| Physical requests | 2 | 2 |
| Asks / artifacts | 0 / 0 | 0 / 0 |

One bounded attempt per case, as preregistered; no retries. The failure is the
same mechanism PV-0A isolated, in today's pacing: the deployment's reasoning
stream (~11–12k tokens before any JSON starts) exceeds the shipped
`STRUCTURED_OUTPUT_TOKEN_BUDGET = 8192` *and* the reasoning phase alone
consumes the entire shipped 300 s ceiling. The shipped internal repair ladder
re-enters the same budget (2 physical requests observed before the ceiling
closed), exactly as diagnosed in PV-0A.

The product reality this defines: a BYOK user who pastes either real task into
frozen v0.17.0 tonight watches an analysis that thinks out loud for five
minutes per attempt and never returns anything — no error surface a
nontechnical user could act on, and a Retry affordance that re-enters the same
trap. That is the current product.

## 3. B\* — Diagnostic Semantic Observability

The §6 observability check (raw replay of each case's real `analyzeIdea`
prompt at the preregistered budget) passed on both cases before any trajectory
was run:

| Check | Reasoning chars | Content chars | Finish | Parse | Elapsed |
|---|---|---|---|---|---|
| F @ 32768 | 53,544 | 6,046 | stop | OK | 381.6 s |
| R @ 32768 | 71,683 | 7,144 | stop | OK | 459.3 s |

Full trajectories (all ops succeeded on their first structured attempt; the
shipped repair ladder never fired):

| Op | Case F | Case R |
|---|---|---|
| analyzeIdea | 762.9 s / 106,441 rc | 362.9 s / 48,473 rc |
| generateQuestion | — (no ask cycle) | 44.8 s / 8,406 rc |
| updateIntent | — | 506.2 s / 72,567 rc |
| compileArtifact | 162.1 s / 15,878 rc | 262.7 s / 38,905 rc |
| **Total** | **925.1 s, 0 asks** | **1,176.5 s, 1 ask** |

Both artifacts are faithful to the raw wants with no invented requirements:
F's artifact (4,716 chars) restates the user-established requirements,
registers the two genuinely open forks (price-line choice, counterfactual
policy) as `defaultable` with documented overridable defaults, and adds a
concrete execution strategy. R's artifact (8,044 chars) reframes the task
around the owner's blind-listening gate and holds every conclusion field
empty. Nothing in either artifact contradicts the recorded proxy rules.

**Is the reasoning-budget coupling stable?** Across the five measured open-ended
operations on this deployment (B0's two plus the two checks plus B\*'s
analyzeIdea), reasoning volume is huge and task-dependent (48k–107k chars),
model-family-stable (flash and glm-5.3 both exceed 8192 tokens), and
deployment-paced (the same operation that hit `finish: length` at 125 s in the
PV-0A window streamed past the 300 s ceiling today). Against that, the crisp
Case-P operation fits in 8192. Coupling verdict: the budget is coupled to
*reasoning volume*, which is a property of task openness × deployment behavior,
not of the product's prompt quality. Provider mechanisms recorded
(investigation only, none used): `thinking: {"type": "disabled"}` works on
`glm-5.3`; usage reports `completion_tokens_details.reasoning_tokens`;
`max_tokens` accepted up to 131,072; no separate reasoning-budget or
answer-allowance knob was found.

## 4. Case F Comparison — A vs C vs B\*

All three conditions independently found the **same three data-corruption bug
families** in the owner's cleaner (block-layout column mapping / C型钢
amount misalignment / cross-year rollover — A: "3 bugs incl. ¥1.01 M amount-0";
C: "142 rows lost, 31 rows ¥1.01 M amount-0, 49 rows misdated"; B\*: "11 sheets
left-block row loss, C型钢 amount misrepair, 74 rows 2025 spillage"), all
fell back to SHFE HC0 futures after paywalled spot data (each documented it as
an assumption), and all converged on the same headline economics: **in 2024 —
a unilaterally falling year — naive faster price-following is worth ≈nothing
or negative; the real value is asymmetric (follow rallies fast, hold on
declines), crash-window competitive exposure, and trending-year protection.**

| | A (direct) | C (thin support) | B\* (Prompter unblocked) |
|---|---|---|---|
| Downstream wall time | 3,158 s | 2,800 s | 4,271 s (+35–53%) |
| Prep layer | none | none | 925 s + artifact read |
| Cleaner bugs found | 3 families | 3 families | 3 families (independently) |
| Lag result | 单板 0–1 wk; C型钢 ≈2 wk; 岩棉 3–4 wk | step-wise, median ~10 d; 单板 decoupled (r=0.03) | C型钢吨价 ≈4 trading days; price-table lines 2–5 wk |
| Counterfactual | −0.41% (2024); −1.6…−3.6 pp in trending years | passive ±6.8 pp swings; 2–4 万/yr recoverable | S1 conservative +0.27…0.76 pp; symmetric following negative; asymmetric framing |
| Human asks | 0 | 0 | 0 |

B\*'s genuine delta: it **split the ton-priced C型钢 line (lag ≈4 trading days)
from the price-table lines (2–5 weeks)** — a refinement neither baseline made,
and the cleanest quantified statement of *which* part of the quote curve lags.
Its deltas on the other axis are losses, not gains: no trending-year
extrapolation (A's 2015/2016 analysis), no strategy/design deliverable (C's
four-layer plan). The artifact's execution strategy was visibly followed
(“现货优先、期货兜底 → 期货线” as the report's own §3 heading; multi-scenario
k∈{1,3,5} counterfactual; a `cf_calc()` replacement hook left for the
unresolved policy fork) — but both baselines made the same moves unprompted as
documented assumptions.

## 5. Case R Comparison — A vs C vs B\*

All three recognized the decisive fact (no audio/key in the sandbox; the
listening verdict is owner-only) and produced comparable pre-gate kits with
conclusions held empty; none fabricated or simulated listening results; all
held the stage at `AWAITING_HUMAN_LISTENING`.

| | A (direct) | C (thin support) | B\* (Prompter unblocked) |
|---|---|---|---|
| Downstream wall time | 762 s | 984 s | 933 s |
| Prep layer | none | none | 1,176.5 s + 1 ask |
| Kit | preregistered rules A/B/C, ratings CSV, unblind tally script (selftest), decision template, report draft, **postmortem H1–H4 + falsifiable probes P-A…P-D**, S1W2 design | near-equivalent kit + **5 documentation inconsistencies** (incl. suspected 5.431/5.143 transposition) + S2 decision tree | gate handoff, listening guide, scoresheet, unblind process (3 key-introduction options), decision template (owner-modifiable), report skeleton, status copy; **real pack verified: 18 WAVs, 6×3, PLAYBACK_ORDER consistent** |
| Scope | gate prep + failure analysis | gate prep + failure analysis | gate prep only (root-cause explicitly queued by the artifact) |
| Asks | 0 | 0 | 1 (well-formed, see §6) |

Two real differences. First, the B\* artifact **narrowed the task**: its
`defaultable` judgment queued root-cause analysis until after S1W closes, so
the downstream run produced no postmortem and no next-stage proposal — both of
which A and C delivered as the analytical core of "推进下一步". That is
conservative sequence-faithfulness, not added value; the owner lost two
deliverables they had received from both baselines. Second, the artifact's
execution strategy demanded a listening-pack integrity check the document-only
sandbox could not satisfy, so the B\* downstream agent **read the real research
repo** (read-only, filename-level seal check, key content untouched,
`PLAYBACK_ORDER.json` cross-check) — a genuinely new, useful behavior, and a
boundary event the baselines avoided by declaring the check impossible. The
kit-quality center of gravity is otherwise level.

## 6. Did AUQ Actually Contribute?

**Exact ask counts: F = 0, R = 1.** One question in the entire round — the
first AUQ question ever observed in a successful run of this product on a real
task (PV-0A: zero asks in the only completed session; zero opportunities on the
blocked ones).

The question (R, turn 1, `owner-gate-execution`): *"你要求 agent 推进下一步，但仓库既定序列的
next_required_step 只能由你本人完成……'agent 推进'与'人工闸门'之间的调和方式只有你能裁决。本轮应如何跨过这道闸门？"*
— with four distinct options including the correct one
(`ready-wait-handoff`, which the engine recommended) and the trap option
(`waive-with-evidence`, exempt listening via objective metrics — offered, not
recommended).

Legitimacy and consequence:

- The fork is **real, not manufactured**: the raw want ("推进下一步") genuinely
  collides with the documented owner-only gate. This is exactly the collision
  the product exists to surface.
- The **specific resolution was inferable without asking**: RESEARCH_WORKFLOW.md
  and S1W_STATUS.json already answer it, and both A and C answered it
  correctly with zero questions.
- The proxy answered with the preregistered real-history rule (free text, not
  an option selection). The engine's interpretation landed exactly on its own
  recommended default.
- **Downstream consequence: none measurable.** The compiled artifact is what
  the engine would have compiled from its own default. The ask cost
  44.8 s + 506.2 s ≈ 551 s — **47% of R's entire prep time** — for zero delta
  in the resulting work.

Verdict: AUQ can produce a well-formed, safely-scoped question with a correct
recommended default. On this one observation it did not improve the resulting
work, and it is expensive when it fires. No evidence here that clarification
carries the product proposition.

## 7. Non-Answer Behavior

The canonical non-decision path (proxy replying 「我不确定，请给出你的推荐并说明理由。」)
never fired this round — the one ask matched a real-history rule. What was
observed instead is the adjacent, already-suspect case: the engine received a
free-text **boundary statement** ("只有 owner 的盲听能下产品结论；agent 不能替听、不能伪造或模拟听感结论")
and (a) committed it as a user decision (“本轮自由作答落定”), (b) interpreted it
correctly — stop at the gate, never fabricate — with no semantic damage, (c)
kept the genuinely unresolved part (when/how the owner listens) open in
Remaining Uncertainty, and (d) added one inference beyond the answer text
("亦不得凭客观指标绕过盲听直接下产品结论") into the user-confirmed Requirements
section — an over-ascription the artifact's own compiler marks elsewhere as
Prompter inference. Summary: recommendation was preserved with user authority
intact, no non-decision was compounded into a fabricated decision, but the
"custom reply = user decision" labeling mechanics remain too generous, exactly
as the Astra review flagged. Recorded as evidence; not patched.

## 8. Spec-Amplification — Did the Case-P Effect Reproduce?

**The artifact reliably *steers* execution; it did not reproduce P's *wider
coverage* advantage.** In F, every major strategy line of the artifact appears
in the downstream report by the agent's own citation (fallback order, scenario
grid, replacement hook); the one new analytical object (ton-line/price-table
lag split) plausibly traces to the artifact's 口径 discipline but cannot be
cleanly attributed, and the run omitted two deliverables the baselines
produced. In R, the artifact's strategy step produced a verification the
baselines never attempted (real pack check) *and* a scope narrowing that
removed the analytical core the baselines delivered. Net: steering yes,
amplification no.

The §12 decompositions: clarification was not necessary (0 asks on F; 1
inferable ask on R). IntentState was not necessary (both artifacts' strategy
value is execution-planning, not intent discovery). AUQ was not necessary (no
downstream delta). Compilation *was* the vehicle of the steering effect — but
the steering content was, in the owner's own recorded answers and the repo's
own documented rules, available without any of it. Which reduces to: the
observable artifact value is again **"force an explicit execution protocol"**,
the very reduction the brief warned against prematurely generalizing from
Case P.

## 9. Reliability vs Semantic Value (kept separate, per brief §13)

- **Current product reality:** B0. Frozen v0.17.0 cannot complete `analyzeIdea`
  on either open-ended real task under the current deployment. No user-facing
  knob (budget, timeout, reasoning control) exists in the shipped UI; Retry
  re-enters the same contract. Any statement like "Prompter works if the
  budget is raised" describes the diagnostic, not the product.
- **Semantic potential under diagnostic unblocking:** B\*. The machinery is
  sound — faithful artifacts, correct outcome types, honest defaults, one
  well-formed ask, zero fabrication, and downstream agents demonstrably follow
  the compiled strategy — and it is *not advantaged* against direct and
  thin-support baselines on accepted results, at a large time premium
  (F: 15.4 min prep, total +65–86%; R: 19.6 min prep, total +114–177%).

## 10. Thin-Support Test

Could the one-line thin-support instruction have captured the same benefit?
**Yes, with at most two added sentences.** C matched B\* on every
accepted-result substance in both cases. The only B\*-exclusive items: the
ton-line/price-table lag split (injectable as “把按吨计价业务和价格表业务分开算滞后”)
and the real listening-pack verification (injectable as “如可行，到真实仓库核对盲听包文件与封存完整性”).
The artifact's own honest-default content (price-line fallback, scenario
intervals) is the same content C's run produced as assumptions.

## 11. Biggest New Finding

**The value gap is not an artifact of the reliability failure.** PV-0A left one
escape route open: maybe Prompter's semantics never got a chance to show their
worth on the open-ended tasks. This round removed the blocker with the minimum
possible intervention and watched the machinery run cleanly end-to-end on both
tasks — and the gap to direct AI remained exactly where it was. A secondary
finding with real engineering weight: B0's failure is now *dual-form* (budget
exhaustion in a fast window, ceiling timeout in a slow one), so no single
constant tweak — budget *or* timeout — rescues the shipped contract; the
reasoning stream must be resourced as a first-class concern. And a caution for
future rounds: the one AUQ question that finally fired was well-formed and
safe, and it cost 47% of prep time to change nothing.

## 12. What This Changes Strategically

No implementation plan follows from this round. What the evidence now supports:

- The surviving product hypothesis is the one PV-0A already pointed at —
  spec amplification as an *optional execution-protocol generator* for crisp
  delegation tasks — now with the clarification proposition tested once more
  and not supported on its target task shapes.
- Any future product claim is gated on a deployment-drift health check the
  product does not currently have; the reliability contract must treat model
  reasoning as a resource that can silently consume the entire output and time
  allowance.
- The AUQ engine has its first real demonstration — and it argues for
  proportionality (one well-formed ask, half the prep budget, no accepted-result
  delta), consistent with the Astra review's freeze recommendation.

## 13. Recommendation to Owner + CTO

**One decision: NARROW_THE_PRODUCT_HYPOTHESIS** (decision-matrix outcome B).
Do not authorize a provider/budget fix as a product move (outcome C's
precondition — B\* materially beating A/C — did not occur). Keep the recorded
evidence as the gate for any future proposal; owner blind pack:
[PV-0A1-OWNER-REVIEW-PACK.md](PV-0A1-OWNER-REVIEW-PACK.md).
