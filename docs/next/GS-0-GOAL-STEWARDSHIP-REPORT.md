# GS-0 — GOAL STEWARDSHIP KERNEL — REPORT

Phase: GS-0 (Prompter Next, after ED-1)
Baseline SHA: `bb4c995229fca0844cb907ee6cf762d9d29d4ebe` (post-ED-1)
Implementation SHA: recorded as implementation commit: `bda71ed66e7257cb763eb6d0665858ec073ad444`.
Verdict: **engineering evidence complete; §28 A/B/C/D verdict NOT CLAIMED — it is defined over real Owner tests (§27), which only the Owner can perform.** No counter-evidence against GS-0-A was found at any level available to this implementation; known judgment weaknesses are recorded below.

No API keys are contained in this report.

---

## 1. What GS-0 changes, in one sentence

Prompter no longer ends when a move ends: every move outcome (material inspection, machine probe, worker completion, human answer, direct analysis) now returns to a persistent **Goal Stewardship** layer that re-reads the ORIGINAL goal, updates its working understanding, tracks who owns each unresolved unknown, and decides — and visibly announces — the next single move, until the owner's goal (not the task) reaches a justified endpoint.

## 2. Exact architecture change

New module `src/next/steward/` (main process):

- `types.ts` — `GoalState`, `GoalUnknown`, `StewardMoveKind`, `GoalMoveOutcome`, `StewardDecision`, `GoalPublicState`, `MAX_EPISODE_MOVES = 3`.
- `store.ts` — `GoalStore`: the persistent goal record at `userData/goal/state.json`. This file is also the goal provenance record (verbatim owner wording, every decision incl. guard rewrites, every outcome summary, timestamps). `originalGoal` is written exactly once by `goalBegin` (§22). All status transitions, budget accounting and parked computation are mechanical, here — not in the renderer, not in the model.
- `steward.ts` — the steward brain: zod-validated output schema, `STEWARD_SYSTEM` prompt, bounded payload builder (never paths, never raw excerpts, never raw worker output), `sanitizeOutcome` IPC-boundary sanitizer, mechanical decision guards, `mockStewardDecision` (deterministic, labeled 开发演示， zero network).

Model calls reuse `executiveCall` (same authority as the ED-1 executive layer: explicit in-app connection only, thinking off, one format-repair retry, honest failure).

Main process (`electron/next-main.ts`): one `GoalStore` per app, restored at boot; four new IPC channels (`next:goal-state`, `next:goal-begin`, `next:goal-clear`, `next:steward-outcome`); the outcome sanitizer runs at the boundary.

Renderer (`src/next/NextApp.tsx`): the loop driver. `submitText` routes by goal state: active goal → everything the Owner says is steering and goes to the steward as `human_reply` (§23); no active goal → the existing first-move brain starts the episode. After any move outcome, `stewardChain` runs steward rounds; `executeStewardDecision` executes the chosen move with the existing product capabilities (inspection, probes, delegation, turns). A delegation watcher feeds a finished ED-1 executive loop back into stewardship exactly once (retrying on the next poll if the UI was busy — the trigger is never silently dropped). New `GoalPanel` renders the stewardship state.

First-move brain (`src/next/first-move.ts`): kept as the episode-entry decision. Three surgical prompt additions: greenfield recognition ("目标是要做出一个东西" + empty/no implementation → advance the goal, never hand back "目录是空的" as a conclusion), unknown-ownership discipline (never ask for discoverable world facts; defaultables are decided, not asked), and a new optional output field `settlesGoal` (does this answer settle the goal by itself?).

ED-1 delegation internals are untouched. The ED-1 loop remains subordinate: its executive review (worker task) is now followed by a steward goal review (original goal) — §16.

## 3. GoalState shape (final, smaller than the spec sketch)

```ts
GoalState = {
  schema: "prompter-next/goal-state@1",
  originalGoal: string;          // Owner's verbatim words; written once (§22)
  originalAt: string;
  workingUnderstanding: string;  // model-restated, evolves (§23)
  unresolved: GoalUnknown[];     // ≤ 5
  status: "understanding" | "progressing" | "needs_human" | "blocked" | "complete";
  currentMove: StewardMoveKind | null;
  nextStep: string | null;       // §19 continuation indicator content
  pendingQuestion: string | null;
  pendingMaterial: string | null;
  episodeMoves: number;          // autonomous steward transitions this episode
  lastDecisionMove: StewardMoveKind | null;
  lastOutcome: string | null;    // bounded one-line outcome summary
  moveLog: GoalMoveEntry[];      // ≤ 12, incl. via: first-move|steward|guard
  blockedReason / blockedKind: "capability"|"authority"|"evidence";
  completionNote: string | null; // §20 grounded endpoint evidence
  restarted: boolean;            // §19: shown, never resumed
  updatedAt: string;
}
GoalUnknown = { description, ownership: "human"|"world"|"defaultable", importance: "blocking"|"material"|"minor" }
```

