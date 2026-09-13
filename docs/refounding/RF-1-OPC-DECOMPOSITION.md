# RF-1 OPC Decomposition

Prompter Re-Founding · Research round RF-1 · 2026-09-14
Source: read-only inspection of 11 local repositories (manifest §G): Prompter, RhythmAlign, RhythmAlign-Research, SkyScript, AccoTact, FluentMai, FactoryEnhancePlan, KeanSeatsCatcher, DSColorSteel.com, maimaidx-prober, LimitPractice. ~58 documented episodes across the three sweeps.
The loop: **Owner → ChatGPT as "CTO" → Coding Agent → result → Owner reaction → CTO reframing → next Agent task.**
Question: *what part of OPC is potentially productizable for ordinary users?* — not "how do we clone ChatGPT as CTO?"

Caveat that shapes everything below: this is one founder's history — unusually reflective, unusually intolerant of self-deception. Generalizing from it is a hypothesis. The reason to take it seriously anyway is in §6: the functions found here independently re-appear in the outside-world evidence (`RF-1-SCENARIO-DISCOVERY.md`).

---

## 1. What the Owner does

What cannot, and should not, be delegated:

- **Supplying goals from private life.** The factory-pricing want, the thesis-recheck memo, the practice-method goals — the corpus of "what matters" lives only in the owner (`L-01` docs/pv0: founders refused to nominate synthetic candidates — `INSUFFICIENT_REAL_CONTEXT_FOR_PV0A`).
- **Ground truth from the real world.** Real ledgers, real recordings, real Minecraft hands-on testing, real listening ("你负责修改→编译→部署，我负责进入Minecraft实际测试。不要声称完成了实机测试" — L-04; `OWNER_RC_PASS` release gates — L-02). Sealed-key listening attestations make the owner the measuring instrument of record (L-03, S1W).
- **Rules with edges.** The 2026-08-25 SkyScript re-typed spec (4,684 chars) carried six edge rules a distilled kernel could not infer — and, when replaced by a compact summary, an agent *invented* a ±1.0-block tolerance that Rule 4 explicitly forbids (「不要把"接近"当成"完成"」) (`L-01` docs/pv1 Case S). The edges of a person's rules are the load-bearing, un-inferable part.
- **Taste and identity.** "The user wants to see a product, not another narrow vertical tool"; "That is not acceptable" (UI redesign — L-05); Chinese in-game UI "intentionally kept... as a product feature" (L-04); license-escalation chain MIT→CC BY-NC→PolyForm in one day (L-02).
- **Risk acceptance and final acceptance.** Blind review packs where only the owner answers "哪个方案你更愿意继续接手？有没有哪个方案又犯了你以前已经纠正过的问题？" (`L-01` docs/pv0, docs/pv1); product naming, public release, privacy posture (BYOK local-only).
- **Continuing or stopping.** Every freeze, pivot, and verdict-C in the corpus was owner-ratified. The CTO may recommend; only the owner closes.

## 2. What the CTO does

Recurring cognitive labor, ranked by observed frequency across the three repo sweeps (counts = documented instances, not vibes):

