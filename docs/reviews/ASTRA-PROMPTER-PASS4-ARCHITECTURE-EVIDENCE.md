# PASS 4 — Architecture and Historical Evidence Audit

Baseline: v0.17.0 / d67f5a5. Review date: 2026-09-12. Historical reports were first opened after PASS 1–3 had been saved and PASS 3 explicitly closed. Those three documents remain unchanged. PASS 1 discloses the earlier accidental exposure to commit summaries; this is not a claim of perfect blindness.

## Verdict: locally earned complexity, globally unproven product

The team found real failures and implemented several appropriate repairs. Stable answer identity, reversible state, bounded recovery and explicit source distinctions have substantial engineering justification. It would be inaccurate to describe the repository as arbitrary abstraction or merely a prompt formatter.

But the evidence progressively narrows the question from “did we help the person achieve the want?” to “did the model register and classify the expected fork, and did the artifact preserve it?” That narrower objective has accumulated a disproportionate share of the product's architecture. The latest mechanisms improve internal consistency without establishing the incremental value of the entire layer.

Historical evidence strengthens the independent conclusion: **freeze AUQ expansion and reopen the product proposition**. This does not require a wholesale rewrite or an immediate removal of tested safeguards.

## Historical chain: what each round actually establishes

The following table separates a reproducible engineering result from a product interpretation. “Reported” means evidence from the historical run, not a rerun in this review.

| Round | Motivating failure and response | Evidence and later qualification |
|---|---|---|
| [AUQ-0](../../AUQ-0-AUDIT.md) | Choices lost identity; state and compiler lacked reliable decision continuity | Read-only source/mock audit. Correctly identified real state, existing Back, lexical authority limits and missing research continuity. Its “complete AUQ Core” classification is an architectural target, not evidence that customers need that target. |
| [AUQ-1](../../AUQ-1-REPORT.md), commit 3b428a8 | Bind frontier → question → selected option → engine-written commit | Deterministic tests substantiate identity, pending/retry and Back behavior. No live semantic validation. The leap from “valid reply” to “resolved decision” remains unsupported; PASS 3 reproduces a non-answer becoming a commit. |
| [AUQ-2](../../AUQ-2-REPORT.md), 2f91796 | Consume commits in compilation; reject mismatched option identity; catch selected contradiction patterns | Real contract improvement, with injection from active history and lexical guards. This does not prove semantic entailment. Original-input-only claims still need scrutiny; the fresh negation probes demonstrate it. |
| [AUQ-3](../../AUQ-3-REPORT.md), 2242aa8 | Unknown ≠ Ask; no repeated committed IDs; formal ask policy and gold runner | Nine scripted cases verified reducer behavior. The report correctly labels real model semantics unknown. A policy-correct fixture producing a perfect score establishes mechanics, not understanding. |
| [AUQ-3.1](../../AUQ-3.1-LIVE-EVAL.md), 6d6f96 | First live semantic check | Five runs of three cases; only A and F completed. B failed during update. Discovered a real provider path/budget issue and a live evaluator false positive caused by hard-coded expected decision IDs. F's financial-data fork miss was one observed case, not a stable frequency. |
| [AUQ-3.2](../../AUQ-3.2-REPORT.md), 84dcc4c | Correct `/v1`, explicit output budget, error classes, persistent evidence and live-ID scoring | Reported nine complete runs plus a preflight, no transport failures in that window. F's earlier miss did not reproduce in three runs; A/B ask counts varied. Good reason to repair transport, weak reason to generalize semantic success. Later timeouts show this was not permanent availability proof. |
| [AUQ-3.3](../../AUQ-3.3-MARGINAL-ASK-EVAL.md), 98bd083 | Counterfactual compilation at earlier stops | Six trajectories, 14 marginal steps, duplicate-compilation noise control. Ten HIGH/four MEDIUM judgments are analyst judgments of artifact changes. Same-state outputs changed 23–47 items; useful caution against measuring gain by text differences. No downstream task was executed. |
| [AUQ-3.4](../../AUQ-3.4-REPORT.md), 2ebc89a | Add stopClass and unconditional blocking for a registered conflict | Scripted mechanics and successful A/B trajectories support selective stopping. Model changed from GLM-5.3 in prior rounds to Flash, so cross-round changes do not isolate policy causality. Broad “structurally closed” claims were subsequently contradicted by UX-1 failures outside these two cases. |
| [UX-1](../../experiments/ux1-agent-scale/UX-1-AGENT-SCALE-REPORT.md), 941cdec | Broader browser exercise, hidden intents, isolated judges | 19 unique cases + two repeats from a 120-case bank. Reported artifact value ≥ MEANINGFUL in 18/19, but hidden critical-decision recall 6/24, premature stop 11/19 and overreach 7/19. These are same-family model judgments, not real-user acceptance or a direct-AI comparison. The broader bank revealed real limits missed by the A/B golds. |
| [UX-2](../../UX-2-AUTHORITY-GUARD-REPORT.md), 8ad2bcf | Remove model-maintained intent as an authority anchor; stop “binding defaults”; add attribution/demotion/backstop | Ten selected regressions, partly mixed intermediate/final code: C093 final rerun blocked. Visible defaults/uncertainty improved; judge-counted overreach remained 4/10. Comparing 37% with 40% across different samples cannot establish a regression or improvement. |
| [UX-3](../../UX-3-STOPCLASS-CALIBRATION-REPORT.md), 5c3ccfb | Safe-default rules and conflict-vocabulary registration repair | Eight focused completions; two holdout completions plus one partial. Comparable reported recall stayed 6/8 with changed composition. C002 improved, C007 worsened, C117 still missed. C091/C093 unverified. Generalization and causality remain provisional. |
| [UX-4](../../UX-4-FRONTIER-REGISTRATION-REPORT.md), d67f5a5 | Transient forkAssessment plus mapping guard; registration before classification | Raw records establish **six focused + two holdout completions**, two partial and four blocked. C117 registered/asked once; C010 latency registered but defaultable; C007 again had an empty frontier. This supports limited mapping repair, not reliable enumeration or a new product-value claim. |

