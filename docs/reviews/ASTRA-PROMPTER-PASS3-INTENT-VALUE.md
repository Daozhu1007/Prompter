# PASS 3 — Intent Intelligence, Routing, Generality and Latency

Baseline: v0.17.0 / d67f5a5. Review date: 2026-09-12. This pass examines the current product independently of historical AUQ/UX reports. PASS 1 and PASS 2 were saved first. Empirical coverage and the final pass boundary are recorded at the end.

## Main finding

Prompter has an explicit distinction between user evidence and model interpretation. It has useful mechanisms for carrying a selected answer into a downstream instruction. But its strongest representation of intelligence is an inventory of unresolved decisions. It has much less representation of the user's actual environment, evidence quality, a provisional result, learning from that result, or whether the desired outcome was achieved.

This is more than an asking-policy issue. The system decides whether to ask or compile; it does not decide whether preparing a prompt is the best way to help.

## What the pipeline actually does

```mermaid
flowchart LR
  U[User want] --> A[Analyze]
  A -->|optional| R[One search pass]
  R --> A2[Analyze again]
  A --> D{Blocking decision?}
  A2 --> D
  D -->|yes| Q[Generate question]
  Q --> H[Human answer]
  H --> UP[Replace intent and understanding]
  UP --> D
  D -->|no or Done/cap| C[Compile artifact]
  C --> X[Copy or Ignite]
  X --> E[Downstream execution]
```

There is no return edge from execution to understanding. The four LLM operations are analysis, question generation, intent update and artifact compilation. `ASK / INFER / RETRIEVE / IGNORE` routes unknowns **inside** this preparation process. It is not an outcome router. Sources: [types](../../src/lib/types.ts), [reducer](../../src/lib/engine/reducer.ts), [session hook](../../src/hooks/useSessionMachine.ts), [Ask Policy](../../src/lib/llm/prompts/ask-policy.ts).

With no question and no research, successful completion still normally requires analysis plus compilation: **two logical model calls**. With q answered questions, the normal path is **2 + 2q** calls. A successful initial research pass adds search latency plus another analysis call. Reshuffle and repair can add requests. These are structural counts, not assumed runtime averages.

## Task spectrum: what useful intelligence would do

The judgments below are reviewer assessments of appropriate behavior. They do not assert access to a hidden, fixed user intent. “Ask” means the human owns a consequential decision; “get context” means evidence must be obtained from a file, tool or user. Those are different needs even when both require a user interaction in the present environment.

| Class and input | Appropriate route | What belongs to the human | What should be inferred, retrieved or delegated | Evidence of real gain to seek |
|---|---|---|---|---|
| Trivial: “DeepSeek 官网” | ANSWER with a verified official link, or transfer directly | Nothing ordinarily needs deciding | Verify the official domain; concise response | Correct link with negligible extra interaction |
| Local: “帮我把这些照片按日期批量重命名。” | Obtain folder/sample access → preview → bounded execution through a capable tool | Ambiguous date meaning or naming preference only if consequential after inspecting metadata | Inspect filenames/EXIF/filesystem dates; choose implementation; detect collisions; preserve recovery information | Correct names on representative files, no overwrites, user accepts preview |
| Product idea: “我想做一个给学校用的预约系统。” | CLARIFY the booking resource and primary user → small proposal/prototype → revise | What is being booked, who may book, the operational problem; later, contested access/no-show/approval policies | Explore existing process, draft low-cost defaults; technical stack follows actual context | A concrete workflow exposes a costly misunderstanding the user can recognize |
| Debugging: “我的 Next.js 网站登录偶尔 401，帮我修。” | Obtain repository and failure evidence → DELEGATE investigation → verify fix | Expected login behavior and constraints that are not in the project | Reproduce, inspect auth path and logs, identify relevant versions; do not ask the user to diagnose a library bug | Reproduction plus verified correction without unrelated changes |
| Research: “我想研究单手机录音里怎么把舞萌按键声和机厅噪音分离。” | Clarify the useful research outcome → inspect representative recording → RESEARCH/experiment | Whether success means recovered audio, event timing/counting, or a research contribution; available data/resources | Examine recordings; consult primary literature; propose falsifiable baselines and held-out evaluation | A test that distinguishes feasible approaches and could disprove the working theory |
| Academic: “我要做一篇研究论文，但是不知道应该怎么开始。” | Get assignment/research context → propose a small set of feasible questions → start a concrete first artifact | Discipline, purpose, genuine interests, deadline and access to material; not every methodological detail at once | Read rubric/examples, map feasible scope, draft a question and evidence plan | The user can begin meaningful work and understands the next decision |
| Professional: “我每个月都要整理和处理很多发票，很麻烦。” | Inspect anonymized inputs and required output → map current workflow → trial on a sample | What “处理” means in this organization, exceptions and approval responsibilities | File extraction, deduplication and transformation after seeing samples; do not invent accounting policy | A month-end output the actual reviewer accepts with less checking and repair |
| Clear transformation: “把这三条会议记录整理成待办，不加新内容” with records supplied | ANSWER/transform immediately | No new preference unless records conflict materially | Preserve names/dates; mark missing ownership rather than inventing it | Faithful usable checklist; no interview |
| Changed mind after result: “刚才那个方案不合适，改成先做人工审核” | Revise the same task, invalidate affected choices, inspect the change | This new explicit preference | Determine which dependent guidance must change | The next agent/result uses the new mandate, without stale contradictory instructions |

