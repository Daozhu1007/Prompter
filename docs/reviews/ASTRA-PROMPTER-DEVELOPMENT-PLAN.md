# Prompter — Development Plan After the Independent Review

Baseline: v0.17.0 / d67f5a5. Date: 2026-09-12. Companion: [Independent Product & Strategy Review](ASTRA-PROMPTER-STRATEGIC-REVIEW.md).

**Direction:** prove that one identifiable group completes real recurring work with less effort or fewer consequential mistakes because Prompter exists. Build durable infrastructure only after that benefit is demonstrated. This document proposes future work; the review implements none of it.

## The three bets and their order

1. **Existence:** one recurring delegation workflow benefits enough to justify the additional layer.
2. **Continuity:** preserving the person's decisions through results and corrections creates repeatable value.
3. **Proportional interaction:** a thin entry and direct useful results retain that value without imposing a universal interview/compiler cost.

Bet 1 is the spending gate. Bets 2 and 3 can be explored through observation and disposable experiments during the pilot; neither authorizes a platform build. Their full hypotheses, responsibilities and disconfirming tests are in section 18 of the strategic review.

## Horizon 0 — Stop, Freeze and Establish the Decision

**Suggested window:** days 1–3. No new feature program.

**Objective.** End automatic progression from a failing benchmark case to another AUQ implementation phase. Establish what benefit the next month must prove.

**Key hypothesis.** A reachable group of nontechnical owners has a recurring workflow whose private rules and revisions cause expensive AI rework.

**Evidence required.** A small set of actual recent tasks, their source material, the required output and examples of what went wrong. Identify who owns acceptance and how often the task recurs. A vague interest in AI or a synthetic hidden intent is not sufficient.

**Owner tasks.** Select one reachable group; arrange direct observations; describe an outcome worth paying attention to. Choose the workflow from repeated pain and access. Monthly report consolidation, internal document review or invoice preparation are candidates, not a predetermined product vertical. The owner does not need to approve schema designs.

**CTO tasks.** Write the one-page bet card below. Freeze v0.17.0 as the comparison condition. Choose a capable direct-AI baseline and define material mistakes, acceptance and effort before looking at new outputs. Correct the historical denominator ledger for future use without rewriting old reports. Separate availability from semantic quality.

**Agent tasks.** Prepare a reproducible run manifest: commit, model, provider/protocol, search, tool access, input material, logical and physical requests, failures and output paths. Confirm the selected task can be replayed safely on copies. Do not build a telemetry platform. Existing scripts and a small results file are enough.

**Stop conditions.** No identifiable recurring task, no access to representative material, or no person who can judge acceptance. Resolve user access and problem selection before product coding. If the only evidence is the team's own invented examples, the stage has not passed.

**Success conditions.** Owner and CTO agree on one user/problem, a measurable benefit, a fair baseline, a fixed experiment budget and a date for a stop/continue decision.

**Explicit non-goals.** Prompt tuning; new AUQ/UX phase; memory, router, automation or orchestration platform; new harnesses; Desktop packaging; visual redesign; version bump for review findings.

## Horizon 1 — Prove Product Value

**Suggested window:** days 4–30. Spend most effort on observation and comparisons, not implementation.

**Objective.** Establish whether the extra layer improves accepted work enough to retain users.

**Key hypothesis.** Prompter prevents costly misunderstandings or repeated explanations that a capable AI with the same material would not handle as efficiently on its own.

### Evidence design

Recruit **8–12 external participants** from the selected workflow, aiming for **at least 16 matched task comparisons** across two cycles. These are proposed practical pilot sizes, not a statistical power calculation. Record shortfalls and attrition. Founder use remains useful evidence but is not a substitute for external use.

The main comparison uses the same downstream model, tools, material, task scope and acceptance rubric:

| Condition | Experience | What it isolates |
|---|---|---|
| Direct baseline | Raw want + material → capable AI; normal questions, research and corrections allowed | Whether an extra preparation layer is needed |
| Current Prompter | Raw want + material → frozen v0.17.0 → same downstream AI | Net benefit/cost of the existing product |
| Concise support, smaller subset | A short generic instruction to clarify only consequential unknowns, then do the work | Whether policy text alone explains the benefit attributed to architecture |
| Stronger-model ablation, smaller subset | Repeat direct and thin-support paths with a more capable available model | Whether current scaffolding compensates mainly for the evaluated GLM path |