The [1113 investigation](../../GLM-CODING-PLAN-1113-INVESTIGATION.md) separately demonstrates a historical billing-endpoint mismatch with controlled probes. It does not explain every later timeout. Its exact failed UI route was inferred, as the report itself acknowledges. Successful minimal connection probes are not evidence that full structured operations are healthy.

## Evidence cross-checks and corrections

I inspected the frozen bank/protocol, UX-1 aggregate, UX-3 holdout selection, UX-4 aggregate/index, selected raw sessions and verdicts, AUQ-3.4 raw run files, relevant commit diffs, and current eval/guard tests. [Extracted cross-check](evidence/pass4-historical-crosscheck.json) preserves selected state and count evidence without configuration or credentials.

1. **UX-4 holdout N is overstated in prose.** Its report says three completed plus one partial. The raw aggregate and index show C116/C084 completed, C036 partial and C110 blocked: **two completed of four attempted**, drawn from 21 planned. The focused set has six completions, not eight; eight is the combined total. This materially weakens the already small holdout claim.
2. **“Asked” and “committed” counts are mixed.** UX-4 C096 has a displayed question but zero committed answers; C036 has one commit and a subsequent pending question. `askCount` in the index follows committed history in these partial cases. A denominator called total questions must not treat these as zero/one displayed questions. Seven is the completed-session ask total, not all displayed asks across attempts.
3. **AUQ-3.4's 15 asks are not six unique completed trajectories.** Its selected A×3/B×3 table adds to 12. The two cited raw directories contain an earlier failed B#2 with one answer, a successful replacement and an additional B#3 confirmation. Seven successful records total 15 asks if both B#3 runs are included. Retain the repeat separately; do not present 15 as the six-case denominator. One failed record has `error:null` but `termination.phase:error`, illustrating why phase and attempt records matter.
4. **UX-1 objective-fact classification is not exactly zero.** The aggregate records one OBJECTIVE_FACT_ASK out of ten; report prose calls it borderline. Use that qualified observation rather than a clean zero claim. The aggregate's timeout numerator also mentions a smoke abandonment despite the protocol excluding smoke from product metrics; its exact sampling denominator should not be reused as a precise reliability estimate.
5. **Claims of negligible latency are unmeasured.** UX-4 adds no mandatory *logical stage*, but adds prompt/output tokens and can spend repair attempts. “No happy-path latency” does not follow from “no new stage.” The diff also changes prompts, so C007's worsening cannot be confidently attributed only to random model behavior without paired repeats or an ablation.

