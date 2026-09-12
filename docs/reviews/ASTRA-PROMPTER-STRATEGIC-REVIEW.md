# Prompter Independent Product & Strategy Review

Independent review of **v0.17.0**, commit `d67f5a5e0a58cdd85dc341e04f055357f3171f91`, 2026-09-12.

This is a strategic decision document, not an implementation specification. Production code, prompts and version remain unchanged. The evidence was gathered in five ordered passes: current product first; mature substitutes second; intent/routing/latency third; historical evidence fourth; this strategy fifth. PASS 1 discloses accidental early exposure to commit summaries. Historical reports were not opened until the first three passes were saved, and those passes were not retroactively revised.

Read the [development plan](ASTRA-PROMPTER-DEVELOPMENT-PLAN.md) for decision gates and responsibilities. Supporting audits: [product reality](ASTRA-PROMPTER-PASS1-PRODUCT-REALITY.md), [substitution benchmark](ASTRA-PROMPTER-PASS2-MATURE-PRODUCT-BENCHMARK.md), [intent/value](ASTRA-PROMPTER-PASS3-INTENT-VALUE.md), [architecture/evidence](ASTRA-PROMPTER-PASS4-ARCHITECTURE-EVIDENCE.md).

## 1. Executive Verdict

**C — STRATEGIC REFOCUS REQUIRED**

Prompter contains a valuable insight: an AI system should help a person discover what matters, distinguish their decisions from machine guesses, and preserve those decisions while useful work gets done. The current product expresses that insight too narrowly as an interview that produces an agent specification.

**The team built too much around deciding when to ask, before proving why users should add this preparation layer at all.** Several components are justified; the assembled proposition is not yet justified relative to direct use of a capable AI.

The next era should optimize **accepted outcomes with less human effort**. Its first target should be a narrow, recurring work situation in which a nontechnical owner delegates a task that depends on private rules and must revise the result. Prompt quality is an intermediate diagnostic. It is no longer the product objective.

Freeze AUQ expansion and Desktop expansion. Spend the next 30 days comparing real work with and without Prompter. Continue product investment only if the added layer produces a material benefit that survives a stronger baseline and repeat use. If it does not, retain useful internal tooling and stop treating the standalone product as an entitlement.

Confidence is high in the architectural mismatch and evaluation gap, moderate in the proposed opportunity, and low in any claim of market demand. This review supplies a direction worth testing, not proof that the new direction will work.

## 2. What Prompter Actually Is Today

It is a BYOK task-specification builder with local session persistence and an optional coding-agent launcher.

The user supplies an idea. A model creates a structured intent summary, provisional theory and decision frontier. The engine asks generated choice questions while the frontier contains blocking candidates, then compiles an instruction document. Desktop can dispatch that document into a local harness. The product does not verify that the user's actual task succeeded.

The README describes an older, smaller prompt compiler. The interface describes an Intent Workbench. Desktop suggests an execution environment. The schemas make `AgentReadyArtifact` the successful endpoint. Those identities do not agree about where responsibility ends.

This is real stateful software with worthwhile engineering. It is also a product whose main success state is still **being ready to ask another AI to do the work**.

## 3. What Prompter Should Become

**Proposed definition:** Prompter helps a person turn an incomplete want into a result they accept, by uncovering the few decisions only they can make and keeping those decisions intact as AI produces and revises the work.

| Timeframe | Product definition | Boundary |
|---|---|---|
| Current | Interactive task-specification builder | Mostly ends at an instruction document |
| Near term | A task partner for nontechnical owners of one recurring office/operations workflow | Uses the owner's real material and rules, produces a useful sample/result, carries corrections into one downstream execution route |
| Long term, conditional | A persistent task relationship across repeated work and changing tools | Remembers what the person actually approved, updates that understanding from outcomes, and uses the most appropriate available capability |