Do not quietly upgrade Prompter mid-batch. Fixing a real blocker creates a new condition with a new manifest. Preserve all attempts. A transport failure is excluded only from a narrowly labeled semantic analysis; it remains a failure or cost in the product-outcome analysis.

Use matched task variants or isolated copies, counterbalance order, and record learning effects. Do not let a participant perform the direct condition using a brief or answers learned from the Prompter condition. If exact pairing is impractical, say so and report the mismatch; do not present a causal estimate from unmatched examples.

Both paths get the same information available at the start. If one path retrieves more context, record the interaction cost and resulting evidence. Neither path gets the other path's hidden answers for free. Both can use ordinary follow-up conversation and tools. Count total compute and human effort; do not cripple the baseline to a single-shot response.

Judge actual results blind to the preparation condition where feasible. For a private workflow, the owner of that workflow is the acceptance authority. An independent reviewer can check factual/format fidelity, but cannot invent company policy. Do not require an ideal number of questions or a particular internal route.

### Record a small set of outcomes

- **Accepted completion:** did the requested result work under the agreed task-specific checks? Keep the denominator as all assigned attempts.
- **Critical violation:** did it contradict an explicit constraint, invent a consequential private rule, or act beyond the task's authorized scope?
- **Active human effort:** setup, supplying context, answering, checking, repairing and repeating instructions.
- **Elapsed time:** first useful result and accepted completion; distinguish waiting from active effort and count retries.
- **Total cost:** model/tool cost and any task-specific operating cost; report unavailable cost as unavailable.
- **Repeat choice:** did the person voluntarily use the Prompter path again on the next real task? Supervised compliance is not adoption.

Use exact counts, paired differences and per-user results. Small-sample uncertainty remains wide; a pilot gate is permission to learn more, not proof of market fit. Artifact length, question count and semantic judge scores remain explanatory diagnostics only.

### Proposed pilot decision rule

Agree the rule before the batch. A practical starting gate is **either**:

- at least a **20% median reduction in paired active human effort**, with no reduction in accepted completion; **or**
- at least a **15 percentage-point improvement in accepted completion**, without increasing median active effort.

Both routes also require no observed increase in critical violations, tolerable total elapsed time/cost for the actual workflow, and **at least half of participants voluntarily returning for a second cycle**. Report absolute counts beside percentages. These thresholds are proposed business decision rules, not established effect sizes or statistically conclusive bounds. The CTO should adjust them once, before measurement, if the workflow's economics demand another threshold.

Do not pass on an average that hides one user's large benefit and everyone else's harm. Inspect the distribution and explain any segment-specific result. If baseline completion is already near perfect, the product must earn its place through lower effort or a demonstrated recurring benefit.

**Owner tasks.** Observe unaided first use. Ask participants to explain what they think Prompter understood. Watch whether a choice feels relevant, whether they need an example before deciding, and whether they can correct a result. Judge actual acceptance and voluntary return. The owner should personally run several tasks too, including a trivial request, a private-template task, a real late correction and a request to explain choices.

**CTO tasks.** Own the experimental comparison, task matching, budgets, stop rule and interpretation. Separate user knowledge from model knowledge. Review disagreements between judges and humans. Decide whether any small prototype is necessary to test the hypothesis; resist turning the experiment into production infrastructure.

**Agent tasks.** Run frozen comparisons, preserve inputs/results, measure effort/timing/cost, record aborted/failed/retried attempts and produce a concise decision report. Build only a disposable missing link needed for the comparison, with a fixed scope. Automatically execute routine read-only investigation and agreed checks; do not decide the market or the next feature.

**Stop conditions.** The direct baseline performs as well with less effort; the concise-support condition captures the full gain; participants do not return; or two bounded local iterations fail to improve human outcomes. Stop the current proposition or narrow it. Do not respond by adding a fourth baseline-defeating mechanism to the production pipeline.

**Success conditions.** The preregistered gate is met, the mechanism of benefit is understandable, the gain survives the stronger comparison sufficiently to matter, and users return. A narrower segment-specific success may justify a narrower product, not a universal assistant claim.

