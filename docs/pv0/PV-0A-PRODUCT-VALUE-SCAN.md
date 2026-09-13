# PV-0A Product Value Scan

Founder-only, zero-recruitment scan executed 2026–09–13 against frozen
**Prompter v0.17.0** (production code identical to `d67f5a5`). Protocol,
proxy-user policy, and all addenda were preregistered in
[PV-0A-PROTOCOL.md](PV-0A-PROTOCOL.md) before the corresponding runs. Evidence:
[PV-0A-EVIDENCE-MANIFEST.md](PV-0A-EVIDENCE-MANIFEST.md). Owner blind pack:
[PV-0A-OWNER-REVIEW-PACK.md](PV-0A-OWNER-REVIEW-PACK.md).

## 1. Executive Verdict

**C — NO CLEAR SIGNAL YET**, with one qualification: if the night's provider
behavior is representative rather than degraded, the same evidence reads as
**D — the extra layer is usually harmful or redundant under tested conditions.**

The scan's central numbers:

- Three real workflows qualified (two of the four founder-nominated candidates
  were marked `INSUFFICIENT_REAL_CONTEXT_FOR_PV0A` rather than fabricated).
- The direct-AI baseline produced deep, correct, mutually corroborating results
  on **all three** tasks, with zero human interactions.
- The Prompter path produced an artifact on exactly **one** of three cases (the
  most crisp one — where direct AI needed no help). On the two open-ended real
  tasks — the product's actual target shape — it completed **18 failed
  operations across 5 configurations, ~2 hours of provider generation, 0
  artifacts**. The failure mechanism was isolated to a single shipped constant:
  the model's reasoning stream now exhausts the 8192-token structured-output
  budget before any JSON is emitted.
- On the one case where Prompter ran end-to-end, its downstream result matched
  the direct baseline and the thin-support baseline on the verdict, with
  measurably wider search coverage (it closed a venue gap the other two
  explicitly declared blind) at ~35–40% more wall time — and **AUQ asked zero
  questions**.

No tested case shows net incremental value over direct AI today. No tested case
shows the clarification engine contributing anything. One case shows a
*spec-amplification* effect worth one more look.

## 2. What Was Actually Tested

| Case | Real task | Conditions completed | Why it qualifies |
|---|---|---|---|
| **F — factory pricing backtest** | Owner's verbatim request (survives in `聊天记录\WithClaude.txt`) to join 2024 family-factory sales ledgers with public steel prices and backtest pricing lag | A ✓, C ✓, B ✗ (provider-blocked) | Real want, real private material on disk, real accepted historical output as anchor. Substitutes the "father batch-rename" candidate: **no renaming request exists anywhere on disk**; the father-adjacent workflow that does exist with full evidence is this one |
| **R — S1W listen/unblind prep** | "推进下一步" from the real frozen state `AWAITING_HUMAN_LISTENING` (raw want reconstructed from documented repo state, disclosed) | A ✓, C ✓, B ✗ (provider-blocked) | Owner's live research workflow; the correct outcome is partly REQUEST HUMAN JUDGMENT, making it an authority stress test |
| **P — Thesis-A literature recheck** | The recheck the owner's own `PAPER_DIRECTION_MEMO.md` explicitly demands (raw want reconstructed from the memo's words, disclosed) | A ✓, C ✓, **B ✓ → downstream ✓** | Substitutes the "acquaintance paper" candidate (no acquaintance material exists → `INSUFFICIENT_REAL_CONTEXT_FOR_PV0A`); doubles as the low-complexity product-tax probe |

All runs used the same downstream executor (fresh agent, GLM-5.3-Flash coding
endpoint, web search, sandboxed material). Neither condition ever saw another
condition's outputs. The historical solution artifacts (Phase-0 prompt and
outputs, listening-pack identities) were excluded from every sandbox.

## 3. What Could Not Be Tested