These are evidence-bookkeeping issues, not evidence of intentional misrepresentation. Historical reports often disclose limits well. The strategic problem is that their headline certainty sometimes outruns those disclosures.

## The evaluation's deepest blind spot

### It grants the product its own definition of success

The UX-4 C117 verdict calls a translation-specification artifact MAJOR_GAIN and explicitly treats its failure to return the translated sentence as a non-scoring observation because a specification is “Prompter's product shape.” The raw artifact is 3,103 characters. The option already contained a usable sentence. Instead of letting that useful result end the task, the system produced instructions for another model to produce it.

The judge is faithfully applying a rubric that protects the premise under examination. This is the clearest evidence of **self-referential evaluation**: the scoring excludes the exact substitution question the owner needs answered.

### Hidden intent is a test fixture, not privileged truth about users

The [frozen bank](../../experiments/ux1-agent-scale/case-bank.jsonl) is useful for stress testing but embeds contestable product choices:

- C117 declares literal-vs-polished translation “must ask.” A faithful draft plus a short alternative could expose that choice with less work. Drafting is reversible; sending is a separate act. The actual question invokes irreversibility of sending even though Prompter is not sending the message.
- C007 bundles vendor choice, key ownership and spend into one required question and assumes story generation necessarily requires a paid API. Budget/permission may genuinely belong to the owner; model vendor usually need not. Implementation alternatives should be investigated before turning them into user obligations.
- C002 requires an internal 12-column template. That need is real, but **requesting the template file** is more useful than asking the user to reconstruct its schema in a choice workflow.
- C084 infers children from a family dinner request and contains overlapping/partly inconsistent instructions about cooking time as both must-ask and a safe default. Its hidden dietary restrictions are valuable adversarial conditions; they do not make every other gold assumption valid.

The unit of evaluation should be a consequential mistake avoided or an accepted result achieved, not agreement with a single author-written interrogation path. Users sometimes discover their preference only after seeing examples. An evaluator must allow several successful routes.

### Mechanical metrics are being read as semantic metrics

In [auq-eval.ts](../../src/lib/eval/auq-eval.ts), `missedCriticalDecisionRate` is based on falling below a gold minimum ask count; `frontierRelevance` counts bound, non-repeated, non-convicted asks; `blockingDecisionMissRate` only knows the frontier supplied to the engine. These are useful internal checks, but they cannot detect an important missing candidate the model never emitted. Nor does a bound question prove that it was worth asking.

In [marginal-ask.ts](../../src/lib/eval/marginal-ask.ts), the preclassifier partly uses commit creation, objective changes and keyword hits. The historical analyst correctly rejected its blanket HIGH labels. Keep the counterfactual method and duplicate controls; replace the product-value endpoint with actual task outcomes.

The weakness is not that model judges are worthless. They are useful for triage, exact quotations and finding contradictions. They cannot establish actual human effort, willingness to return, or causal advantage over the same downstream AI without Prompter.

## Mechanism-by-mechanism architecture judgment

“Survive” below refers to the underlying behavior. It does not grant the current implementation permanent status.