**Explicit non-goals.** Exhausting the 120-case bank; producing a model leaderboard; optimizing AUQ scores; deploying a broad rewrite; adding every requested feature; pursuing public launch from pilot results alone.

## Horizon 2 — Build the True Core, Only If Horizon 1 Succeeds

**Suggested window:** months 2–3, conditional.

**Objective.** Turn the specific source of measured benefit into a small reliable product.

**Key hypothesis.** A current task brief, explicit user acts and a result/correction loop preserve useful intent better than an initial interview alone.

**Evidence required.** Repeat-cycle comparisons showing fewer repeated instructions, less repair and no critical stale-choice violations. Include changes of mind, new evidence, “I don't know,” declined choices, interrupted sessions and competing constraints. Test which existing guards actually contribute. A more capable model and concise-support baseline remain controls.

**Owner tasks.** Make genuine revisions and judge whether the next result reflects them. Explain in ordinary language what should stay fixed and what may change. Choose the smallest useful product promise and the product surface users prefer.

**CTO tasks.** Define the authoritative task object and supersession semantics. Choose only the context access and outcome forms required by the successful workflow. Keep exact user-act preservation separate from model interpretation. Decide whether a single “blocks the next action” concept can replace current policy structure. Set latency/resource budgets from observed workflow tolerance, not from arbitrary global timeout increases.

**Agent tasks.** Implement the minimum tested path: access the needed material, produce a useful sample/result, accept correction, pass current instructions to one downstream route, and bring the result back for acceptance. Retain existing identity/recovery safeguards until ablations justify replacement. Test real semantic failure cases rather than merely asserting new prompt phrases exist.

**Stop conditions.** The core requires a large dependency graph, universal memory or multiple harness integrations before showing incremental benefit; simplifying removes the advantage; or repetition does not reduce user work. Return to the hypothesis rather than scaling the architecture.

**Success conditions.** The measured pilot benefit repeats across at least two actual workflow cycles; the product is understandable without researcher assistance; corrected choices remain current in later results; and support/reliability costs are compatible with continued use. No observed critical violation in a small pilot is not a guarantee of zero future risk.

**Explicit non-goals.** General-purpose provenance DAG; universal outcome ontology; multi-agent coordination; a domain template catalog; replacing incumbent workspaces; persistent memory beyond task-relevant, user-controlled context.

## Horizon 3 — Expansion, Only When the Evidence Pulls It In

**Suggested window:** months 4–6, conditional on retention and repeatable benefit.

**Objective.** Demonstrate transfer to one adjacent workflow without losing the reason users choose Prompter.

**Key hypothesis.** The relationship among material, human choices, results and corrections transfers beyond the first workflow with limited new machinery.

**Evidence required.** A second workflow with the same outcome comparison; continued retention in the first; task-level reliability/cost; evidence that stronger models have not removed the advantage.

| Expansion | Evidence that would justify it |
|---|---|
| More output types | The existing successful user needs the actual file/answer/preview and repeated external handoffs impose measured cost |
| Environment/file context | Missing local material repeatedly causes errors or manual explanation; scoped access reduces that cost |
| Deeper harness integration | A return channel, review or correction measurably improves completion beyond copy/export |
| Desktop | Local access/execution is essential and the target users choose this surface over existing hosts |
| Memory | Repeated approved facts/decisions reduce later work; users can inspect, correct and retire them |
| Direct execution | The action is within a clear mandate, has appropriate review/recovery and improves accepted task completion |
| Domain adaptation | Expert evidence shows a specific recurring reasoning/context gap; a template is not used to hide missing tool access |
| Automation | The manual workflow is stable, exceptions and acceptance are understood, and users want repeated execution |

**Owner tasks.** Decide whether expansion serves the same product promise. Observe real users in the adjacent workflow and reject growth that makes the original experience harder.

**CTO tasks.** Compare each expansion against an existing capable host/tool. Budget conceptual complexity as well as implementation time. Retire model workarounds that no longer earn their cost. Reopen strategy before a platform pivot.

**Agent tasks.** Execute bounded integration/transfer experiments, document limits and preserve baseline comparisons. Implement an expansion only after its evidence gate has passed.

**Stop conditions.** The second workflow needs an unrelated product, support burden outgrows value, users mainly want direct access to the underlying AI, or a model upgrade erases the advantage. Maintain the useful narrow product or stop; do not broaden the claim to compensate.

