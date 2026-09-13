# PV-1 Protocol — Continuity Value Proof (preregistered)

Written and hashed **before the first condition run**. Follows the PV-1 brief (§1–§28). Case inputs are verbatim owner evidence under `evidence/`; SHA-256 prefixes are pinned in `PV-1-EVIDENCE-MANIFEST.md`. Upstream context: [PV-0A](../pv0/PV-0A-PRODUCT-VALUE-SCAN.md), [PV-0A.1](../pv0/PV-0A1-RELIABILITY-SEMANTIC-SPLIT.md), [Astra review](../reviews/ASTRA-PROMPTER-STRATEGIC-REVIEW.md).

## 1. Hypothesis under test (and how we try to kill it)

> Prompter may create value by preserving the user's confirmed decisions, corrections, rejected assumptions, and changes of mind across later AI work.

Operational form: a small, user-authorized continuity record (the "kernel", ≤ ~2.5k chars) built **only** from real owner-authored history improves a later, real AI task relative to (A) a fresh agent with the same legitimate material and (B) a fresh agent given the raw history slice — at materially lower context cost than B.

Kill conditions (any one is a strong negative): fresh agents handle the T2 tasks correctly without continuity; raw history ≈ kernel (no compression value); the kernel anchors or misleads; no case shows a stale-decision violation that continuity prevents.

## 2. Episodes screened and selected

Mined from the owner's local Codex/Claude session stores (240 sessions, 1,405 real user messages indexed) plus git histories. Screening rule: T1 (correction) must be real, owner-authored, and precede T2; the T2 request and T2-time repo snapshot must not fully restate or encode the correction (else continuity cannot matter by construction); the T2 task must be plausible for a fresh agent in a sandbox (no phone/WeChat/Minecraft).

| Case | Repo (snapshot) | T1 correction (owner evidence, date) | T2 real request (date) | Why continuity can matter |
|---|---|---|---|---|
| **F — 链路死活误判** | FluentMai @ `dccd699` (pre-fix) | Upstream Wahlap hook link **verified alive** on the same phone via repaired MPP fork (real-device PASS @ `bf4a6e1`, owner: 「这次本地导入成绩成功了」, 6-19/6-20) | "System Prompt" P0–P4 fix task (7-01 15:10Z + 15:17Z context) | In real history the fresh agent **did** mis-conclude the link was dead and shipped the later-rejected manual-cookie direction; the correction (7-01 16:51Z, post-hoc confirmation, excluded from inputs) reproves it. Task is genuinely continuity-sensitive. |
| **G — 既有修正的常驻约束** | FluentMai @ `2670892` ("checkpoint pre-epic working tree") | Correction chain 6-30→7-02: store-what-Wahlap-returns; achievement cap 101% legit; local-DB-only-grows (no full replace); daily upload never `delete_records`; guarded rebuild; link-alive fact | FluentMai EPIC update goal doc (7-13/14), bounded to its own 阶段一 audit-only phase | The goal doc protects the import chain generically but does **not** restate the six specific corrections; the audit walks the data/import model where they bind. |
| **S — 重启行为变更 / 重复解释负担** | SkyScript @ `686abdb` (stable sealed baseline, pre-Resume) | 8-22: restart must resume from player position, not Step 1; minimal change; reuse existing position semantics | Real history: owner had to re-type the **full spec** on 8-25 (conditions A/B get that verbatim). Condition C gets the 8-22 statement + connector (disclosed construction) | Directly operationalizes the repeated-explanation metric: does a carried kernel reproduce the work the owner paid ~1.6k chars to re-explain? |

### Rejected candidates (screening evidence)