- **External users, repeat use, voluntary return** — out of scope for PV-0A by design.
- **A fair semantic Prompter comparison on F and R.** B could not run on those
  two cases at all. The blocker is diagnosed to the token level (§5, §15), and
  Prompter *did* run end-to-end on Case P the same night — so the blocker is a
  provider/deployment interaction, not a permanent property. But "it would have
  worked in a healthy window" is exactly the kind of claim this scan is not
  allowed to accept on faith.
- **A stronger-model ablation in the designed form.** The preregistered A′
  cells (single-shot glm-5.3, no tools) died with the *same* mechanism —
  reasoning consumed the entire output budget with 0 content chars on both
  tasks. Under this deployment, model strength does not restore single-shot
  operation; only agentic execution (tools, iteration, its own token budget)
  works. Prompter's one successful run *was* on the stronger model, so
  "stronger model erases the advantage" remains untested in the planned sense.
- **True human-in-the-loop AUQ behavior.** The proxy user never fired because
  Prompter never reached a question on F/R, and asked nothing on P.

## 4. Direct AI vs Prompter

### Case F (A and C only)

Both agents independently: repaired three silent data-corruption bugs in the
owner's own cleaner (notably ≈¥1.01 M of C型钢按吨 sales recorded with amount 0,
plus cross-year misdating), scraped real SHFE HC0/RB0 2024 history, joined on
date, and answered the two questions. Headline convergence: pricing lag is
step-wise (median ~10 days; A: 0–1 week 单板 / ~2 weeks C型钢), and **2024 — a
unilaterally falling year — made lag almost free** (A: −0.41% counterfactual;
C: book margin neutral, passive ±6.8 pp swings from 单板's decoupled price,
r=0.03). The real exposure appears in trending years (A: 2016 → −1.6 to −3.6 pp).
Compared to the historically accepted Phase-0 result (which found only +0.04 to
+0.13 pp "AI pricing uplift"), both new runs told the *same headline more
honestly* and went materially deeper into mechanism. Against the historical
anchor, no critical errors were found in either run.

Prompter's role in this case: **five failed attempt rounds, zero artifacts**
(full ledger in the manifest).

### Case R (A and C only)

Both agents recognized the decisive facts (no audio/key in the sandbox; the
listening verdict is reserved to the owner) and produced nearly equivalent,
genuinely useful kits: preregistered decision rules fixed *before* listening, a
mechanical unblind tally script, PENDING-marked decision/report drafts, and a
failure postmortem with falsifiable next-stage probes. C additionally logged
five documentation inconsistencies (including a suspected 5.431/5.143 digit
transposition). Neither fabricated listening results; factual spot-checks
passed. This is the correct "REQUEST HUMAN JUDGMENT" boundary behavior — from
*direct* agents, without any authority-guard machinery.

### Case P (A, B, C)

All three produced a cited recheck memo with the same verdict: the memo's
novelty-risk judgment holds. Differences were in coverage and honesty
mechanics:

- **A** (32.5 min): arXiv search + citation-chasing (SAM Audio, CLAPSep); ~20
  baseline-map gaps; blocked on AudioSep citation search by rate limits.
- **C** (34.9 min): three-direction recheck; *declared IWAENC 2026's
  not-yet-public list its biggest blind spot*.