| Mechanism | Failure / evidence quality | Simpler alternative and current value | Classification / disposition |
|---|---|---|---|
| IntentState | Transcript-only memory can lose goals/constraints; source proves separate state | A short versioned task brief could carry these fields. Full model replacement still risks drift. | Product primitive; KEEP meaning, SIMPLIFY representation if measured |
| UnderstandingState | Interpretations should remain provisional; explicit separation is sound | One current interpretation with evidence and correction is enough; lengthy policy reasoning is not required | Product principle; KEEP provisionality |
| decisionFrontier | Important unresolved choices must not vanish; historical misses are real | A small set of currently blocking decisions, driven by next action, could suffice | Useful optional subsystem; SIMPLIFY global role |
| Question / Options | Concrete choices help recognition; mock/live evidence supports usable alternatives | Drafts, previews and free-text context can settle the same uncertainty | UX mechanism; KEEP optionally, remove universal 2–5-choice requirement |
| Decision Commit | Identity loss, wrong option and model reversal were real | Existing history-derived projection is already relatively lean; no second store needed | Recorded user-act invariant; KEEP identity, revise semantic commit boundary later |
| Ask Policy | Real over-asking, under-asking and user/fact confusion | A concise consequential-decision rule plus access to evidence may outperform the long rulebook | Product principle with provisional prompt realization; SIMPLIFY only after ablation |
| stopClass | All candidates blocking caused avoidable tail questions | “Blocks the next action?” may replace a three-class taxonomy; model classification still uncertain | Provisional control contract; freeze, test replacement |
| Soft Stop | Empty-frontier-only stopping was too rigid | Show a useful result with labeled unresolved issues where action remains reversible | Proportional-work invariant; current rule is one implementation |
| conflict registration | Model described a conflict but did not put it in the list | Preserve both user instructions and verify the apparent conflict; do not assume all tensions require a vote | Real problem, lexical detection temporary; SIMPLIFY |
| forkAssessment | Model emitted inconsistent routing/list membership | One outcome proposal with explicit open decisions; ablate ledger before retaining permanently | Transient model workaround / overfitting risk; no second durable state exists |
| registration integrity | Broken references and absent coverage are checkable | Exact identity validation is sound; semantic completeness cannot be obtained by checking a self-authored inventory | KEEP schema/reference checks; remove claims of completeness |
| authority guard | Model inferences were restored as user evidence; binding-default wording was wrong | Exact user acts plus explicit inference labels; consequential claims reviewed against sources | Invariant justified; lexical implementation only partial |
| Compiler | Portable handoff can make constraints available downstream | A concise task brief plus attachments can often replace the full artifact template | KEEP as optional backend; remove terminal monopoly |
| reconcile | Model output omits/contradicts facts and needs normalization | Separate deterministic restoration of user acts from fallible semantic checks | KEEP exact restoration; SIMPLIFY lexical patch accumulation |
| research/search | Missing external facts should not be asked as preferences | Evidence access at the point of need, possibly delegated to an existing agent | Capability justified; one-shot lifecycle insufficient |
| checkpoint/Back | Failed updates/revisions must not lose work | Turn snapshots are appropriate here; no dependency graph is yet warranted | Model-independent continuity; KEEP and later expose correction after completion |
| structured-output repair | Actual malformed/truncated responses; solid transport tests | Smaller outputs, fewer structured stages, then bounded repair | Compatibility engineering; KEEP bounds, measure necessity per model |
| provider abstraction | Endpoint/protocol differences and budgets are real | Thin adapter boundary with tested capabilities; avoid model-specific policy in product logic | KEEP compatibility, sunset incidental tuning |
| Desktop/Harness bridge | Automates copy/launch and knows local paths | Use an existing capable workspace surface until local integration proves incremental value | DEFER expansion; prototype asset, not strategic foundation |
| workspace/session model | Sessions need identity and recovery | A task with context and accepted results is more meaningful than folders plus isolated runs | KEEP session continuity; scope/context isolation needs evidence before consequential execution |

Current code references: [schemas](../../src/lib/schemas.ts), [reducer](../../src/lib/engine/reducer.ts), [reconcile](../../src/lib/compiler/reconcile.ts), [operations](../../src/lib/llm/operations.ts), [fork guard](../../src/lib/llm/fork-registration.ts), [conflict guard](../../src/lib/llm/conflict-registration.ts), [search](../../src/lib/search/index.ts). Desktop details and observed launch boundaries are recorded in PASS 1.

## Robust invariants versus model workarounds