The first users should be reachable people who regularly repeat consequential work, own its acceptance criteria, and experience rework when an AI misses a private convention. Monthly report consolidation or an internal document-review workflow are plausible pilot settings. Invoice handling is a candidate, not a validated market selection. Choose one from observed access and repeated pain, not from which example is easiest for an Agent to build.

Prompter is **not** a universal questionnaire, a prompt marketplace, a new general AI model, or a full replacement for an established agent workspace. It should not require users to understand its internal decision machinery.

If Prompter succeeds, removing it should make people repeat their instructions, rediscover their decisions, and correct the same consequential mistakes again. Today that dependency has not been demonstrated.

## 4. Why Prompter Should Exist

**There is currently no demonstrated general reason to put Prompter in front of ChatGPT, Claude, Kimi, Codex or ZCode.** Most representative tasks should start directly in the capable tool unless Prompter can show a specific incremental benefit.

The competitive baseline already includes ordinary clarification, project context, direct artifacts, conversational revision and, in relevant products, execution/review. These are documented capabilities, not assumptions that competitors always perform them well. [ChatGPT projects](https://learn.chatgpt.com/docs/projects), [Claude artifacts](https://support.claude.com/en/articles/9487310-what-are-artifacts-and-how-do-i-use-them), [Kimi Agent](https://www.kimi.com/en/help/agent/agent-overview), [ZCode Agent](https://zcode.z.ai/en/docs/agent-framework).

Prompter earns a place only where it measurably prevents expensive misunderstanding or removes repeated human effort. The strongest candidate is continuity of user decisions across a recurring workflow: the private template, the exception policy, the correction made last time, and the reason the owner rejected a plausible output.

Portability is a possible benefit when users actually move between agents. It is not a benefit merely because export works. Project memory is a possible benefit when it improves later work. It is not a moat merely because data is stored.

The required comparison is:

> Raw request + the same material → capable AI with normal conversation and tools
>
> versus
>
> Raw request + the same material → Prompter → the same capable AI and tools.

Measure both paths through accepted completion, including setup, questions, waiting, repair and verification. A richer intermediate prompt does not settle this comparison.

## 5. Did We Lose the Plot?

**Yes, in the objective being optimized.** The team kept the original principles in its vocabulary but increasingly organized development around AUQ correctness.

The historical sequence is understandable: missing decision identity → commit records → compile guards → ask policy → stop classification → conflict registration → registration ledger. Each step responds to an observed defect. Taken together, they create a loop in which the next defect in the clarification mechanism repeatedly becomes the next product priority.

Meanwhile, contextual file access, a useful direct result, correction after completion and learning from execution remain weak or absent. The software can carefully explain why a decision belongs to the human while failing to give that human the thing they requested.

The correction is to change the unit of progress. A release counts when a person achieves something more reliably or with less effort. It does not count merely because one more category of model inconsistency has a guard.

## 6. Product Craft Verdict

The interface is readable and reasonably restrained at the component level. The owner is right that it lacks the coherence of a mature product, but a visual redesign alone would leave the central problem intact.

| Layer | Finding | Consequence |
|---|---|---|
| Cosmetic | Dense artifact sections, repeated headings, long explanatory text, inconsistent product framing | Reduces confidence and increases reading effort; fix after the interaction promise is chosen |
| Interaction | Technical setup before value; a stage-bound composer; limited correction after completion; a full artifact for tiny tasks | Makes users serve the workflow instead of letting the workflow follow them |
| Architectural UX | Success means compile; research cannot recur naturally; execution has no acceptance/correction return path | Prevents the most coherent interaction even if every screen is polished |

Mature products tend to keep the same task and result recognizable while users add context, review work and revise it. Prompter has persistent sessions but changes its apparent contract from interviewer to document generator to process launcher.

First improve the transaction: useful output early, conversation available throughout, visible consequences of a choice, and correction without restarting. Then make typography, density and transitions serve that transaction. A new design system is not the next strategic bet.

## 7. Intent Intelligence Verdict

Prompter performs genuine interpretation, but its product machinery mainly **manages uncertainty during instruction preparation**. It has less ability to learn the user's need by inspecting material, presenting a result, and observing a correction.

There is evidence of local intent gain: a good question can reveal a missing goal, an internal template or a real conflict. Historical examples are useful. There is not yet a credible estimate of **net incremental intent or execution gain over direct AI**.

The fresh “DeepSeek 官网” run resolved a fork that Prompter partly manufactured, then produced a 3,504-character task specification. The raw same-model control returned the address directly. In historical C117, the product already placed a usable translated sentence inside a choice, then continued to a 3,103-character translation specification. A same-model judge rated that MAJOR_GAIN while excluding the wrong output form from scoring.

Authority is also narrower than the labels suggest. Fresh deterministic probes retained “Upload invoices to cloud services” against “Do not upload…” and the equivalent Chinese photo-overwrite contradiction. These are counterexamples to a universal guarantee, not measured failure frequencies. Another probe showed that “I don't know; explain the options” can become a committed decision and trigger compilation. Preserving the identity of a reply is not enough to establish that the person decided.

Understanding must include recognizing when the user needs an explanation, a preview, evidence, or a correction—not only a choice.

## 8. Latency Verdict

**Interaction cost is not proportional to task complexity.** This is an architectural problem compounded by model/provider behavior.

The ordinary path requires two logical model calls even without questions; each answered question adds two more. Initial research can add search and another analysis. Long repeated policy prompts, structured output and bounded repair amplify the cost.

The completed trivial run spent **342.828 seconds across four server-observed operations**, excluding reviewer deliberation. The direct same-model raw API control took **17.634 seconds**, but was itself too verbose and had no live verification. This is one diagnostic contrast, not a universal speed ratio or a mature-app benchmark.

Of six further fresh first-turn probes, five timed out around 300 seconds; the debugging question arrived after 223 seconds. These establish poor availability in that provider window. They do not establish that five task domains failed semantically, nor isolate provider load from protocol, structured decoding or recovery. Historical browser runs used a different protocol/search configuration, so their latency figures must not be pooled with these.

The appropriate response is fewer unnecessary operations, useful partial results and an honest direct path, plus measured provider reliability. Increasing timeouts or merely changing the spinner does not solve the task-level cost.

## 9. Domain Generality Verdict

The intent fields are general enough to express many domains as text. The system's **capabilities and outcome model are not yet general enough**.

Debugging needs repository/log context. Photo renaming needs actual files and a preview. Invoice work needs representative inputs and a real target format. Academic writing needs the assignment and source material. Audio research needs recordings, evidence and experiments. These cannot be supplied by adding domain names to prompts.

Current input/context access is limited, search is essentially an initial augmentation pass, retrieved evidence does not flow directly into every later stage, and the final schema is an instruction document for an agent. A local workspace anchor is not equivalent to giving the understanding model access to the workspace.

Build a general **relationship between want, material, human choice, action and feedback** within one proven workflow. Expand only when that relationship transfers. Do not build a template collection to conceal missing capabilities.

## 10. AUQ Verdict

**Prompter has become organized around AUQ to a degree that reverses the intended hierarchy.** AUQ should be a small, optional part of moving a want toward a result.

If AUQ disappeared today, the remaining provider/form/artifact/launcher pieces would not clearly express the original product. The product's main action vocabulary is still analyze, question, update and compile.

The complexity was **partly earned**. Exact selection identity, active-history commits, Back and bounded recovery address real failures. The semantic scaffolding around stop classes, conflict words, fork enumeration and lexical authority is more provisional than its terminology suggests.

Freeze the subsystem for comparison. Do not immediately delete it, and do not give it another phase by default. Its future size should be determined by an ablation against a simpler task interaction and a stronger model.

## 11. Desktop Verdict

**DEFER**

Retain the prototype and its evidence. Stop adding harnesses, packaging polish and execution theater until the pilot demonstrates that local context or execution materially improves the chosen workflow.

The actual Electron shell launches and detects installed harnesses. That is an engineering asset. It does not currently own the downstream conversation or establish task success. A subprocess exit is not an accepted outcome. The bridge also exposes broad execution modes and a workspace model that needs explicit task boundaries before relying on it for consequential real work; this review did not dispatch a downstream agent.

If the winning workflow needs local files and users choose Desktop because it reduces their effort, reconsider investment. If an existing workspace or lightweight handoff provides the same benefit, do not duplicate the host product.

## 12. Prompt Backend Verdict

Prompt is **an appropriate optional first backend that has become an accidental product identity and a strategic limitation**.

The coupling is deep enough to matter: terminal state, operation set, artifact schema, renderer, primary buttons and harness handoff all assume compilation. A direct-answer outcome is not merely a new renderer. It changes what the task considers complete.

The generic intent representation can survive. The artifact representation should be understood as one adapter. The initial conceptual outcome boundary needs only three possibilities: produce a useful result; obtain essential context/judgment; prepare a bounded handoff. Research and execution are capabilities used within those possibilities. A large routing taxonomy or plug-in marketplace is premature.

## 13. Model-Tuning Verdict

The architecture mixes model-independent principles with a substantial but unquantified layer of model accommodation.

Keep exact user acts, provenance distinctions, correction, recovery, scoped execution and acceptance even if models improve dramatically. Keep a thin provider boundary and explicit resource limits. Reassess the exact output budgets, repair ladders, classification prompts, lexical detectors and routing ledger after a model upgrade.

GLM-5.3/Flash dominates historical execution and judging. Repeated cases informed policy examples. That creates a significant overfitting risk even though production has no case-ID switches. A stronger model could make some machinery unnecessary; it cannot supply absent context or an absent outcome-feedback channel.

No valid percentage of removable complexity can be inferred from this evidence. Require the same task set under a concise baseline and a stronger model before claiming that the current scaffolding is universal infrastructure.

## 14. Evaluation Verdict

Trust the evidence for what it actually measures:

| Evidence | What the owner can trust | What it cannot establish |
|---|---|---|
| Current full suite: 676 passed, seven skipped | The covered deterministic contracts and regressions hold at the reviewed baseline | Product value, general semantic fidelity or market demand |
| Live states and exact quotations | A particular behavior happened, including useful questions and harmful assumptions | Its population frequency or cause without controls |
| Historical 18/19 meaningful-or-major artifacts | Same-family judges found added specification content in the selected sample | An advantage over direct AI or accepted downstream outcomes |
| Hidden-intent recall and stop timing | Stress-test diagnostics under a particular authored rubric | That every gold question was necessary for real users |
| Small/incomplete holdouts | Limited examples outside the immediate tuning set | Broad generalization or reliable per-domain claims |
| Fresh raw-request control | A concrete counterexample to universal need for the layer | A complete competitive benchmark |

**Evaluation has become too self-referential at the product-value level.** Retain its useful regression infrastructure; change the endpoint being judged.

The historical audit also found denominator problems. UX-4's raw records show two holdout completions, not the report's three. AUQ-3.4 mixes a confirmation repeat into a 15-ask headline that does not match its six-trajectory table. Partial runs sometimes count commits as questions. These corrections are detailed in PASS 4; they should prevent overconfident conclusions, not distract into a new reporting platform.

Missing evidence is specific: ordinary users; accepted results; complete effort/time/cost; matched raw-request controls; a concise clarification baseline; a stronger-model comparison; and repeat use with real corrections. The next evaluation must permit direct answers, previews and evidence retrieval to win without following AUQ's preferred path.

## 15. Counterfactual Rebuild

**PARTLY**

I would keep a current task brief, explicit user decisions, a provisional interpretation, recovery and an optional handoff. I would build the interaction around a useful result that the person can correct.

```mermaid
flowchart LR
  Want[Want + relevant material] --> Brief[Current task understanding]
  Brief --> Step{Useful next step}
  Step --> Result[Answer / draft / preview]
  Step --> Ask[Essential context or human decision]
  Step --> Agent[Bounded agent task]
  Ask --> Brief
  Agent --> Result
  Result --> Review[Accept or correct]
  Review --> Brief
```

Compared with today's product, this makes an interview optional, an artifact a possible output, and the user's reaction to actual work a first-class input. It does not start with memory infrastructure, an agent orchestration framework or a universal capability router.

For the **delete 30% test**, remove conceptual obligations before removing safeguards: universal compilation, the compulsory strategy document for tiny tasks, stage-bound question generation, policy settings exposed to end users, and Desktop as a parallel product agenda. Treat the registration ledger and overlapping explanations as ablation candidates. Preserve exact choices, correction and recovery.

The **20% that plausibly carries 80% of value** is capturing the want and material, showing a useful interpretation, eliciting a consequential choice, preserving it, and enabling a faithful result/handoff with correction. The percentages are diagnostic targets, not measured retention claims. Verify preservation before deleting anything.

## 16. KEEP / SIMPLIFY / REMOVE / MISSING

### KEEP

- The original human problem and separation of user authority from model inference.
- Stable identities for user acts, active-history provenance, recoverable sessions and Back.
- Bounded transport/recovery, a thin provider boundary and truthful error reporting.
- Portable task briefs and the ability to show concrete choices when they help.
- Existing regressions as engineering checks, including tests that document honest limits.

### SIMPLIFY

- The repeated Ask Policy and overlapping provisional explanations, subject to ablation.
- The frontier's role: decisions should block an actual next action, not define the entire product.
- Artifact length and provenance presentation, while retaining inspectable source evidence.
- The boundary between conversation, context gathering and decision commitment.
- Model workarounds, each with a measured need and an expiry condition.

### REMOVE

- The product assumption that successful understanding must terminate in a prompt.
- “Artifact got longer/better structured” as a product-success argument.
- Guaranteed semantic-authority language unsupported by lexical checks.
- AUQ phase progression, Desktop expansion and feature count as default planning units.
- Evaluator exemptions that excuse the wrong output because it matches the current product shape.

These are strategic removals from the product contract and roadmap; this review removes no production code.

### MISSING

- A defined initial user and recurring problem with evidence of willingness to return.
- Access to the material needed to understand the actual task.
- A useful result early and a natural correction path throughout the task.
- Acceptance evidence and a return path from execution.
- A complete comparison against the same downstream AI used directly.

## 17. Durable Moat

**No durable moat is established today.** Prompt formatting, a choice UI, longer policy prompts and a harness launcher are readily substituted. Better models will further reduce the value of generic clarification alone.

A potential durable advantage is an accumulated, permissioned understanding of a recurring workflow: what its owner approved, what they corrected, what the real material means, and which results actually worked. Portability may make that understanding useful across tools. This only matters if the user benefits repeatedly and if ordinary incumbent project context does not provide the same value.

The moat would be earned through trusted workflow fit, reliable correction and outcome history, plus access to users who return. It would not come from owning more abstract decision types. Do not build a memory platform or data collection program before proving the recurring benefit.

## 18. Three Strategic Bets

These are sequentially gated bets, not three teams or simultaneous platform builds.

### Bet 1 — Prove value in one recurring delegation workflow

**Hypothesis.** For nontechnical owners whose repeated work depends on private rules, Prompter can reduce active human effort or improve accepted completion enough to justify an additional layer.

**Why this bet.** It addresses existence, audience and willingness to return before optimizing mechanics. It has greater leverage than another general benchmark or visual redesign.

**Supporting evidence.** Internal-template and policy cases expose information general models cannot invent. Historical clarification sometimes resolves real conflicts. No current evidence establishes net benefit; this is the central uncertainty.

**Risk.** Direct AI with the same files and a short instruction may perform equally well. The chosen users may not repeat the task or may not want a separate tool.

**Disconfirming test.** Counterbalanced real tasks against direct capable AI and a concise clarification baseline show no material benefit after one bounded learning cycle, or users stop voluntarily returning once supervised tests end.

**Owner responsibility.** Recruit and observe users, choose the workflow, define meaningful acceptance, and decide whether the result is worth a product.

**CTO responsibility.** Preregister comparisons and decision rules, control task/model/context differences, adjudicate contradictory evidence, and decide stop/continue.

**Coding Agent responsibility.** Prepare repeatable task copies, collect timings/cost/failures, run bounded comparisons and preserve exact artifacts. Do not invent the market or redefine success to fit the output.

**Exit criteria.** The provisional pilot gate in the development plan is met across real repeated tasks: material effort or acceptance gain without increased critical violations, plus unprompted repeat use. A polished demo does not meet it.

### Bet 2 — Preserve the person's decisions through actual revision

**Hypothesis.** Keeping confirmed choices and corrections attached to a task across result revisions is more valuable than maximizing initial clarification completeness.

**Why this bet.** It targets a need that survives stronger models: the user changes their mind, new evidence arrives, and the next result must reflect that change. It also tests the most promising durable capability without building a general memory system.

**Supporting evidence.** Commit/Back mechanisms solve real identity problems. Current completion has no natural correction loop; model summaries and lexical checks remain fallible. Historical authority leaks show why preservation matters.

**Risk.** Ordinary conversation/project context is enough. More bookkeeping may create new work, and preserving stale choices can be as harmful as forgetting them.

**Disconfirming test.** After a real correction or changed input, the thin task record does not reduce repeated instructions or critical drift relative to the baseline, or users cannot recognize/control what remains authoritative.

**Owner responsibility.** Make genuine corrections, explain what should remain fixed, and judge the next result without reading implementation details.

**CTO responsibility.** Define current authority, supersession and evidence boundaries; choose the minimum state needed; keep a dependency graph and universal memory out of scope.

**Coding Agent responsibility.** Prototype only the smallest task/result revision path justified by Bet 1; evaluate late corrections, “I don't know,” conflicts, new evidence and interrupted sessions.

**Exit criteria.** Across at least two real cycles, users need fewer repeated instructions and the revised outputs honor current choices; no critical stale-choice violation is observed in the pilot. Report the small sample limit. Continue only if this adds benefit beyond Bet 1's baseline.

### Bet 3 — Make the added layer proportional and easy to enter

**Hypothesis.** Users will retain the valuable decision/context support if simple requests receive immediate useful work and the workflow fits where they already operate.

**Why this bet.** The standalone BYOK funnel and universal compiler tax can erase otherwise useful intelligence. This bet tests distribution and interaction together without building a new general AI client.

**Supporting evidence.** The trivial live run and historical translation case choose the wrong terminal output. Mature substitutes already combine input, result and revision. Current first-use configuration asks the least technical target user to manage the most technical setup.

**Risk.** Once the heavy pipeline is removed, little differentiated value remains. An embedded entry may be inconvenient or impossible in the host tools users actually choose.

**Disconfirming test.** A thin entry/direct-result prototype remains slower or more burdensome than direct AI, or users bypass it because the brief/continuity adds no benefit.

**Owner responsibility.** Test unaided first use, trivial-task expectations and voluntary return in the real setting; choose the product surface from observed behavior.

**CTO responsibility.** Decide the smallest host/entry and three-way outcome boundary, define latency/effort guardrails, and refuse a universal router or Desktop expansion without evidence.

**Coding Agent responsibility.** Build a disposable comparison surface only after the relevant evidence gate; instrument first useful result, corrections and handoff; preserve an immediate way to bypass Prompter.

**Exit criteria.** First use requires no researcher explanation for the target users; simple-task effort/wait is near the direct baseline; the users who benefit from Bet 1 continue choosing the entry on later tasks. If bypass wins, make Prompter a narrower component or stop the standalone surface.

## 19. What We Should Stop Doing

Stop immediately:

1. Planning another AUQ/stopClass/registration implementation phase from the current failure list.
2. Treating a generated artifact or passing tests as proof of product value.
3. Tuning repeatedly against C117/C010/C007 and calling same-bank improvement generalization.
4. Asking users to make low-value technical choices before inspecting available evidence.
5. Building a template collection, memory platform, agent orchestration system, automation framework or capability marketplace.
6. Expanding Desktop/harness coverage or commissioning a major visual redesign before choosing the transaction and user.
7. Extending retry/time limits to rescue a benchmark without counting that cost in the user experience.
8. Accepting “the remaining problem is the model” as a reason to preserve product claims the system cannot guarantee.
9. Letting an Agent's successful implementation decide what deserves to be built next.

Safety, data-loss or plainly broken recovery defects found in the chosen pilot can receive narrow fixes through normal review. This exception must not become a new architecture program.

## 20. Next Development Era

The next era is **prove that people get better results, then preserve what makes that improvement repeatable**.

For the next 30 days, most effort should go to selecting one real workflow, observing users, running matched outcome comparisons and understanding where corrections actually occur. Use the existing product and small disposable experiments. Do not start by rewriting the core.

For the next six months, conditional on that evidence, prove one capability: **a person can delegate repeated work, correct the result, and see that correction reliably improve the next cycle without restating everything**. Add context, execution or memory only as that capability requires. Expand to a second adjacent workflow only after the first retains users and its benefit survives a stronger model baseline.

The [development plan](ASTRA-PROMPTER-DEVELOPMENT-PLAN.md) sets four horizons and a lightweight Owner → CTO → Agent decision loop. Two consecutive local fixes without user-visible improvement, a model upgrade that removes the measured advantage, or a major expansion request reopens strategy. Test success with continuing owner dissatisfaction is a reason to examine the objective, not to add more tests of the same mechanism.

## 21. Owner-Level Explanation

You started with a useful human problem: people can want something without knowing how to describe what they need. The team built a system that takes this seriously. It records choices, tries not to invent requirements, and can recover from mistakes.

But it gradually became very good at preparing another AI to work. That is not the same as making your own work easier. Some tests rewarded the preparation even when you still did not have the answer or result you wanted.

The valuable part is the care taken with what the human actually means and decides. Keep that. Stop protecting the interview and prompt document as the product's identity.

Your next job is to watch real people complete real tasks both with and without Prompter. Look for less explanation, less checking, fewer consequential misunderstandings, and a reason to return. Let the CTO design a fair comparison and let Agents do the execution and evidence collection. Keep the product decision with you.

If Prompter succeeds, it will feel like a helper that understands your work better each time and carries your decisions into results you accept. If a capable AI already does that just as well with less effort, we should accept the evidence and stop adding a layer.

# QUESTIONS THE TEAM SHOULD HAVE ASKED EARLIER

1. **What result would make a real user say this task is finished?** The current evaluation exempts wrong output forms. Define completion before evaluating the mechanism.
2. **Who has enough repeated pain to adopt another tool, and how do we reach them?** The least technical users face BYOK setup; the most technical users have strong substitutes. This audience/distribution contradiction is more fundamental than visual taste.
3. **Which costly mistake is prevented that the downstream agent would not catch itself?** This distinguishes useful intent support from duplicated planning.
4. **What can we learn from a draft, file or sample before asking?** A question is one learning method. Concrete work can reveal preferences that a person cannot specify abstractly.
5. **Who owns the task when the prompt is handed off, and how does the result change our understanding?** Without a return path, the product cannot learn whether its extra layer helped.
6. **What evidence would make us remove a mechanism or stop the product?** Every new concept needs a measured purpose and a sunset condition. Historical effort does not create permanent value.
7. **Are we preserving a user decision, or merely preserving our wording of an answer?** Choice identity, consent to an example, a request for explanation and actual commitment are different events.
8. **Can a user correct us without starting over, and will the correction survive the next result?** This is central to “I don't know what I need,” not a secondary convenience.

# Explicit Answers to the 26 Special Questions

| # | Question | Answer |
|---:|---|---|
| 1 | Still solving the original human problem? | Partly. It clarifies wants but narrows progress to instruction preparation; it poorly supports discovery through useful results. |
| 2 | Understanding or uncertainty management? | Both, with product machinery weighted toward uncertainty management. |
| 3 | Why exist beside general AI? | Only if it reduces consequential misunderstanding or repeated effort beyond direct AI with the same context. This remains unproven. |
| 4 | Measurable Intent Gain? | Local artifact/decision gains are observed. Net incremental intent and execution gain over a fair baseline is not measured. |
| 5 | Enough value for the extra layer today? | Not demonstrated generally; the trivial and translation cases show clear excess cost. Complex recurring workflows are a testable opportunity. |
| 6 | AUQ disproportionate complexity? | Yes relative to validated product benefit, although several components are individually justified. |
| 7 | Was complexity evidence-justified? | Identity/recovery/transport strongly; semantic policy/ledger additions partially and provisionally; the total product proposition no. |
| 8 | Overfitted to GLM? | Significant risk from model concentration, repeated cases and same-family judges; extent unmeasured. |
| 9 | Stronger models remove machinery? | Probably some classification, enumeration and repair scaffolding; this requires ablation, not assumption. |
| 10 | True invariants? | Exact user acts, current authority/correction, source distinctions, scoped action, recovery and result acceptance. |
| 11 | What may disappear? | Long policy scaffolding, lexical conflict/traceability patches, routing inventory and parts of structured repair. |
| 12 | Self-referential evaluation? | Yes at the product-value level; C117 explicitly exempts the wrong deliverable form. Engineering tests remain useful. |
| 13 | Prompt generation the near-term focus? | No as the product goal; yes as an optional, inexpensive handoff backend. |
| 14 | Prompt identity hard-coded? | Yes across terminal schema, operations, state/UI and handoff. |
| 15 | Explicit outcome routing? | Yes as a small foundational boundary: result, essential context/decision, or handoff. A universal router is premature. |
| 16 | Desktop investment? | DEFER expansion until local context/execution wins a workflow comparison. |
| 17 | Research/coding/writing/office/future domains? | Generic text fields can express them; context, evidence lifecycle, tools and outcome feedback currently limit real support. |
| 18 | Biggest overlooked problem? | No accepted-outcome loop or demonstrated reason for an identifiable user to retain an extra product layer. |
| 19 | Biggest overlooked opportunity? | Use results and corrections to learn intent and preserve it across repeated work, instead of demanding completeness up front. |
| 20 | Absolutely not next? | Another AUQ phase, template zoo, memory platform, broad automation/router/orchestration, Desktop expansion or full UI rebuild. |
| 21 | Next 30 days? | Freeze expansion; recruit one workflow; compare accepted tasks against direct AI; test repeated corrections and voluntary return. |
| 22 | Next six months? | Conditionally prove that one recurring task improves across cycles without repeated explanations; otherwise stop or narrow further. |
| 23 | Owner personally tests? | Unaided first use, whether choices feel relevant, teach-back of understanding, real corrections, accepted results and desire to return. |
| 24 | CTO personally decides? | User/problem hypothesis, fair baseline, evidence sufficiency, minimum architecture, model-ablation strategy and stop/continue. |
| 25 | Delegate completely to Agents? | Bounded implementation, test execution, reproducible experiment tooling, timing/cost collection and auditable reports under a frozen brief. |
| 26 | Trigger next review? | Two fixes without felt improvement; tests green but users dissatisfied; loss of baseline advantage; model upgrade; rising conceptual cost; contradictory evidence or major expansion. |

## Review boundaries

The current suite passed **676 tests with seven skipped and no failures**; Electron compilation passed. Fresh browser and actual Electron walkthroughs used isolated profiles. Live probes used the existing authorized local model configuration without exposing credentials. No downstream harness was dispatched, no external user participated and no production behavior was changed. Competitor research used official documentation rather than logged-in comparative usability trials. The review's new recommendation remains a hypothesis to be tested under the development plan.