No knowledge graph, no legacy AUQ machinery, no numeric completion percentage.

Move vocabulary: the steward decides over `{answer, ask_human, request_material, inspect_material, inspect_system, delegate_agent, complete, blocked}`. The spec's conceptual `verify` is deliberately not a model-chosen move: verification is enforced mechanically (delegation citation checks, deterministic probes/inspection) — there is nothing for the brain to decide there. The first-move vocabulary is unchanged (8 kinds); `prepare_handoff` folds into the goal record as `complete` (the handoff artifact is the justified endpoint for this product generation), `explain_boundary` as `blocked(capability)`.

## 4. Unknown ownership logic (§6/§7)

The steward must classify every material unknown (`human` / `world` / `defaultable` × `blocking` / `material` / `minor`) in every decision. Mechanical guards in `GoalStore.applyDecision`:

- `ask_human` whose target unknown is `minor` → rewritten to `answer` (a minor unknown never interrupts the Owner); recorded with `via: "guard"`.
- `ask_human` whose target unknown appears in the decision's own `unknowns` list as `world` or `defaultable` → rewritten to `answer`; recorded.
- `ask_human` without a question → rewritten to `answer`.
- `inspect_material` without material attached → rewritten to `request_material` (capability honesty; cannot pretend to look).
- `inspect_system` with no allowlisted tools → rewritten to `answer`.
- `complete` requires `completionNote`; `blocked` requires reason + kind (schema and store enforce; store fills a bounded fallback rather than failing the loop).

The renderer independently re-checks capability preconditions (repairMove for the first move; the main-process guards for the steward). The rule "never ask the human for a world fact the system can reasonably discover itself" is thus enforced at three levels: prompt, guard, and capability-boundary (there is no code path that could answer a world question by asking).

