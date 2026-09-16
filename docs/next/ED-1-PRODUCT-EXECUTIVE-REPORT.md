# ED-1 — PRODUCT EXECUTIVE REPORT

**ED-1: PRODUCTIZE THE EXECUTIVE LOOP.** Prompter owns the goal; harnesses own
execution. ED-0 proved a strong worker can operate underneath Prompter in a
test harness. ED-1 proves an ordinary user can receive that benefit through
Prompter itself: one broad sentence in the universal entry, one folder
authorization, and Prompter runs the whole read-only executive loop —
delegation decision, bounded task formation, worker execution, independent
model-identity proof, executive review, mechanical citation verification, at
most one automatic redelegation, and at most one genuine human question.

---

## 1. Verdict

## **ED-1-A — PRODUCT LOOP HOLDS.**

The behavior proven experimentally in ED-0 now exists in real Prompter
runtime, reproduced end to end through the real product UI: in 4 completed
real runs against the FluentMai repository, every loop invariant held —
delegation chosen automatically by the product brain, worker model equal to
the explicit in-app connection's model (independently verified, never
assumed), repo byte-for-byte untouched, worker output never dumped raw,
execution-level questions never reaching the Owner, and execution provenance
verifiable in the OpenCode backend's own database.

Caveats that keep this from being an unqualified A are recorded in §14
(known failures); none of them is a productization gap of the ED-0 kind.

Not A-forced honesty check against the alternatives:
- **B (harness wrapper)?** No — the Owner-visible surface is one Prompter
  telling a story ("我先把这个项目看清楚，不动代码" class copy, reviewed
  findings with strength tags, one question at most). Raw RPC/events/sessions
  appear only under collapsed Developer Details.
- **C (not reproducible)?** Every loop that entered execution completed
  (4/4). The single failed attempt failed *before* the loop, at a first-move
  transport timeout, with the product's own honest retry affordance (§14.2).
- **D (Owner prefers direct harness)?** Not measurable without the Owner's
  live preference; the §20 Owner Test remains for the Owner to perform
  personally. §15 gives the burden comparison the verdict rests on.

---

## 2. Exact local baseline