**Success conditions.** Two adjacent workflows show repeat use and measured advantage with a largely shared small core. Further expansion requires a fresh decision, not completion of this table.

**Explicit non-goals.** Becoming a universal AI operating system; all domains; all harnesses; autonomous action without a task mandate; platform breadth as a success metric.

## Owner / CTO / Coding Agent Operating Model

| Role | Owns | Should resist |
|---|---|---|
| Owner | Product purpose, target users, what feels useful, acceptable results, willingness to continue | Being asked to approve internal abstractions instead of experiencing the result |
| CTO | Hypotheses, fair experiments, evidence sufficiency, trade-offs, minimum architecture and stop/continue recommendation | Becoming a feature ticket translator or using implementation success as strategy |
| Coding Agent | Bounded engineering, tests, reproducible runs, debugging and honest evidence delivery | Defining product value, changing the rubric mid-run, or declaring a model limitation strategically acceptable |

Human evidence that automated judges cannot replace includes whether the question feels relevant, whether the person recognizes their own intent, whether they understand a trade-off, whether they trust the corrected result, and whether they choose to return without prompting.

The CTO should intervene architecturally when a demonstrated outcome failure crosses component boundaries repeatedly, when state semantics contradict actual user acts, or when current structure prevents the simplest successful interaction. Architecture should follow such evidence, not precede it as a completeness exercise.

Agents may autonomously investigate code, prepare isolated task copies, execute agreed tests and collect evidence within the approved task. Product expansion, spending outside the experiment budget, publishing and external communication remain governed by the owner's actual authorization. A new Agent report is evidence for a decision, not a decision to start another phase.

## Lightweight Governance: One Bet Card and One Decision Record

For each experiment, keep one page containing:

| Field | Required content |
|---|---|
| User and repeated task | Who struggles, with what real example |
| Hypothesis | The specific benefit Prompter adds |
| Baseline | What the user can already do without it |
| Intervention | The smallest change or observation needed |
| Success / disconfirmation | Outcome thresholds agreed before results |
| Budget | Time, paid calls and conceptual scope; accountable Owner and CTO |
| Evidence | All attempted runs, results, limits and user observations |
| Decision date | Continue, narrow, remove or stop; no automatic next phase |

This counters implementation gravity by requiring a hypothesis, evaluation gravity by requiring accepted outcomes, and architecture gravity by requiring a sunset decision. It is a short document, not a committee process.

Every new production concept should name the measured failure it addresses and the test that would permit its removal. Compatibility workarounds should be reviewed at the next relevant model/SDK upgrade. Keep historical evidence immutable; append corrections and mark new conditions instead of quietly changing the old story.

### Agent report format

An Agent report should lead with: **what decision the evidence supports**. Then give the frozen condition, exact attempted/completed/failed counts, actual user/result changes, timings/costs, counterexamples, deviations, and remaining uncertainty. End with the smallest recommended next experiment or a stop recommendation. Link raw evidence. Do not lead with file counts, tests added or a list of completed phases.

### Strategic escalation rule

Pause local optimization and reopen the bet card when **any** of these occurs:

- Two consecutive fixes pass their tests but produce no observable user improvement.
- Tests/agent judges say success while the owner or external users remain dissatisfied.
- A stronger model or concise baseline removes the measured advantage.
- The proposed fix adds a new durable state system, major routing layer or new product surface.
- A fresh holdout or actual outcome contradicts the core claim.
- Provider instability repeatedly prevents usable completion within the task budget.

The CTO summarizes the contradiction and options; the owner decides the product direction. Agents preserve the evidence and stop expanding the implementation. The next strategic review should occur at the Horizon 1 decision or earlier under this rule—not after a predetermined number of AUQ releases.

## The Next 30 Days and the Six-Month Test

In 30 days the team should be able to say **who needs Prompter, which recurring task improves, how much work it saves, and why the same AI used directly is insufficient**. If those answers are missing, another infrastructure month is not justified.

In six months, conditional on the first gate, the capability to prove is simple: **a person delegates repeated work, corrects a result once, and sees that correction improve later results without restating everything**. A smaller product that does this is a stronger outcome than a broader prompt compiler with more internal guarantees.