Nuance encoded in the prompt: when a fact lives only on a device Prompter has no eyes on (friend's MacBook), asking for the *smallest verifiable evidence* (screenshot, exact error text) is legitimate evidence-gathering — demanding the Owner *perform diagnostic operations* is not (§13).

## 5. Continuation logic (§3/§15/§19/§21)

- Every steward decision requires `nextStep` (schema-enforced) — no ambiguous silent ending.
- An episode = one Owner turn or one explicit 继续. Budget: at most **3** autonomous steward transitions (`MAX_EPISODE_MOVES`), enforced main-side.
- The auto-chain continues only through observation moves (`inspect_material`, `inspect_system`). `answer` hands the floor back (parked: status progressing, next step visible, 继续 available — "说完把发言权交回给用户"). `ask_human` / `request_material` wait for the Owner. `delegate_agent` hands to the ED-1 loop; its terminal stage returns to stewardship via the watcher. `blocked` / `complete` are terminal.
- A settled first-move `answer` (settlesGoal ≠ false) never creates a goal record at all — simple Q&A stays lightweight (§33), zero extra model calls, no bureaucracy.
- An unsettled answer (`settlesGoal === false`) keeps the goal open and hands to stewardship.
- 继续 button (parked goals) or the next Owner input resumes with a fresh budget. No background autonomy, no timers, nothing runs unattended.

The §19 indicator is always visible in the GoalPanel, derived mechanically: 我正在继续 / 我需要你决定这一件事 / 我被这个真实问题卡住了 / 这件事已经完成到说得通的终点 (+ the parked variant 这一轮我先到这里；事情还没结束，下一步是明确的).

## 6. Stop rule (§20)

`complete` requires a grounded qualitative `completionNote` — what was solved, what was consciously abandoned, why this is an endpoint for the OWNER GOAL, not merely the current move. No percentage. Worker completion is structurally incapable of producing `complete` by itself: the watcher routes a finished delegation to the steward, and the steward's `complete` is a separate judged decision (a finished read-only audit leaves the goal progressing in all tests, real model included).

## 7. Capability inventory (§13)

`CAPABILITY_INVENTORY` (exported, sent in every steward payload, and mirrored by the prompt's closing rules): direct language answers; read-only inspection of user-selected local materials; read-only probing of the closed tool allowlist (ffmpeg, ffprobe, git, node, npm, python, python3, java, javac); read-only delegation to an Owner-authorized folder with executive review; one genuine human question when only the Owner can decide; and an explicit 没有-list: web research, write/move/delete, running projects/tests, OCR, image/audio understanding, operating other devices. Missing capability → `blocked(capability)` with honest copy — never "run this command and paste the output".

## 8. Three benchmark outcomes

Automated behavior first (offline, deterministic): `tests/next/steward.test.ts` (14 tests) + `tests/next/desktop-smoke.mjs` (real Electron, mock brain, 4 new scenario groups). Then single-round judgment probes against the real configured model (gated `tests/next/gs0-real-steward.test.ts`, `PROMPTER_GS0_REAL=1`, eval config glm-5.3 on the Coding-Plan endpoint, 3 calls, key never printed):

- **Case A — 舞萌谱面播放器 (greenfield, empty workspace fed as an outcome):** real steward: `ask_human`, opening 「现在还是一张白纸，先定一个方向」, two well-formed human-owned unknowns (谱面来源 blocking；网页还是桌面 material), next step = build direction per the choice. Greenfield recognized; empty workspace explicitly treated as "white paper", not a conclusion. Kernel invariant enforced by test: NOT `complete`. *Recorded weakness:* the single ask bundles two sub-questions; §10's example shape was one A/B/C question. Owner test will judge whether this is friction.
- **Case B — 更新 DeepSeek Harness (world-owned install location):** real steward: classified the location unknown as `world`/`blocking` and did NOT use `ask_human` — the kernel invariant (never ask the human a world question) held. It chose `request_material` (project folder) framed as "先看到这个项目本身…先做一次只读检查". This routes the Owner through the folder-authorization boundary — the same boundary ED-1 uses for every delegation — rather than an explicit capability-block. The §27 Owner test's fail condition is "immediately ask for the installation folder" as a *knowledge* question; the product instead asks for *authorization* to inspect. Whether this distinction satisfies the Owner is exactly what §27 will decide; recorded here without embellishment.
- **Case C — friend's MacBook Office activation:** covered by prompt rules (smallest verifiable remote evidence; no consequential cleanup on guesswork; no pretending to see the remote device). No automated probe was written for C — the phase did not add any remote-evidence capability, and the honest path is `blocked(evidence)`/evidence request. Owner test material.
- **§2/§16 worker-done ≠ goal-done (real model):** fed a realistic FluentMai audit outcome for 「我想把 FluentMai 做得更好。」: real steward: `ask_human` on a genuine Owner-level licensing decision (LICENSE choice, blocking) — matching the gate ED-1's real run 2 surfaced — with a clear next step. Kernel invariant: NOT `complete`.

## 9. Ask / don't-ask ledger (from tests + real probes)

Chose NOT to ask:
- World-owned install location (Case B probe): ownership=world, no `ask_human`.
- Defaultable/minor unknown (archive folder naming): guard rewrote the ask to `answer` (offline test).
- A world-owned unknown targeted by a violating ask: guard refused, note recorded in the move log (offline test).
- Material already attached: first-move brain may not re-request (existing repair, unchanged).
- Simple Q&A (settled answers): no goal shell, no stewardship call at all.

Chose (or allowed) to ask:
- Greenfield product intent (Case A probe): human/blocking — legitimate.
- Post-audit product priority (licensing): human/blocking — legitimate, and the only gate surfaced.
- Quiz priority trade-off (offline test fixture): human/material.
- Delegation owner gates (ED-1) remain the only in-loop gates; execution-level choices never reach the Owner.

Move completed but goal continued:
- Probe found/not-found → steward compresses and completes only when the goal was the question itself; a quiz goal fed `inspect_material` continues to a priority decision (offline test).
- Mock + real delegation → done → goal review → progressing/parked with an explicit next step, never auto-complete (offline + smoke + real probe).
- Gate answer recorded → stewardship continues the goal (smoke; the goal does not die at the gate).

## 10. UI compression behavior (§17/§18)

The GoalPanel shows, in order: what is being worked on (working understanding as the heading; the Owner's original words preserved on their own line), one status chip + one §19 indicator, the next step, and — only when they exist — the one pending question, the honest block (kind + reason), or the completion note; 继续 when parked. Everything else (move log with per-move via/guard notes, unknowns with ownership tags) is collapsed under 进展记录. Raw worker reports were already confined to the executive summary in ED-1 and now additionally never cross into stewardship: the outcome sanitizer bounds every field (reviewSummary ≤ 1200 chars; findings ≤ 12×200; unknown kinds rejected) and the payload builder transmits summaries, never excerpts. The delegation card, probe cards, and inspection views are unchanged — evidence stays accessible where it already lived.

## 11. Restart behavior (§19/§22)

`userData/goal/state.json` restores at boot. A mid-flight goal (progressing/understanding) comes back parked with `restarted: true`, a visible note (应用重启过：目标和已确认的进展都还在，执行不会自动恢复；要继续就说一声或点「继续」.), and a spent budget — nothing resumes. A pending human question survives restart intact and stays answerable. The verbatim original goal survives worker calls, corrections, and restarts (tested through the full loop). The ED-1 delegation card restore is unchanged; `ed1-restart-check.mjs` re-run against the GS-0 smoke's data dir passes (stage done, review present, worker not running, goal shown).

## 12. Failures found and fixed during GS-0 (all recorded, none silent)

1. **Episode budget was never actually wired** — the `newEpisode` flag existed in the IPC surface but nothing reset the counter; a `continuation` outcome reset it in the wrong place. Found by the §21 budget test; fixed with `GoalStore.resetEpisode()` called by the decide path.
2. **Guard rewrites were invisible** — a mechanically degraded ask was logged as a steward decision. Found by the §6 guard test; fixed (`via: "guard"` + explicit guardNote in the move log).
3. **Delegation feedback could be silently dropped** — the completion watcher consumed its one-shot trigger even when the UI was busy, permanently losing the goal feedback (observed once in the smoke: the goal record froze at episode start). Fixed: the trigger is only consumed when the continuation actually starts; a busy poll retries on the next tick (verified across two full smoke runs).
4. `GoalStore.state()` method collided with the private `state` field (TS) — renamed to `current()`.
5. Smoke strict-mode collisions between steward answers and the collapsed move log (same text in two places) — assertions scoped to the transcript; the duplication itself is intended (evidence trail).
6. Mock steward wording initially duplicated the delegation card's count line — reworded.
7. Composer label assumption in the restart scenario (active-goal phrasing) — test fixed.

Known limitations, recorded honestly:
- One goal at a time: input during an active goal always reaches the steward; a genuinely unrelated new task is handled as steering of the record, not a parallel goal. If the Owner tests expose mis-handling, that is GS-0-B territory by design.
- `settlesGoal` relies on the first-move brain's honesty; an omitted flag defaults to "settled" (lightweight), which can under-continue an open-ended goal.
- The steward receives bounded outcome summaries only; if a future outcome type needs richer evidence, the sanitizer must be extended deliberately.
- The real-model probes are single-round judgment probes (3 calls), not an eval bank; §26 forbids optimizing to synthetic numbers, and §27's Owner experience is the final judge.
- Case C (remote Mac) has no automated probe: the phase added no remote capability by design (§29 non-goals).

## 13. Verification record

- Offline: **799 pass / 13 skip / 0 fail** (784 before GS-0; +14 steward kernel tests; 3 live-only skips are the gated real-model probes). Typecheck clean. Next build clean. Electron build clean.
- Desktop smoke (real Electron + preload + filesystem, mock brain through the product's own connection channel): 19 scenario groups, **zero renderer errors**, including the new GS-0 groups: worker-done parks with next step + original wording + honest read-only boundary; explicit 继续 resumes; Owner steering inside a goal routes to the steward (world fact probed, never asked); grounded completion; restart restores the parked goal honestly and 继续 works after restart.
- ED-1 regression: delegation offline suite (21 tests) green; `ed1-restart-check.mjs` green.
- Real-model steward probes (gated): 4/4 pass, judgments quoted in §8.
- New screenshots: `21-goal-complete.png`, `22-goal-parked.png`, `23-goal-restart.png` (+ existing shots regenerated).

## 14. Verdict

Per §28 the verdict is defined across real Owner tests, which have not been performed. This phase therefore claims no letter.

Engineering position, stated with the evidence: the kernel's mechanical invariants — original wording immutable; world facts never asked; minor unknowns never asked; worker-done ≠ goal-done; no dead end (nextStep always present); budget-bounded autonomy; honest restart; raw evidence never dumped — all held offline and under the real model. The three real single-round judgments were directionally correct with two recorded weaknesses (bundled sub-questions in Case A's ask; folder-authorization-as-material routing in Case B). If the Owner's three-case test (§27) preserves these behaviors in natural conversation, the honest verdict is GS-0-A; the failure modes that would downgrade to B (ownership judgment wrong in practice) or C (loop bureaucracy) are exactly the ones to watch.

Non-goals honored: no Pi integration (note-only: `docs/next/PI-WORKER-RUNTIME-CANDIDATE.md`), no browser automation, no web research, no OCR, no unrestricted shell, no computer use, no multi-agent orchestration, no long-term memory architecture, no planning DAG, no background autonomy, no workspace-write expansion, no public release. GS-1 not started.