1. **Converting a reaction or report into a bounded, testable next task — with constraints, reuse rules, non-goals, and an honest outcome space.** ~50 instances; the most frequent act in every sweep. Specimens: the AccoTact `Prompt\` folder (15+ owner/CTO-authored briefs, each fencing the task: "本任务禁止推导金额，禁止修改 matcher"); AUQ-0's typed audit converting "is our core real?" into a classification plus a single-lever answer (`L-01`); "先不要急着大规模修改代码。请先告诉我：1…5" (L-04, the analysis-first instruction); "We are not trying to make the current layout prettier. We are replacing the information architecture" (L-05).
2. **Negative scope — deciding not to build (yet), freezing, deferring.** 28+ instances; the highest-leverage move. "当前阶段禁止直接开发 Agent、聊天机器人或自动报价产品" (L-05); ADR-004 "Do not calculate profit yet"; iOS frozen twice (L-06); "Design only" phases; AUQ-3.3's explicit rejection of the two obvious fixes; Astra's nine-item stop list (`L-01` docs/reviews). Most of the CTO's observed value was *refusing to let a defect list become a roadmap*.
3. **Evidence discipline — defining sufficiency in advance, preregistering, keeping frozen baselines as invariants.** 26+ instances. Preregistered decision rules and SHA-256 manifests (PV-0A/PV-1); "Sales: 2511 = 64 + 1822 + 625" as a regression invariant (L-05); "不得仅依赖调查报告结论" — re-verify the prior agent's facts before fixing (L-05); frozen scoring contracts before data exists (L-02/L-03); "A failed S1a that prevents an invalid S1b is a success of this stage" (L-03).
4. **Recognizing false success.** 18+ instances; the signature repeated act. Lexical guard passing a direct contradiction (`L-01` AUQ-0 P4); high artifact scores masking authority leakage (UX-1); "26 correct accepts, zero wrong accepts" hiding 22 wrong-song accepts once the grid was exhaustive (L-02, `RELEASE_BLOCKER_FOUND`); "B* success does not erase B0 failure" (`L-01` PV-0A.1); reversed attack/release ramps found by independent review (L-03).
5. **Protecting human authority and assets.** 20+ instances. "Nobody but the user can say 'user-required'" (UX-2); field-level HITL confirm (L-05); "不卸载设备上的 FluentMai。不清除应用数据、数据库、登录状态或成绩" (L-06); hashed read-only copies of irreplaceable data (L-06); "严禁修改 core_api.py 现有发包逻辑" (L-08).
6. **Stopping bad directions.** 16 instances. UI architecture declared failed twice then replaced (L-05); VPN-hook capture abandoned for cookie fallback within a day (L-06); "Do not clear the current default engine for release unchanged" (L-02); `dc626ef` revert (L-08); the Astra reframing itself — "did we lose the plot? Yes."
7. **Research-vs-implement decisions and tool selection/arbitration.** 15 instances. Two-day OAuth/WAF approach bake-off (L-06); MCI-0 research gate returning GO_WITH_CHANGES with "no LLM benchmark has been run" stated honestly (L-06); Panako pinned and contract-frozen before pilot data (L-02); arbitrating two disagreeing AI investigations before permitting a fix (L-05).
8. **Domain-stakes claim hygiene.** 8 instances, all where real money/correctness lives: no fabricated steel prices, no calling unmatched records "debts," no profit without calibrated costs, "must NOT claim: fully automated accounting, tax filing, or accountant replacement" (L-05); public-release disclaimers (L-08).
9. **Decomposition into gated stages.** 10 instances: M0–M5 milestones (L-04); S0–S6 research program with per-stage decision gates (L-03); RA-1.2A→E lettered chain with per-stage verdicts (L-02); AccoTact Phase 0.5→0.9 (L-05).

**Cross-cutting finding — the CTO layer is the site of memory.** Lessons re-instantiate as constraints in the next brief: the carried-forward-row problem solved ad hoc in `factory_v21` reappears formalized (`date_carried_forward_from_row`, L-05); the dccd699 live-device misdiagnosis reappears as FluentMai's fixture-first Phase 0 acceptance (L-06); the upstream prober is deliberately kept as a read-only reference (L-06, L-10). Notably, PV-1 *measured* this: what carried value across sessions was never a distilled kernel — it was the repo plus the owner's verbatim rules-with-edges (`L-01` docs/pv1).

## 3. What the Agent does

Execution labor, visibly commoditizing:

- Implementation with tests, regression discipline, and scope guards (every feat commit lists untouched subsystems).
- Investigation and benchmarking (60-call harnesses, 380-pair grids, 6-method alignment bake-offs) — the agent now produces the *evidence* the CTO rules on.
- Report generation so thorough that the CTO's role compresses to reading the brief and deciding.
- Even routine repair (transport, timeouts, packaging) — competent, unsupervised, correctly attributed to config when applicable (GLM-1113: "config layer, no production code change").
- The counter-pattern matters: one-line fix commits with no gates or docs (`bc5991d`, `00562f6`, `c5ab31c`…), and a standing authorization in the research repo — "Future agents are authorized to commit and push completed stages after validation, unless a task explicitly says otherwise" (L-03). The executive layer is for **forks, verdicts, and gates — not for flow.**

## 4. What the Product could potentially absorb

Filtered to functions that (i) repeatedly created value here, (ii) need no software context, and (iii) correspond to a demonstrated outside-world deficit (`RF-1-SCENARIO-DISCOVERY.md` §4, §7):

1. **Reaction → bounded problem.** Take a user's vague dissatisfaction ("this draft is wrong", "it broke", "they denied my claim") and return a bounded, testable formulation: what exactly is unsatisfactory, what would count as resolved, what will *not* be touched. Outside-world mirror: "total planning paralysis" and "lost on my next step" are unconverted reactions (EDU-11, OFF-13).
2. **Evidence honesty.** Define what counts as done *before* doing; catch false success ("it says fixed" — BUILD-14); keep failures as first-class records; require verification of prior claims (BUILD-01's missing ritual). Outside-world mirror: the entire Stuck-After-First-Result cluster.
3. **Human-gate routing.** Name the steps where this specific user is the only valid instrument — their money, their memories, their signature, their ears — and turn them into explicit gates rather than silent defaults. Outside-world mirror: the pay-vs-dispute fork, keep-which-memories, "don't allow any AI access to your shit."
4. **Negative scope as a user-facing behavior.** Tell the user what *not* to do yet: don't file the amended return before answering the notice's question; don't compute margin before costs are calibrated; don't start the fix before the damage is sized. This is the corpus's highest-leverage function and is nearly absent from consumer AI today, which is biased toward producing *something*.
5. **Verbatim-rule preservation.** Capture the user's own restatements as load-bearing artifacts (rules-with-edges), not paraphrases. PV-1 is the controlled experiment proving the paraphrase loses exactly the edges that matter (`L-01` docs/pv1).

What does **not** absorb: planning sophistication, orchestration breadth, memory-abstraction, tool/harness routing, case banks, token budgets — the parts of the old Prompter that Astra and PV-0/1 already cut. The corpus's CTO won with briefs a page long and refusals a line long.

## 5. What probably requires genuine human expertise

- **Domain correctness itself:** accounting truth (ADR-002/003/004 exist precisely because the machine must not guess steel prices or call records debts), legal positioning (the GB816 compliance research that *redirected the product* — L-05), medical specifics. The product prepares packages; licensed humans close.
- **Real-world verification:** listening tests, hands-on game testing, RC passes — irreducible because the world, not a model, is the oracle.
- **Goal supply and taste:** permanently.
- **Risk acceptance under uncertainty:** the arbitration opt-out, the license escalation, the "publish now with disclaimer" call.

The honest boundary: most CTO functions here sat *adjacent* to deep domain judgment — they decided how to get evidence for judgments only the owner (or a professional) could make. A product for ordinary users must do the same adjacent job and say so out loud.

## 6. The smallest useful subset of "CTO-ness"

All three repo sweeps converged, independently, on the same triad (plus one mechanism):

1. **Convert reactions into bounded, testable problems** — including the license to conclude "not yet possible."
2. **Keep evidence claims honest** — define done in advance, audit claimed success, preserve failures, verify before building on claims.
3. **Route human-only judgments to explicit, unfakeable gates.**
4. **(Mechanism) Preserve the user's verbatim rules with their edges** — the medium in which 1–3 stay personal.

Not the triad's job: planning, orchestrating, remembering, or tool-picking.

**Cross-validation (the reason to believe this generalizes):** each triad member corresponds to an outside-world hole the public evidence documents —
- (1) ← "I don't know where to begin / what should I do next" threads across all six domains;
- (2) ← "it kept saying were fixed", "r/Excel does not fix ChatGPT solutions", "no guarantee its right";
- (3) ← "Don't allow any AI access to your shit", the pay-vs-dispute fork, keep-which-memories;
- (4) ← the load-bearing owner re-typed spec that a distilled kernel violated.

**One-line answer to §18's most important question:** the smallest useful "CTO-ness" is not a strategist — it is a **fair witness with hands**: it looks at your material, tells you what is actually there and what just happened, does the safe parts, refuses the unsafe ones until you decide, and never claims more than it verified. The corpus suggests that is both the whole product and the whole that survived contact with its own harshest evaluator — the owner.

---

*No architecture is proposed (RF-1 §19). This decomposition informs scenario selection only.*