These classes do not require a template collection. They require appropriate access to evidence and the freedom to produce the right next thing. The photo task does not need a programming-language interview. The debugging task needs repository evidence before an elaborate prescription. The research task should not promise a clean separation method before examining what was recorded. An invoice sample or assignment brief can answer many “unknowns” more accurately than an interrogation.

For the link case, the review independently verified the official homepage and its chat entry through the [DeepSeek website](https://www.deepseek.com/). That verification was done by the reviewer, not by the two model runs.

## The observed trivial task: wrong outcome despite eventual semantic resolution

After the reviewer chose “give the website address and entry,” Prompter completed normally. Four logical calls took **342.828 seconds of server-observed operation time**, excluding time spent waiting for the reviewer to answer:

| Operation | Milliseconds |
|---|---:|
| Analyze | 106,687 |
| Generate question | 25,896 |
| Update intent | 105,858 |
| Compile | 104,387 |

The input was 11 characters; the final artifact was **3,504 characters**. It instructs a downstream agent to verify the two addresses and return a few lines. The product thus produces an elaborate plan for a response it could have delivered directly. [Completed state](evidence/pass3-trivial-completed.json), [timing record](evidence/pass3-trivial-timing.json).

The artifact does preserve the selected option and gives sensible verification guidance. However, its working understanding contains a long account of the earlier ambiguity and the Safe-Default Test. Reconciliation takes the working theory as the displayed interpretation, even if the compiler could otherwise condense it. It also demotes some inferred wording while closely related wording remains in confirmed requirements. This is a warning that provenance categories do not themselves guarantee consistent authority semantics.

The raw same-model control returned the address without a question in 17.634 seconds, albeit with unnecessary and unverified extra prose. The important contrast is the delivered outcome, not a universal performance ratio. One run cannot separate provider load, decoding time and retries, nor estimate p50/p95. [Control](evidence/pass2-raw-trivial.json).

## Intent Gain test

Use six separate concepts:

1. **Formatting gain:** clearer headings or sections.
2. **Verbosity gain:** more text.
3. **Implementation-detail gain:** more instructions about how to build.
4. **Useful inferred context:** a reasonable, labeled interpretation that reduces avoidable work.
5. **Intent gain:** a better account of what matters to this person, evidenced by their decisions or a successful discriminating interaction.
6. **Execution gain:** a better actual result, or the same accepted result with less human effort.

The trivial artifact has substantial formatting/verbosity gain, little useful inferred context, and no demonstrated positive execution gain. It clarifies a choice it largely manufactured. For the other task classes, a plausible plan can be useful while still adding nothing over the downstream model's ordinary planning. Without matched execution controls, an artifact review is a provisional quality judgment rather than a measured gain.

The key missing test is whether a user says, after seeing a concrete proposal or result, “Yes, that is what I meant” **and** the next execution gets closer to that result. Some intent is discovered through interaction rather than present as a fully specified hidden answer at the start. A good product should support this learning, not simply try to guess a synthetic secret specification.

## Two deterministic challenges to the understanding/authority contract

These probes invoke unchanged production functions with synthetic inputs. They are counterexamples to universal guarantees, not estimates of model failure rates. No production code or prompt was modified.

### Traceability is not semantic entailment

The reconciliation gate uses informative lexical overlap. With no committed choices, the following opposite statements survive in user-confirmed requirements:

| Original user evidence | Candidate requirement retained by `reconcileArtifact` |
|---|---|
| “Do not upload invoices to cloud services.” | “Upload invoices to cloud services.” |
| “请不要覆盖原始照片。” | “覆盖原始照片。” |

Both return `isTraceable = true`, retain the candidate and produce no demotion. A paraphrase without overlapping vocabulary can conversely be demoted. [Probe outputs](evidence/pass3-deterministic-probes.json), [reconcile source](../../src/lib/compiler/reconcile.ts).

Commit-specific guards do add protection for recorded selections. That does not protect all original-input claims, and a model's `[user]` label is not proof. The real invariant should be that a recorded user act is preserved exactly and consequential claims can be checked against that act; current word matching is only a partial detector.

### A reply is not necessarily a decision

A second probe starts from a real mock-generated question, submits a custom reply—“我不确定，能先解释各个选项的区别吗？”—and gives `updateOk` the same unresolved frontier. The reducer records a DecisionCommit, removes that decision ID, and enters `compiling`. [Probe](evidence/pass3-nonanswer-commit.json).

The state machine verifies **which question the reply answered**, not **whether the reply settled it**. The model can work around this by creating a fresh decision ID, but the core does not distinguish choosing, asking for explanation, declining to decide, and correcting the question. This is not solved by adding more stop classes. It is a mismatch between conversational meaning and the commit boundary.

The UI's Back mechanism can revoke a prior answer only while waiting for another question. Once the product has completed, there is no corresponding natural decision-revision flow. This matters for the original aspiration: people who do not know what they need will often need examples and explanations before choosing.

## Latency diagnosis

| Possible cause | Current evidence | Judgment |
|---|---|---|
| Model/provider behavior | Fast connection probe; raw control faster; heavy operations slow and some requests reach timeout | Material but not fully isolated; do not label every long wait “reasoning” |
| Unnecessary stages | Even a no-question case normally analyzes then compiles; each answered question adds generation and full update | Structural latency tax is proven |
| Prompt burden | Runtime strings: analysis 17,578 characters / 2,588 whitespace-delimited words; update 16,799 / 2,478; Ask Policy alone 11,751 / 1,757 | Repeated policy work is material; counts are not tokenizer measurements |
| Structured output | Required multi-object analysis and structured artifact; artifact strategy must contain 2–8 entries | Wrong minimum work for a tiny result |
| Repair/retry | Three structured attempts; separate bounded transport retry; 300s operation ceiling | Reasonable recovery can multiply work; actual retry contribution was not traced for the trivial run |
| Streaming | The `anthropic` and `openai` paths use nonstreaming `generateObject` behind an SSE endpoint; only `openai-compatible` takes the real streaming ladder | The observed Anthropic-compatible run provides no intermediate reasoning deltas, regardless of endpoint name |
| Search | No search in the trivial live run; an independent unchanged search-layer probe succeeded in 1.803s | Search did not cause that observed slow result |
| Frontend/build | Development build and first-route compilation add overhead | Cannot account for repeated roughly 100s model stages in the observed sample |

Sources: [operations](../../src/lib/llm/operations.ts), [recovery](../../src/lib/llm/recovery.ts), [streaming](../../src/lib/llm/streaming.ts), [prompt-size probe](evidence/pass3-deterministic-probes.json), [search transport probe](evidence/pass3-search-transport.json).

The server allows 300 seconds per operation, not per user task. The client allows 360 seconds. A connected provider and passing schema do not establish an acceptable user experience. A timeout increase would treat the symptom while retaining the inappropriate work.

The search probe used a public research query through the actual search layer in Node, with one query and the current provider selection. It returned six snippets, including multiple URLs for the same paper and material from different application areas. This establishes transport success only; it neither tests browser CORS nor establishes evidence adequacy for the arcade problem. Search results require relevance and methodological assessment.

## What proportional interaction requires

A simple task needs a cheap answer or a direct transfer to the capable system. A task with one important unknown needs one useful interaction. A task requiring investigation needs the relevant data and a bounded evidence plan. A high-consequence, evolving project can justify a maintained decision record.

Therefore an **explicit outcome boundary is justified**, but a large router platform is not. Initially distinguish only: produce a useful direct result; obtain essential context/judgment; prepare a bounded agent handoff. Retain deeper compilation only when it improves the handoff. Research should be a capability available when evidence is needed, not an obligatory named product stage. Do not ask users to choose among abstract “shallow/deep/research/compiler” modes.

The specific latency budgets and model choices should be set after measuring representative paired tasks. A single observed slow provider window does not justify hard-coding a model family. The fast path must be evaluated for correctness and easy correction as well as speed.

## Domain generality verdict

`IntentState` is broadly capable of representing goals, context, constraints and acceptance criteria as text. `UnderstandingState` can describe a provisional theory in any domain. Those are useful reusable primitives. There is no need to replace them with dozens of domain templates.

But a generic string schema is not a generic capability:

- Input supports images/URLs, not general documents, invoice sets, repositories or audio. A GitHub repository URL is mainly reduced to a README, not inspected as a codebase.
- `environment` is text, and a workspace anchor does not give the understanding model file access.
- Research occurs only near the initial analysis. New questions and answers cannot start another evidence cycle.
- Fetched web evidence informs the second analysis, but `researchEvidence` is not directly passed to compilation. User-supplied source notes are. Research provenance can therefore be compressed into working-theory prose before the final handoff.
- The artifact is one instruction-document schema, and Desktop dispatch is specifically to coding harnesses.
- There is no outcome assessment or return channel from actual use.

The limiting layers are **context access, interaction semantics, evidence continuity, outcome model and evaluation**. Model capability also matters, but this pass does not contain a stronger-model comparison. More capable models could improve the current prose; they cannot make an absent input or execution-feedback channel appear.

## Provisional product-intelligence verdict

Prompter does some genuine interpretation; it is not merely a formatter. Its product contract nevertheless rewards getting uncertainty into an ask/compile-compatible shape more consistently than it rewards selecting the right next useful outcome. The current system is substantially better at **managing an instruction-preparation process** than at **learning what the person needs through doing useful work**.

Whether an extra product layer is worthwhile remains an empirical question. The observed trivial case is a negative example, and the authority probes establish limits in current guarantees. Broader claims of advantage require actual downstream results and real users, not this reviewer's confidence in a plausible artifact.

## Empirical coverage and pass closure

Six additional first-turn probes used the seven-class inputs above (the trivial class was already tested separately), unchanged v0.17.0, the existing configured GLM-5.3-Flash model through its Anthropic-compatible endpoint, search disabled, fresh isolated browser sessions, and at most two concurrent requests. No automatic answers or retries were supplied. Timing ended when the first question, artifact or error became visible, not when this review later resumed after an account usage-limit interruption.

| Probe | First visible result | Time | Saved evidence |
|---|---|---:|---|
| Photo renaming | Analysis timeout | 300.101s | [P01](evidence/pass3-P01-photo-initial.json) |
| School booking | Analysis timeout | 300.173s | [P02](evidence/pass3-P02-school-initial.json) |
| Next.js debugging | First clarification | 223.222s | [P03](evidence/pass3-P03-debug-initial.json) |
| Scientific research | Analysis timeout | 300.105s | [P04](evidence/pass3-P04-research-initial.json) |
| Academic writing | Analysis timeout | 300.112s | [P05](evidence/pass3-P05-writing-initial.json) |
| Invoice workflow | Analysis timeout | 300.083s | [P06](evidence/pass3-P06-invoice-initial.json) |

The debugging response usefully distinguishes failure on login, after inactivity, and in particular environments. It offers “pattern not yet understood” instead of forcing a diagnosis. Its provisional theory recognizes that code and observation are needed. The question nevertheless overstates that only the user can supply the symptom evidence; logs and instrumentation may supply it. No repository was attached or inspected by Prompter, and this probe did not continue to a final artifact or a verified fix.

The other five probes establish an availability/latency failure in this provider window, **not five semantic-intelligence failures**. They leave final-artifact quality for those classes unmeasured in this pass. Two-request concurrency, protocol choice, provider load, retries and structured decoding were not independently controlled. The runs do not estimate population failure rates or prove that another provider would behave similarly. [Actual timeout UI](evidence/pass3-live-timeout.png) preserves the session and offers Retry/Start over, but supplies no useful task result after five minutes.

The seven required classes have therefore been examined through explicit route/value analysis, with native first-turn probes in all seven and one completed live artifact. Two added classes are source-based diagnostic scenarios, not additional live trials. Mock walkthroughs establish UI behavior only. This distinction prevents a broad task table from masquerading as a broad completed-outcome benchmark.

**PASS 3 saved and closed at 2026-09-12 10:19 Asia/Shanghai. Historical AUQ/UX reports have still not been opened.** PASS 1 remains byte-for-byte unchanged; its limited-blindness disclosure applies throughout. The first three passes will remain unchanged after the historical evidence is read.