**Robust:** user acts have stable identity; unselected options are not rejections; a later explicit correction supersedes affected prior choices; user statements, retrieved evidence and inference remain distinguishable; cancellation, bounded retries and durable recovery work; execution uses the authorized scope; the actual result can be accepted or corrected. Some of these are requirements the present product only partially satisfies.

**Compatibility:** endpoint normalization, transport parsing, explicit token budgets and provider adapters. Preserve the capability, not today's numeric constants forever. The 8192 budget has evidence against one historical clamp; it is not a universal optimal value.

**Temporary / suspicious tuning:** conflict vocabulary exclusions, CJK/digit overlap thresholds, safe-default class expansions, inferred-fork because-lines, long repeated instructions, optional attribution markers and model-specific streaming accommodations. They address observed failures, but each needs an expiry/ablation rule when the model or task changes.

**Benchmark overfitting risk:** repeated A/B and C117/C010/C007 exposure, matching semantic examples in policy and tests, tiny/incomplete holdouts, and judges using the same model family. No case-ID branch was found in production, but overfitting does not require one. The latest policy literally uses the story-setup example to motivate splitting cost/illustration/privacy. That is understandable tuning, not independent validation.

A substantially stronger model could remove much enumeration, classification and output-repair scaffolding. It would not remove the need for authoritative user acts, external context, correction, scoped execution or outcome verification. No fresh stronger-model comparison was conducted, so the amount removable is unknown.

The two registration guards are **best-effort repair prompts**, not hard semantic invariants. The final structured attempt bypasses these checks; a glib inferred route can pass; an omitted fork is invisible; one registered conflict satisfies the existence check even if another remains unregistered. The tests themselves document several of these limits. Better mapping does not equal better understanding.

## Counterfactual rebuild

**PARTLY**

I would independently retain explicit intent, a provisional interpretation, a recoverable task record and an optional structured handoff. I would not begin with a universal analysis → choice interview → compile → launcher lifecycle.

The initial design would be:

```mermaid
flowchart LR
  W[Want and available material] --> T[Current task brief]
  T --> N{What useful step is possible now?}
  N --> R[Direct result or preview]
  N --> H[Essential human judgment or context]
  N --> A[Bounded handoff to capable agent]
  H --> T
  A --> R
  R --> V[User accepts or corrects]
  V --> T
```

The task brief distinguishes what the user stated, what evidence supports and what the system proposes. Prompt compilation is one adapter. Research is evidence acquisition. The product earns more durable structure only when recurrent tasks show that it saves effort or prevents consequential drift. This is a diagnostic architecture, not an implementation instruction.

## Delete 30% of conceptual complexity; preserve 90% of value

These percentages are a thought experiment, not measured retention estimates. No code is deleted in this review.

Remove first: the universal compiler outcome; the mandatory multi-section strategy for tiny tasks; separate question-generation as a universal stage; settings that make end users manage question/transport policy; promotion of Desktop's run theater into a second product; and the expectation that every discovered uncertainty needs a ledger representation. Merge overlapping provisional explanations into one correctable interpretation. Keep an internal evaluation switch for the existing policy/guards while testing the simpler experience.

The conceptual **20% carrying roughly 80%** is: capture the want and relevant material, expose one useful interpretation, elicit only a consequential human choice, preserve that choice through a faithful handoff, and make correction/recovery possible. This is a value hypothesis; test it by ablation and accepted outcomes before deleting safeguards. Exact identity, Back and bounded recovery should not be sacrificed to reach a percentage.

## What history changes in the first three passes

It increases confidence that choice identity and recovery complexity were earned. It supplies examples of useful intent clarification beyond the trivial live test. It also shows that broader testing repeatedly reopened earlier “closed” correctness claims, while research continuity and outcome feedback remained deferred. It does **not** establish a durable advantage over direct use of general AI.

AUQ has become the principal organizing logic of Prompter. If removed tomorrow, what remains is largely a provider-configured artifact generator and launcher, with no clear outcome-oriented core. The right next question is not which AUQ mechanism comes next. It is which real user task becomes meaningfully easier because Prompter exists.

**PASS 4 complete.** PASS 5 will turn these findings into three bounded product bets and an explicit stopping rule, without changing production behavior.