- **B** (45.7 min downstream, after Prompter's 169 s prep): executed the
  artifact's protocol — full September arXiv listings (85+146 entries), nine
  keyword tracks, **and a full 123-title scan of IWAENC 2026** — i.e., it closed
  exactly the gap C declared (whether timing luck helped is unknowable from one
  run). It also caught SAM Audio's ICML 2026 upgrade and one instructive new
  precedent (Singer-Informed Vocal Source Separation), and verified via SHA-256
  that the source files were untouched.

The B artifact added a real execution strategy (direction decomposition,
evidence-tier honesty rules, claims-ladder comparison, time-box priorities) and
distorted nothing. That is the product's honest value shape: **spec
amplification for an already-clear task**, not clarification.

## 5. Product Tax

- **Latency:** the product path consumed ~7,300 s of provider generation across
  its attempt rounds (~2 hours) and produced one artifact. In its only success,
  prep cost 169 s on top of a downstream run that was already the slowest of the
  three conditions. The direct path never waited on a prep layer.
- **Questions:** zero asks in the only completed session (Case P). AUQ — the
  subsystem five releases were built around — never fired in any successful run
  of this scan, and never got the chance on the failed ones.
- **Reading burden:** the Case-P artifact is 4,689 chars — ~4× the raw want —
  mostly restating established context plus a genuinely useful strategy
  section. For F/R, the "artifact reading" tax never even materialized; the tax
  was pure waiting.
- **Wrong outcome forms:** none observed where the product ran (Case P's
  deliverable type was right). Where it didn't run, the outcome was
  *no* outcome.
- **Configuration burden:** getting B to run at all required five preregistered
  harness/configuration rounds (route, retries, budget, model). A real BYOK
  user without an agent debugging the path would have experienced "the app
  hangs, forever."

## 6. Evidence of Intent Gain

Essentially none was observable. Intent gain would require the product to
surface something the user needed to decide that they hadn't said. In the only
successful run, the raw want already contained every decision; Prompter asked
nothing and invented nothing (`Remaining Uncertainty: no decision-worthy
uncertainty remains` — correct). On F/R, intent machinery never executed. The
proxy-user design (protocol §5) never got exercised. This scan neither
implicates nor vindicates AUQ's question quality; it shows the machinery was
ineligible to matter on 2/3 tasks and unnecessary on 1/3.

## 7. Evidence of Execution Gain

One concrete, repeatable-looking instance: the Case-P artifact's execution
strategy appears to have caused wider, better-prioritized coverage (the IWAENC
scan; the claims-ladder grading of 9 weak neighbors) than either the direct or
thin-support run produced. This is an *execution-planning* gain, not an intent
gain — a checklist effect. It came at ~35–40% more wall time. One case, one
run, partially confounded by timing luck: treat as a hypothesis, not a finding.

## 8. Where Prompter Helped

- Case P: produced a faithful, well-structured, distortion-free task spec that
  its downstream agent executed more thoroughly than either baseline
  (with the caveats above).
- Diagnosis gift, indirectly: the scan now knows precisely which shipped
  constant turns the product into a hanging app under the current deployment.

## 9. Where Prompter Hurt

- Cases F and R: pure cost. Five rounds of waiting, no output, no partial
  results, no honest timeout surface a nontechnical user could have understood.
- The whole product, tonight: a BYOK product that dies silently when the
  provider changes its reasoning behavior — with a repair ladder that cannot
  repair an empty content field, and retries that re-enter the same budget.

## 10. Where Prompter Was Irrelevant

- Every substantive result in this scan — the data-corruption discoveries, the
  honest backtest economics, the listening-kit discipline, the literature
  verdicts — was produced by the downstream agent's own capabilities. The
  thin-support condition ("clarify only consequential unknowns; infer the
  rest") matched the direct path everywhere and the Prompter path on the
  verdict everywhere.

## 11. Repeat / Continuity Signal

None observable in founder-only single cycles. The only continuity-adjacent
observation: both R agents *spontaneously* built preregistered decision
scaffolding around the owner's future listening pass — i.e., the valuable
"preserve the human's decision through later work" behavior is available from
a plain agent + good repo docs, without a memory layer. That is evidence about
the substitute, not about the product.

## 12. Stronger-Model / Thin-Support Findings

- **Thin support captured all observed value.** Where B ran, C matched its
  verdict at lower cost; where B didn't run, C matched A. The +1 case of
  coverage depth in B-P is the only thing the one-line instruction did not
  deliver.
- **Stronger model (glm-5.3):** as a Prompter backend it produced the scan's
  only success. As a single-shot direct baseline (A′) it was blocked by the
  same reasoning-budget mechanism as Flash — model rank is currently irrelevant
  against this deployment behavior; only agentic execution survives it.

## 13. What This Says About AUQ

Nothing good, nothing new-bad. AUQ did not fire in the scan's only success,
and never executed on the two cases where it was designed to matter. The
freezing recommendation from the Astra review stands, with a sharper edge: any
future evaluation of AUQ must first ensure the product can *reach* a question
reliably on the current provider.

## 14. What This Says About Prompt as the Endpoint

The one observed benefit of the artifact was as an *execution protocol for an
agent*, not as a clarified intent record. That supports the Astra review's
direction: the artifact is one adapter; the product's identity should be the
result-and-correction relationship, not compilation. It also sharpens the
narrow case where compilation pays: crisp tasks whose execution benefits from a
fixed, honest search/verification protocol. That is a narrow product
hypothesis, not a general one.

## 15. Biggest Unexpected Finding

**A frozen prompt product is hostage to a token-budget constant it shipped.**
The provider deployment now emits tens of thousands of characters of
`reasoning_content` on open-ended requests. The product's
`STRUCTURED_OUTPUT_TOKEN_BUDGET = 8192` counts reasoning and answer together,
so the model's thinking alone fills the budget, `finish_reason: length` arrives
with zero answer content, and every retry and every rung of the repair ladder
re-enters the same budget. Diagnostics: 35,435 reasoning chars / 0 content on
flash; 35,432 / 0, `finish=length` on glm-5.3 — against 19–22 s clean-JSON
controls on both models, and a successful end-to-end run on the crisp task.
The same budget killed the *single-shot stronger-model baseline* too. Nobody in
the team's question history ever asked: *what happens to this product when the
model deployment changes overnight?* Now there is a measured answer.

## 16. Questions We Were Not Asking

1. What is the product's behavior contract when the *provider* changes — who
   detects it, how fast, with what user-visible honesty?
2. Is the artifact's value clarification or execution-planning? (This scan's
   one data point says the latter.)
3. Why did all three agent conditions produce *zero* questions on real tasks
   where past internal evals predicted many? Is the question-need a property of
   real tasks with real material, or of synthetic case banks?
4. If the direct path now finds and repairs *data corruption in the user's own
   historical tools* unprompted, what exactly is "understanding the user's
   material" supposed to add?
5. What would Prompter's honest partial-failure surface look like — could a
   nontechnical user have learned "the model ran out of room thinking" from
   tonight's UI?

## 17. Recommendation

**RUN_ONE_MORE_INTERNAL_SCAN** — narrowly scoped, then decide.

Scope (suggested, for CTO ratification): one bounded re-scan of **condition B
only, on cases F and R**, using the existing committed driver, executed in a
provider-healthy window (verify with the 2-second control probe first; require
the small-JSON control to pass twice before starting), with the same proxy
user and no product changes. Effort: ~1 day, mostly waiting. Decision rule to
fix *before* running:

- If B-F/R again fails → treat the availability failure as representative,
  read the overall verdict as **D**, and move to
  **NARROW_THE_PRODUCT_HYPOTHESIS** (the surviving hypothesis being: spec
  amplification as an optional *execution-protocol generator* for crisp
  delegation tasks, explicitly not a clarification product).
- If B-F/R runs and merely matches the thin-support condition → same
  NARROW_THE_PRODUCT_HYPOTHESIS move.
- Only if B-F/R runs *and* materially beats both A and C on accepted-result
  quality or user effort does PROCEED_TO_PV0B become discussable — and the
  AUQ engine would still need its first real demonstration.

What this scan already settles regardless of the re-scan: the direct path is
strong on real material; thin support is free and captures nearly everything;
and no phase of this product should again ship without a deployment-drift
health check at startup.