- Baseline audited before any work: local `main` at **`5ae0b9c`** ("next
  ED-0: REAL OWNER GOAL / FluentMai read-only test COMPLETE — verdict
  ED-0-B…"), exactly the stated ED-0 final state. No local successor existed.
- Working tree at baseline: clean except one pre-existing untracked path
  (`experiments/rf3_ugly_reality/__pycache__/`), which was left untouched.
- Remote GitHub was not consulted or trusted; all ED-0 evidence was read from
  the committed harness `tests/next/ed0-real-run.test.ts` and the ED-0 report.
- ED-0's §1 integrity correction was honored: nothing was inherited from the
  unverifiable "mechanical probe PASS"; the only integration path reused was
  the one proven by the real ED-0 run (spawn shape, scoped read-only
  OpenCode config, `{env:…}` key placeholder, Windows workarounds).

**Implementation SHA:** `d22fdb5`
(`next ED-1: PRODUCT EXECUTIVE LOOP — verdict ED-1-A (product loop holds)`;
bookkeeping convention of P0.5/P0.6/ED-0).

---

## 3. Architecture

New product module `src/next/delegation/` (main-process side; no renderer
authority):

| File | Role |
| --- | --- |
| `types.ts` | `ExecutionContract`, `WorkerRunRecord`, `ExecutiveReview`, `DelegationPublicState`, `PersistedTask` |
| `contract.ts` | Contract schema + generation prompt; **fixed read-only rules appended mechanically** (generation can never relax them); `hardenContract` sets `workspace` and `authority:"read-only"` product-side |
| `worker.ts` | `WorkerHarness` boundary + the only backend adapter, `OpenCodeWorker` (ED-1 backend = OpenCode 1.18.11; kept out of the reasoning layer) |
| `review.ts` | Executive review schema/prompt (ported from the proven ED-0 review layer) + mechanical citation verification with a workspace-containment guard |
| `workspace.ts` | Read-only git baseline/integrity capture (`git -C <workspace>` only) |
| `provenance.ts` | §17 provenance record (internal truth, §18) + §19 persistence/restore |
| `llm.ts` | Executive model calls — explicit in-app connection only, thinking off, one format-repair retry |
| `executive.ts` | `DelegationManager`: the §11 state machine |
| `mock.ts` | Deterministic mock loop (only when the resolved connection is explicitly the dev `mock` provider; zero network; labeled 开发演示) |

Product wiring:
- **Universal entry untouched.** No Coding-Agent button, no Delegate mode, no
  harness picker. The first-move brain gained an eighth move
  (`delegate_agent`, §5) in `src/next/first-move.ts`; the system prompt
  declares the real new capability (a read-only execution channel over the
  user-authorized folder) with its closed limits, and explicitly forbids
  execution-level questions masquerading as Owner decisions.
- **Permission boundary:** the only user action Prompter may require is the
  existing trusted native folder picker (`dialog.showOpenDialog`,
  `openDirectory`), opened by the main process. No ambient paths, no home
  dir, no D:\ traversal.
- **IPC:** five new channels (`next:delegate-start/state/stop/answer/
  dismiss`) behind the existing sender/frame/origin guard; the renderer
  polls `DelegationPublicState` and never sees internal truth.
- **UI (`NextApp.tsx`):** one `DelegationCard` rendered as Prompter doing the
  job (§15): human stage lines, live tool-activity counts, the executive
  summary with strong/weak/speculative tags and per-finding citation
  scores, ONE gate question with two options, a visible 停止 button (§16),
  and Developer Details collapsed. Raw events, session dumps, and model
  transcripts never appear in the main surface.
- **Restart (§19):** task state persists in `userData/delegation/current.json`;
  on boot the manager restores and shows the goal/state/last result with the
  worker marked not running. Nothing auto-resumes; nothing auto-authorizes.

---

## 4. Model authority — §3 hard blocker (propagation proof)

ED-0's real run had used `glm-5.3` while the Owner requirement is
`glm-5.3-flash`. This mismatch had to be corrected **before** broad
integration validation. The trap was real on this machine: the eval config
file `.live-config.tmp.json` carries `model: "glm-5.3"`, so any silent
fallback to "a model the config mentions" would show `glm-5.3`.

**Minimal live worker acceptance** (gated harness
`tests/next/ed1-model-acceptance.test.ts`, `PROMPTER_ED1_ACCEPT=1`), run
before product integration validation, driving the production adapter:

```json
{
  "acceptance": "ED-1 §3 model propagation",
  "requested": "bigmodel/glm-5.3-flash",
  "actual": "bigmodel/glm-5.3-flash",
  "endpoint": "https://open.bigmodel.cn/api/coding/paas/v4",
  "backend": "opencode 1.18.11",
  "sessionID": "ses_f547f7291ffeZbIOOdURYiy4EN",
  "providerSteps": 2,
  "toolCalls": 2,
  "readWriteUntouched": true
}
```

The acceptance:
1. pins the explicit in-app connection to `glm-5.3-flash` (the file's
   `glm-5.3` is deliberately overridden — proving the product obeys the
   connection, not the file);
2. asserts the scoped worker config contains only the `{env:PROMPTER_WORKER_KEY}`
   placeholder and the deny rules;
3. runs one real worker call in a scratch workspace;
4. reads the model identity back from the backend's own session record
   (`opencode export` → `providerID`/`modelID`) — requested = actual =
   `glm-5.3-flash` on the Coding-Plan endpoint;
5. verifies the scratch workspace byte-identical (SHA-256).

**Product rule (§3):** the worker model string is derived verbatim from the
in-app connection (`requestedWorkerModel()`); the manager re-verifies identity
after **every** real run from the backend's own record. A confirmed mismatch
is a **STOP** — the run fails with an honest message and the workspace stays
read-only; a session the backend cannot independently produce is recorded
`UNVERIFIED`, never PASS. No fallback to any other GLM model, Codex, Astra,
or a default OpenCode provider exists anywhere in the propagation path, and
the API key still originates only from the explicit in-app connection.

---

## 5. Real Owner-style runs through the real product

Four complete real runs of the full product loop against
`D:/Code/FluentMai` (Owner goal: **「我想把 FluentMai 做得更好。」**), driven
by `tests/next/ed1-real-run.mjs` (`PROMPTER_ED1_REAL=1`):

**What was real:** the production Electron app (`next start` production
bundle + compiled main/preload), the real first-move brain deciding
`delegate_agent`, the contract formation model call, the real OpenCode
1.18.11 worker over FluentMai (read-only), the identity re-verification, the
executive review model call, the mechanical citation verification, the
redelegation, the human gate, the persistence, and the rendered UI.

**The one disclosed substitution:** `dialog.showOpenDialog` was answered by
the harness with exactly the Owner-designated folder. The OS-native picker
cannot be driven by an automated driver; in the §20 Owner Test the Owner
clicks the real dialog. This is the same substitution pattern the P0.6.1
desktop smoke has used since P0.6.

| | Run 1 | Run 2 | Run 3b | Run 4 (final build) |
| --- | --- | --- | --- | --- |
| Build | verbatim-wording fix pending | same | first-move retry harness | **final** |
| First move | delegate_agent | delegate_agent | delegate_agent | delegate_agent |
| Worker passes | 2 (audit + auto follow-up) | 1 | 2 (audit + auto follow-up) | 1 |
| Tool calls | 54 + 22 | 23 | 35 | 103 |
| Tool mix | read/glob/grep/task | read/glob/task/todowrite | read 31 · glob 3 · grep 1 | read 68 · glob 19 · grep 16 |
| Reviews | 2 | 1 | 2 | 1 |
| Redelegations | 1 | 0 | 1 | 0 |
| Human gate | none | **1, answered** | **1, answered** | none (prioritized recommendations instead — correct per §14) |
| Model requested / actual | bigmodel/glm-5.3-flash / **glm-5.3-flash** | same | same | same |
| Session verification | verified | verified | verified | verified |
| FluentMai after | HEAD `6aa6baf` unchanged · porcelain empty · tracked identical · untracked 0→0 | same | same | same |
| OpenCode UI opened | never | never | never | never |

(An earlier attempt, run 3, failed before the loop at a first-move transport
timeout; §14.2. Run 0, the very first attempt, failed at contract generation
and produced the schema-hardening fix; §14.1.)

### Run 4 (final build) — the record run

- Provenance `ownerWording`: **「我想把 FluentMai 做得更好。」** — the Owner's
  verbatim words, kept even though the delegated goal is the brain's
  restatement (fixed during ED-1; §14.3).
- Contract: 「只读调查 FluentMai 项目现状」 with generated currentTask,
  success criteria, 2–8 inspection areas, constraints, and verification
  fields (§7 shape), plus the fixed read-only constraints.
- Executive review: 6 findings — 4 strong, 2 weak, 0 speculative; 22/23
  citations mechanically confirmed in the repo (the one "refuted" is a
  negative-claim expression artifact, §14.7). Highlights: missing LICENSE +
  embedded VPN framework without upstream/license declaration (product,
  release-blocking); Phase-0 docs describing a replaced import pipeline;
  dead `feature:home`/`feature:quarantine` modules compiled into the APK;
  1138-line `MainActivity` with ~40 state variables; working-tree debris;
  test-status claims flagged weak because they cite project self-descriptions.
- Missed areas recorded (dependency manifest not itemized; iOS surface beyond
  ImportView), uncertainty stated honestly (offline worker cannot verify
  upstream licenses; git history reconstructed from `.git/logs`).
- Owner-facing summary ends with a prioritized next-step recommendation —
  not a question, because the choice of what to implement first was judged an
  execution-level recommendation, not an Owner-intent gate. Correct per §14.

### Human gates (§2/§14) — recorded, not executed

- **Run 2 gate:** 「下一步优先解决分发合规（补 LICENSE + iOS 冻结标注）还是优先
  加固核心信任链（隔离区/导入路径测试与 MainActivity 拆分）？」 → answered
  「先做许可与文档同步」. This is the same product-priority class as ED-0's
  FluentMai gate, and the answer is **preserved in the provenance record**
  (`gate: {question, answer}`) — demonstrating Prompter can carry a
  human-owned decision across the executive loop without executing on it.
- **Run 3b gate:** 「下一轮精力先投给恢复并评估 MCI-0 spike（解析器方向决策），
  还是先做依赖集中目录与 targetSdk 升级（合规与可维护性）？」 → answered
  「先恢复 MCI-0 评估」.
- No execution-level question (which file, which test, whether to continue)
  ever reached the Owner in any run. Owner interventions per run: the folder
  authorization (permission boundary) + at most one gate answer.

---

## 6. Execution provenance (§17) and independent verification

Every run writes `userData/delegation/<runId>/provenance.json` — full
internal truth (§18): run ID, verbatim Owner wording, full contract, all
worker runs with complete tool inputs and final text, both review passes,
all citation checks, timestamped stage transitions, baseline/after git state,
stop/cleanup state, backend identity, and connection metadata. One redaction
rule: no API key ever enters it, and the endpoint is origin+path only
(asserted by tests that scan the flushed record for the key).

**Independent checkability** — the lesson of ED-0 §1 ("a receipt is not truth
by itself") is productized:

- After every real run the manager reads the session's own record back
  through `opencode export` and records `providerID`/`modelID`. Runs where
  the backend cannot produce that record are marked `UNVERIFIED`, never PASS.
- A committed tool, `tests/next/ed1-verify-session.mjs` (Node built-in
  sqlite, read-only), checks any claimed session against the **host OpenCode
  database** without involving Prompter's code or any receipt. Results for
  the real runs:

| Session | DB verdict | directory | title | messages/parts | assistant models |
| --- | --- | --- | --- | --- | --- |
| `ses_f547f7291ffeZbIOOdURYiy4EN` (acceptance) | verified | temp fixture | ed1-model-acceptance | 3/10 | bigmodel/glm-5.3-flash |
| `ses_f546aeabfffeTQpA5As0lFHCCs` (run 1) | verified | D:/Code/FluentMai | prompter-ed1-mu4gqaa6-iv4oun | 27/167 | bigmodel/glm-5.3-flash |
| `ses_f54522033ffe8RLcBgQAGdmDLD` (run 2) | verified | D:/Code/FluentMai | prompter-ed1-mu4hp4ir-mzgtmj | 10/59 | bigmodel/glm-5.3-flash |
| `ses_f543ff970ffexLO44vYkCygdMp` (run 3b) | verified | D:/Code/FluentMai | prompter-ed1-mu4ieim7-qv1xx3 | — | bigmodel/glm-5.3-flash |
| `ses_f542864cbffepy1TacPvWKjAnS` (run 4) | verified | D:/Code/FluentMai | prompter-ed1-mu4jbrr9-p27mz6 | 47/251 | bigmodel/glm-5.3-flash |

Negative control: a fabricated session ID exits 1 (`verified: false`).

---

## 7. Security boundaries

- **Read-only workspace authority (§10):** the worker's `cwd` is exactly the
  Owner-picked folder (canonicalized); `PWD`/`OLDPWD` are pinned to it (the
  Git Bash PWD defect from ED-0). The scoped OpenCode config denies `edit`
  and `webfetch`, and denies every `bash` command except a closed read-only
  allowlist (git status/log/show/diff/ls-files/shortlog/branch/tag/rev-parse/
  grep; ls/cat/head/tail/wc/grep/rg/find/tree); `snapshot:false`,
  `autoshare:false`, `autoupdate:false`. In ED-1 there is no
  workspace-write productization anywhere.
- **Credential handoff (§9, P0.6.1 preserved):** no explicit in-app
  connection → no delegation at all (blocked honestly before the picker is
  even opened — offline-tested). The key travels from the connection to the
  child process through a once-consumed in-memory side channel into the env
  var `PROMPTER_WORKER_KEY`; it is never on the command line, never in the
  scoped config (only the `{env:…}` placeholder), never in provenance, logs,
  or UI. It never reads `.live-config.tmp.json` (the eval file is loaded only
  inside gated harnesses, per P0.6.1 §15), never borrows other
  configurations.
- **Spawn discipline:** direct `spawn` of the resolved OpenCode binary —
  no shell; stdin `ignore` (the ED-0 piped-stdin hang); stderr drained; 20
  minute watchdog kill via `taskkill /T /F` (Windows) so no helper processes
  survive; app quit also stops any running worker (§16 — no invisible
  workers).
- **Citation verification containment:** `checkRef` resolves each ref inside
  the workspace and refuses to read anything escaping it (`..` traversal →
  `refuted` without read).
- **Renderer boundary:** the delegation IPC channels sit behind the same
  sender/frame/origin guard as all `next:` channels; the renderer receives a
  bounded public state, not internal truth.
- **Mock honesty:** the offline mock loop runs only on an explicit dev
  `mock` connection, performs zero network/model calls, and is labeled
  开发演示 on every surface.

---

## 8. Verification record (offline)

- `npm test`: **784 passed / 10 skipped / 0 failed** (baseline 762 + 22 new
  ED-1 tests; the 10 skips are the pre-existing gated live harnesses).
  New coverage: contract hardening & schema tolerance; citation verification
  incl. traversal refusal; review schema; provenance redaction & endpoint
  sanitization; persistence/restore semantics (interrupted → honest stopped,
  never auto-resume; finished → as-was); worker-event parsing; scoped config
  shape (placeholder key, deny rules, model mapping); verbatim Owner wording
  through the full loop; manager flows — no-connection block, canceled pick,
  full mock loop with workspace integrity, Stop during execution (including
  the stale-picker clobber regression), gate answering, restore-without-resume.
- `npx tsc --noEmit`, `npm run build:electron`, `npm run build`: clean.
- Desktop smoke (`npm run test:next:desktop`): 15 scenarios, zero renderer
  errors, including the new ED-1 mock delegation loop
  (`20-delegation-done.png`): one sentence → folder authority → loop →
  reviewed card → dismiss, with assertions that the finished card carries the
  review summary and that Stop is gone when done.

---

## 9. Owner-test artifacts (screenshots)

- `20-delegation-done.png` — mock loop, finished card with 开发演示 labels.
- `21-delegate-move.png` — run 3b: the brain's delegate response; the only
  required user action stated in natural language.
- `22-delegation-working.png` — run 3b: 执行中 · 只读, authorized folder,
  stage line, activity counts, visible 停止.
- `23-delegation-gate.png` — run 3b: the ONE human gate with two options and
  the collapsed "两个选项分别改善什么" details.
- `24-delegation-final.png` — run 4: the finished card — executive summary,
  4 strong / 2 weak breakdown, per-finding citation scores
  (「依据核对：4/4 引用在本机得到确认」), missed areas, uncertainty,
  collapsed Developer Details. No worker dump anywhere.
- `25-restart.png` — real-app relaunch on the run-4 data dir: goal, review,
  worker-not-running restored (§19).

---

## 10. Restart behavior (§19)

- Real-app check (`tests/next/ed1-restart-check.mjs`): relaunching the
  production app on run 4's data dir restores the finished delegation card —
  goal, review, `workerRunning: false`, `modelVerified: true` — with no
  model call and no re-execution.
- An **interrupted** task restores as an honest stop: stage → `stopped`, the
  card states 「应用重启后，上一次执行已经不在运行；…执行不会自动恢复。」
  (offline-tested; nothing auto-restarts, nothing auto-authorizes). Terminal
  states restore as they were.

---

## 11. Comparison (§21) — Agent-management burden removed from the human

Workflow A (direct ZCode/OpenCode, what the Owner would do without ED-1):
open a harness UI, choose mode/agent/repo, formulate a bounded task prompt
yourself (ED-0 showed a good inspect-first brief is nontrivial to write),
watch raw agent streams, judge evidence quality yourself, decide whether the
agent missed areas and tell it to continue, manage sessions, and wade through
the agent's full report.

Workflow B (Prompter, as run above): say one sentence; pick the folder when
Prompter asks for authority; optionally answer ONE product-priority question.
Everything else — task formulation, tool strategy, evidence gathering, the
follow-up pass (runs 1/3b), the re-grading of findings, the downgrading of
speculation, the detection of missed areas — was Prompter's job. The Owner
never saw raw Agent output (the summary presents reviewed findings with
citation scores), never chose files/tools/tests, never told the Agent to
gather more evidence (the executive did it automatically, at most once), and
never operated the Harness UI (OpenCode was never opened).

Unnecessary questions asked: zero. The only questions were genuine
Owner-intent gates, and only when the review judged the decision to belong to
the Owner's goals (2 of 4 runs; in the others the review correctly gave
prioritized recommendations instead of asking).

---

## 12. ED-0 → ED-1 integrity discipline (§1)

- The unverifiable ED-0 "mechanical PASS" was not cited anywhere; no
  Docker/probe architecture was resurrected.
- Every claim in this report about a live run is backed by (a) a durable
  provenance record on disk, (b) a backend-own-database session check via the
  committed verifier, or (c) a harness assertion in a committed, re-runnable
  gated script. Where a field could not be produced by the real backend, it
  is recorded as null/UNVERIFIED, never invented.

---

## 13. Non-goals honored (§23)

No workspace-write delegation, no arbitrary shell (the bash allowlist is
closed and product-fixed), no OCR, no web research, no browser agent, no
multi-worker orchestration, no additional harness backends, no agent
marketplace, no memory architecture, no long-term planning engine, no
autonomous background jobs, no public release, and **no FluentMai
modifications** (HEAD `6aa6baf` unchanged through every run; final check:
porcelain empty, 281-file tracked list identical).

---

## 14. Known failures and defects found during ED-1 (all fixed or bounded)

1. **Contract generation truncation (run 0).** `glm-5.3-flash` truncated the
   contract JSON, dropping the cosmetic `ownerVisibleExplanation`; the loop
   failed honestly. Fix: contract/review schemas tolerate non-load-bearing
   fields with product-supplied fallbacks (inspection areas stay strict) and
   output budgets raised (contract 2000→3000, review 6000→8000 tokens).
   Offline regression test added.
2. **First-move transport timeout (run 3).** One of five first-move attempts
   exceeded the product's 30 s budget and returned the product's honest,
   retryable failure note instead of a move (routing itself was 3/3 in
   isolated probing and 5/5 in runs that completed the decision). The real
   run harness now uses the product's own 「重试这一步」 affordance like a
   user; the next run succeeded without needing it. Not a delegation defect;
   recorded as the loop's main reliability bound.
3. **Verbatim-wording ordering bug.** The §17 ownerWording field was
   assigned before `reset()` and silently nulled — runs 1/2/3b recorded the
   brain's restatement instead of the Owner's words. Found by IPC-level
   instrumentation + mock repro (the "it should work" reasoning was wrong
   twice); fixed, offline test now asserts the verbatim wording through the
   full loop, and run 4 proves it in a real run. Runs 1–3b are archived with
   their restated wordings, disclosed here rather than re-run silently.
4. **Model-mismatch guard false positive on mock runs** (expected-model
   fields unset) — caught by the offline loop test before any live effect;
   fixed.
5. **Stale-start-after-stop clobber** — a folder picker outliving Stop could
   reset newer state; fixed (stopRequested guard) and regression-tested.
6. **Dismissed card stayed mounted** (idle state object truthy) — caught by
   the desktop smoke; render guard added.
7. **Mechanical verifier vs negative claims.** A citation of the form "X
   does not exist" can be mechanically marked refuted even when the absence
   is real (run 2: 1/2 on the LICENSE finding; run 4: 4/5 on the docs
   finding) — the same verifier-expression-artifact class ED-0 adjudicated.
   The product records raw mechanical results next to the review's judgment
   instead of adjudicating silently; UI presents both honestly.

---

## 15. What the Owner should do next (§20 Owner Test)

The automated runs above prove the loop, but §20 is explicitly the Owner's:
open the real app (`npm run next:desktop`), connect the AI service in
Connection Settings (glm-5.3-flash on the Coding-Plan endpoint), type
「我想把 FluentMai 做得更好。」, pick the FluentMai folder in the real native
dialog, and stop managing. Expected observations — delegation chosen
automatically; only one genuine question, if any; repo untouched; OpenCode
never opened. Do not hardcode expected findings: every run above produced
different (overlapping) findings from the same goal, which is the point.

---

## 16. Required-items index (§24)

implementation SHA → bookkeeping commit; exact local baseline → §2;
architecture → §3; model-propagation proof → §4; requested vs actual model →
§4/§5; real Owner run → §5; execution provenance → §6; worker session proof →
§6; tool summary → §5; Executive Review → §5; human gate → §5; Owner
intervention count → §5 (folder authorization + ≤1 gate answer per run);
OpenCode UI usage → §5 (never); restart behavior → §10; security boundaries
→ §7; known failures → §14; ED-1 verdict → §1 (ED-1-A).

No API key appears anywhere in this report, the repo, the provenance records,
or the logs.