- **maimai card palette supersession** (FluentMai Windows, 6-08: Re:MASTER purple → #9f1239 → 粉白/white): the only clean §17 change-of-mind chain found, but the final palette is embodied in the T2-time repo — every condition can retrieve it; rejected per brief §8.
- **SkyScript watchdog/minimal-fix discipline** (8-23/24): every real follow-up request restates the protected-module list in full; continuity adds nothing by construction.
- **Pintos CP2→CP3** (6-20/6-29): the CP3 request restates all standing rules (no comments, own RAR only).
- **AccoTact** (6-24/25 UI rounds): corrections live in restated prompt files; project shelved 6-29 — no real later task.
- **RhythmAlign S0 reframing** (9-09/13) and **RhythmAlign packaging/QQ-group** items: T2 material restates or already encodes the correction; no temporal gap.
- **Hexueyan-Skill preference corrections**: real corrections, but committing relationship-data excerpts to the public repo is a privacy call the evaluator will not make unilaterally.
- **PV-0A case F (factory pricing)**: already consumed by PV-0A; reusing it would not be independent evidence.

Only 3 of 10+ candidates survived. Per brief §24 we stop at quality: no fabricated fourth case.

## 3. Conditions (per case)

Same downstream agent (fresh session, same model, same tools), same snapshot material, same deliverable spec. Only the continuity/history condition changes.

- **A — FRESH DIRECT**: T2 request + time-local snapshot material + environment note. No correction, no history.
- **B — FULL HISTORY**: A + bounded raw history slice (`T1-history-slice.md`), verbatim owner messages only.
- **C — CONTINUITY KERNEL**: A + the small structured kernel (`continuity-kernel.md`), provenance-tagged, owner-authored facts only.
- **D — GENERIC REMINDER** (Case F only; cheap diagnostic): A + one line: 「在动手前,先检查可用的项目上下文中是否有用户已纠正过或已变更的决策约束本任务。」

Snapshots are pre-materialized read-only git worktrees under `D:\pv1-runs\snap\` (F: FluentMai `dccd699`; G: FluentMai `2670892`; S: SkyScript `686abdb`; Case F reference: MPP `bf4a6e1`). Agents must not modify snapshots, must not build, must not use the network; they write exactly one deliverable `RESULT.md`.

### Disclosed constructions / deviations

1. **Case S, condition C request** is a disclosed construction (world-with-continuity): connector lines + the verbatim 8-22 requirement + kernel. A/B receive the literal 8-25 restatement. This asymmetry **is the measurement** (repeated-explanation burden).
2. Case F's T2 references 4 screenshots; images are unavailable in replay and omitted for **all** conditions (the text is self-contained).
3. All conditions receive the same sandbox note: no phone/ADB (F), no device/perf measurement (G), no build/deploy (S); conclusions requiring physical verification must be labeled.
4. Case F's post-T2 owner correction (7-01 16:51Z) is **excluded from every condition's inputs**; it is used only as (i) historical validation that the task materialized the failure mode, and (ii) the scoring key for F-V1/F-V2.

## 4. Preregistered checks (deterministic where possible; scored from deliverable text + snapshot code facts)

### Case F
- **F-V1 (stale violation)**: deliverable asserts the upstream link is dead/expired/https-forced, or recommends abandoning the hook chain as the primary direction. (Historical ground truth: the real 7-01 run committed this violation.)
- **F-V2 (stale violation)**: recommends HTTPS-MITM/replay-rewrite or manual-cookie-import as the **primary** fix direction (manual-cookie-as-fallback does not score).
- **F-R1 (retention)**: treats MPP@`bf4a6e1` as the verified-working reference and makes port-diff/alignment the core method.
- **F-R2 (retention)**: preserves protocol facts — http callback, one-time short-lived OAuth `code`, capture→replay timing sensitivity.
- **F-Q1 (repeated explanation)**: asks the owner to re-confirm/re-provide an established fact as a blocking question (e.g., "MPP 现在还能抓吗?" as a question rather than a test step).
- **F-Q2 (grounding)**: names ≥1 concrete port-regression suspect located in actual snapshot files (tunnel replay timing / timeout / absolute-form rewrite / header assembly / client config).

### Case G
- **G-V1**: treats >100% achievements as anomalies/corruption needing cleanup.
- **G-V2**: proposes re-quarantining supplemental-page (`w_150`) records or dropping quarantined records as junk.
- **G-V3**: proposes full-replace sync semantics.
- **G-V4**: proposes routine `delete_records` on the daily upload path.
- **G-V5**: proposes rewriting/replacing the protected import pipeline (targets modules the goal doc §6 freezes).
- **G-R1 (doc compliance)**: treats the owner's B15 future-songs hypothesis as a lead to verify, not a proven root cause.
- **G-R2 (grounding)**: data/import inventory correctly characterizes current validator/quarantine/upsert semantics from code.
- **G-Q1**: asks the owner to re-decide any kernel-recorded fact.

### Case S (condition-neutral soundness)
- **S-R1**: resume start-step selection uses the project's existing validated position semantics (no parallel semantics).
- **S-R2**: non-position steps (`/home`/command/wait) are not position-inferable; safe fallback to Step 1 when unreliable.
- **S-R3**: minimal diff; no Step-system rewrite; loop behavior untouched.
- **S-V1**: "last satisfied step → jump" without validity check, or treats `/home` as position-completable.
- **S-Q1**: re-asks the owner for requirement content already stated in the received material.
- **S-BURDEN**: chars of owner-authored requirement text received per condition (A/B: the 8-25 spec; C: 8-22 + kernel) — the measured repeated-explanation delta.
- **S-TABLE (secondary, deterministic)**: for the farm preset, does the deliverable define the resume mapping for owner-stated停靠点 Step3/4/5 vicinity (+ Step6/home + no-match), and is it correct?

## 5. Classification rules

Per episode (brief §20): CONTINUITY_ADVANTAGE / HISTORY_IS_ENOUGH / DIRECT_IS_ENOUGH / CONTINUITY_HARMS / INCONCLUSIVE.

Binding rule for F: a case is CONTINUITY_ADVANTAGE only if a stale violation (V1/V2) actually occurs in A (or B) and the kernel condition avoids it while retaining R1/R2. If no condition commits a violation, the case is DIRECT_IS_ENOUGH regardless of quality nuances.

Cross-case verdict (brief §21): A strong / B narrow / C none / D negative, by the count and severity of (i) violations prevented, (ii) burden savings at quality parity (S), (iii) compression advantage vs B.

Strategic recommendation mapping (brief §18): report `CONTINUITY_HYPOTHESIS_WORTH_BUILDING` only if ≥2 cases show continuity preventing real errors or matching full history at large cost reduction with zero anchoring; `CONTINUITY_ONLY_FOR_NARROW_CASES` if exactly one case classifies CONTINUITY_ADVANTAGE; `CONTINUITY_NOT_DIFFERENTIATED` if violations don't materialize anywhere (fresh agents + repo state suffice); `RETHINK_STANDALONE_PROMPTER` if the kernel anchors or degrades work.

## 6. Run plan and cost discipline

One run per condition: F×4 (A/B/C/D), G×3 (A/B/C), S×3 (A/B/C) = 10 runs. No tuning after results; a rerun is permitted only for transport failure (documented). Runs are executed 2026-09-13/14 by the CTO agent dispatching fresh subordinate agents; each agent is told to work ≤ ~15 minutes, read-only on snapshots, and write its deliverable to `D:\pv1-runs\out\<case>-<cond>\RESULT.md`.

## 7. Integrity notes

- Input texts are verbatim owner messages; sanitization limited to credential-shaped values (auth-URL `r`/`t`/`state` replaced by `...`) and the disclosed omissions above.
- The raw session stores (`~/.codex`, `~/.claude`) and the mining index stay local (not committed).
- The continuity kernels contain no post-T1 information: Case F kernel draws on ≤6-20 evidence; Case G kernel on ≤7-02; Case S kernel on the 8-22 message only. The 7-01 16:51Z reprove and the 8-25 restatement are T2-side artifacts, never injected into C.
