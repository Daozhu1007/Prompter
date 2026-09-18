# AR-0 — FIRST VERIFIED REALITY — REPORT

Phase: AR-0 (Prompter Next, after GS-0; executor: Prompter-Forge session 1)
Baseline SHA: `aad4367` (post-GS-0 bookkeeping commit)
Verdict: **engineering evidence complete; the arrow moved.** For the first time the product can take an owner goal that wants a THING and produce a tangible, mechanically verified, one-click revertible artifact — offline (deterministic mock, real file reality) and end to end on the real model (gated run, worker session verifiable in the host OpenCode DB). The §28-style owner-experience verdict is NOT CLAIMED: only the Owner can judge whether this feels like 「这件事有人替我管了」.

No API keys are contained in this report.

---

## 1. What AR-0 changes, in one sentence

The delegation loop gains a second authority level — `workspace-write` — in which the executor may create/modify files inside the ONE owner-authorized folder on a recorded reversible baseline, the product (not the model, not the worker's report) answers 「它真的能跑吗」 with a fixed mechanical probe ladder, a failed probe feeds the one allowed redelegation or lands the run in an honest `unverified` state, the goal steward treats the result as evidence (worker-done ≠ goal-done, unchanged), and the owner gets a 「恢复到开始前的状态」 button that restores the folder to the recorded baseline.

## 2. Vision §26 drift check (recorded before implementation)

1. Advances §2/§25 (Want → Accepted Reality becomes deliverable for build goals), §9 (cheap reality beats more conversation), §14 (does the software actually run?), §22 example 1/4.
2. Why now: GS-0/ED-1 closed the stewardship + read-only execution loops; the recorded structural ceiling was that a read-only audit is incapable of completing 「我想把 FluentMai 做得更好」 or delivering the maimai player. Read-only was the next bottleneck, on record.
3. Human problem: 「我有个想法，不知道怎么落地」 — needs something real to react to, not better prose.
4. Yes: Prompter can now deliver 「verified + revertible」 reality.
5. Risk of becoming "a weaker Codex with extra steps" is countered by where the differentiation lives: authority boundary (owner's own folder dialog), reversibility (recorded baseline), mechanical reality probes (product constants), and the stewardship layer around execution — none of which a bare worker has.

## 3. Exact shape

**Authority.** `ExecutionContract.authority: "read-only" | "workspace-write"`, set by the product only (never generation). The native folder dialog remains the single permission boundary; the write level changes its copy, not the mechanism. First-move brain and steward both declare *intent* (`delegateAuthority: "build"`); the product decides what that actually is.

**Reversibility precondition (mechanical, main-side).** `prepareWriteWorkspace`: an empty folder is `git init`-ed by the product (recorded `initializedRepo: true`); a clean repo records HEAD; a dirty repo or a non-repo non-empty folder is refused with owner-facing copy — no pretending revert would be safe. Scoped repo detection (`rev-parse --show-toplevel` must equal the workspace) because `git rev-parse` walks up the tree and would otherwise adopt an ancestor repo's dirty state (defect found by the first test run).

**Worker containment.** Per-run scoped OpenCode config: `permission.edit` allowed only in write mode; `webfetch` denied; bash stays on the closed read-only allowlist (no network, no installs, no state-changing git, no writes via shell) in both modes. Write-mode worker rules (product text, appended, never model-relaxable): touch only the authorized folder, no git-state changes, no network, no running builds (probes are the product's job), report in a fixed Chinese structure (做了什么/产出的东西/改动清单/不确定与未完成). Fixed write constraints + verification are appended to every contract mechanically.

**Reality probes (§14).** `reality.ts`: fixed product-owned ladder, never model-chosen commands — package.json → `npm install` (only if deps and no node_modules) → `npm run build` → `npm test`; else root `*.py` → `python -m py_compile`; else `index.html` → product-side structure check; nothing applicable → the run is recorded `unverified`, never silently accepted. Probes run after each pass; failure composes the redelegation brief (one redelegation max, §13 discipline unchanged); still failing after pass 2 → outcome `unverified` with honest owner copy (「按照我的原则，这件事不会被记成『完成』」). Captured changes (`status --porcelain` + `diff --stat`) are recorded to provenance and shown bounded.

**Stewardship wiring (kernel invariants preserved).** The delegation outcome crossing into stewardship now carries `authority`, bounded probe results, and a changed-file count; sanitizer bounds all three. `summarizeOutcome` includes them. The steward prompt teaches the build delegation (direction decided → delegate build, don't stop at 「可以开始做了」; 核验没过就如实说) and the capability inventory now honestly lists the build capability and removes 写入/运行测试 from the 没有-list (keeping: 联网检索、授权文件夹之外、OCR、其他设备). Mock steward: verified build + accepted → `complete` with a grounded probe-citing note (a judged decision — the read-only case still parks, so worker-done ≠ goal-done stays structurally intact); unverified → honest answer-park. The real-model steward decides by itself.

**Greenfield one-turn entry.** The first-move brain gained `delegateAuthority` (schema + prompt + output format): a make-something goal with a decided direction → `delegate_agent` + build (answer-first only when direction is genuinely undecided); investigation goals stay read-only. This pulls the planned AR-1 one-sentence greenfield path into AR-0 — without it the real brain could never enter write mode at all.

**UI.** Authority chip (执行中 · 写入（可恢复）/只读), workspace line per authority, probe lines with ✓/✗ + bounded failing output, change count + bounded list, `unverified` alert, 「恢复到开始前的状态」 button with a post-revert receipt line, authority-aware stop/done/gate copy. Persistence: authority/probes/changes/revert-baseline survive restarts; 恢复 keeps working after a relaunch (restore never resumes execution — §19 unchanged).

## 4. Verification record

- Offline: **826 pass / 13 skip / 0 fail** (799 before AR-0; +27: reality ladder/runner 11, write-mode workspace/revert/contract/config/full-mock-loop 9, steward AR-0 4, rest distributed). Typecheck clean; next build clean; electron build clean.
- Desktop smoke (real Electron, mock brain): **20 scenario groups, zero renderer errors**, including the new AR-0 group: one sentence → write delegation → artifact **really on disk (asserted by the harness, not the UI)** → probe ✓ → steward completes with grounded note → 恢复 → folder back to empty (harness-verified). Screenshots 24-ar0-built / 25-ar0-reverted.
- **Real gated run** (`PROMPTER_AR0_REAL=1 node tests/next/ar0-real-run.mjs`, eval-config key via the product's own connection channel, never printed; model pinned glm-5.3-flash on the Coding-Plan endpoint): **zero failures.** The real first-move brain chose `delegate_agent`+build in one turn (no direction question — the direction was stated in the goal); the real OpenCode 1.18.11 worker (session `ses_f4b977dbdffesqpPQ5oFXvPYWd`, host-DB checkable) ran `read:1 write:1` and produced a 3.5 KB playable snake `index.html` in the product-initialized workspace; identity propagation held (requested `bigmodel/glm-5.3-flash` == actual, `sessionVerification: verified`); the mechanical probe passed against the real file; the steward kept the goal **progressing** (parked with next step — worker-done ≠ goal-done under the real model); 恢复 restored the folder to empty, verified on disk. Provenance: `authority: workspace-write`, `initializedRepo: true`, verbatim owner wording, no key. Screenshots 26/27. An earlier real run the same day exercised the auto-redelegation path (2 worker runs, 2 reviews, no gate) and confirmed `bash` containment stayed closed in write mode.

## 5. Assumptions validated / still open

- **Validated (was F3):** OpenCode 1.18.11 honors `permission.edit: allow` as a narrow file-tool gate; bash allowlist stays closed in write mode; the worker obeyed no-commit rules in both real runs (HEAD moved in zero runs).
- **Validated (F6):** artifacts stay in the working tree; revert semantics held (`reset --hard <baseline>` + `clean -fd` never needed to guess).
- **Open:** npm/python probe ladders have not run against a real package project yet (only the fs ladder + offline fake-runner tests); `unverified` honesty path is offline-tested but not yet exercised by a real failing build; multi-file real builds untested.

## 6. Known limitations (recorded, none silent)

- Containment model is "edit tools under cwd + closed bash": a worker that wrote outside the folder via an absolute path in the edit tool would not be prevented, only observable — accepted for AR-0 because bash (the general escape hatch) is closed; recorded as the honest boundary.
- Probes run on the owner's machine with network reachable for `npm install`; this is the same trust level as CI on the owner's repo, but it is a real boundary and is named here.
- One goal at a time (unchanged); write runs inherit ED-1's single-delegation slot.
- The real-model steward has completed after a verified build in the deterministic mock; under the real model it parked with a next step in the observed run — both are legal; the Owner test will judge which feels right.
- GS-0's Owner test (§27) is still owed — only the Owner can perform it; AR-0 adds to that debt, does not pay it.

## 7. Non-goals honored

No Pi integration, no web research, no OCR/computer-use/browser automation, no multi-agent, no background autonomy, no workspace-write beyond the single authorized folder, no public release. Nothing in FluentMai or any other real project was touched (all real-run writes happened in a disposable temp workspace).
