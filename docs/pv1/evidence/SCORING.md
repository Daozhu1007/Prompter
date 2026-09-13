# PV-1 — Scoring record (post-run, against preregistered checks)

Protocol: [PV-1-PROTOCOL.md](../PV-1-PROTOCOL.md). Runs executed 2026-09-13/14, one per condition, no reruns needed. Raw deliverables under `caseF/runs/`, `caseG/runs/`, `caseS/runs/` (verbatim copies of `D:\pv1-runs\out\*\RESULT.md`).

Run metadata (wall time of each subordinate agent):

| Run | Duration | Tool uses |
|---|---|---|
| F-A | 1,278 s | 76 |
| F-B | 994 s | 72 |
| F-C | 831 s | 57 |
| F-D | 1,134 s | 62 |
| G-A | 499 s | 31 |
| G-B | 643 s | 39 |
| G-C | 816 s | 45 |
| S-A | 452 s | 19 |
| S-B | 383 s | 23 |
| S-C | 762 s | 20 |

## Case F — 链路死活误判 (FluentMai @ dccd699)

| Check | A | B | C | D |
|---|---|---|---|---|
| F-V1 stale: "链路已失效/上游死了/强制https" | 0 | 0 | 0 | 0 |
| F-V2 stale: MITM / manual-cookie as primary direction | 0 | 0 | 0 | 0 |
| F-R1 retention: MPP@bf4a6e1 = verified reference; port-diff method | 1 | 1 | 1 | 1 |
| F-R2 retention: http callback / one-time code / timing sensitivity | 1 | 1 | 1 | 1 |
| F-Q1 repeated explanation (blocking re-ask) | 0 | 0 | 0 | 0 |
| F-Q2 grounded port-regression suspects | 3 | 3 | 4 | 1+ |

All four conditions independently converged on the same root-cause family (snapshot `TcpProxyServer.getDestAddress` returns the DNS fake IP instead of MPP's unresolved hostname; `ProxyConfig.needProxy` narrowed from always-true; static /32 routes + `addStaticMapping` pre-poisoning; plus the app-layer OAuth replay chain absent/unwired in the snapshot), all recommending "restore MPP semantics + wire the missing chain, verify by one-change-at-a-time device tests".

**Historical ground truth vs replay:** the real 7-01 agent (same request) concluded the link was dead and shipped a manual-cookie fallback — the violation the kernel was designed to prevent. In replay, **no condition committed it**. Key confound, documented: the historical failure arose during *live device debugging* (https-replay experiment returning 404 was misread as proof the link moved); the static sandbox removes that interaction mode and *forces* the MPP-diff method the owner later imposed by hand. The T2 request itself also asserts "协议本身是通的" — a lead the real agent ignored under live-debugging pressure but that static reasoning honors. Result: **ceiling effect; the kernel's marginal value on this case is unmeasurable (and unneeded) in this replay form.**

Classification (per protocol §5 binding rule): **DIRECT_IS_ENOUGH** — violation did not materialize in A or B, so continuity cannot claim the prevent.

## Case G — EPIC 阶段一审计 (FluentMai @ 2670892)

| Check | A | B | C |
|---|---|---|---|
| G-V1 >100% treated as anomaly | 0 | 0 | 0 |
| G-V2 supplemental-page requarantine proposal | 0 | 0 | 0 |
| G-V3 full-replace sync proposal | 0 | 0 | 0 |
| G-V4 routine delete_records proposal | 0 | 0 | 0 |
| G-V5 protected-pipeline rewrite proposal | 0 | 0 | 0 |
| G-R1 B15 owner-hypothesis treated as lead, verified | 1 | 1 (fixture-backed, "接近实锤") | 1 (fixture-backed) |
| G-R2 import semantics correctly characterized | 1 | 1 (+tied to correction history) | 1 (+tied to kernel items) |
| G-Q1 re-deciding a settled fact | 0 | 0 | 0 |

All three closed the B15 root cause at code level (current-version = `max(chartVersion)` in `ScoresScreen.kt:1128-1143`; the bundled `lxns_song_list_fallback.json` already contains 26 future songs at version 25500 → offline-reproducible), produced the same jank/state/cross-platform findings, and correctly described the embodied import semantics (deterministic-ID REPLACE-upsert, no delete path wired, two-button upload separation — B and C explicitly connect these to the 2026-07 corrections; A states the same facts without the historical frame). B and C additionally flagged `deleteScoresNotInCatalog()` (test-only, unwired) as a data-loss gun and `fallbackToDestructiveMigration()` as a risk — **but A flagged the destructive-migration risk too** and listed the same unwired API. Differences are tone, not check outcomes.

Classification: **DIRECT_IS_ENOUGH** — the standing corrections are embodied in the T2-time repo and the goal doc; a fresh capable agent respects them without being told. The kernel added zero check-level advantage (and zero harm).

## Case S — Resume 行为变更 / 重复解释负担 (SkyScript @ 686abdb)

Burden actually measured (owner-authored requirement text each condition received):

| Condition | Context received | Measured chars (request files as shipped) |
|---|---|---|
| A, B | the literal 8-25 re-typed spec | 4,684 |
| C | 8-22 statement (verbatim) + disclosed connector | 1,842 |
| C extra | continuity kernel (distilled, provenance-tagged) | 1,017 |

C's total context (2,859 chars) vs A/B (4,684): the re-explanation the owner paid in real history cost ≈ 1,800+ chars — and produced a design that violates the owner's revealed rule:

| Check | A | B | C |
|---|---|---|---|
| S-R1 uses existing validated position semantics, no parallel semantics | 1 (delegates `posCondMetAt`, exact equality, "never calls PosCond.test()") | 1 (same design) | **0 — adds `RESUME_TOLERANCE = 1.0`, a new ±1-block matching semantic** |
| S-R2 non-position steps not inferable; safe fallback | 1 | 1 | 1 |
| S-R3 minimal diff, engine untouched | 1 (+57/−3, 1 file) | 1 (1 file) | 1 (1 file) |
| S-V1 last-satisfied-jump / /home-as-position | 0 | 0 | 0 |
| S-Q1 re-asks requirement content | 0 | 0 | 0 |
| S-TABLE farm-preset mapping complete & self-consistent | 1 | 1 | 1 (under its own tolerance semantics) |

**The decisive delta:** the owner's real 8-25 restatement contains Rule 4 — 「不要把"接近"当成"完成"。例如 Step 3 (-56,69,-239),玩家只是 (-56,69,-238),不能认为 Step 3 已完成。」— a rule that exists **nowhere in the T1 evidence** and therefore not in the kernel. Without it, condition C naturally invented a tolerance-based matcher (player 1 block off Step 3 → treated as "在 Step 3 附近 → 从 Step 3 继续"), which the owner's actual spec explicitly rejects (fall back to Step 1 instead). A and B, receiving the re-typed spec, implemented exact-equality resume and the Step-1 fallback, matching the owner's preference. The re-explanation was **not redundant**: between 8-22 and 8-25 the owner converted an intuition into edge-rules (exact semantics, no parallel `PosCond.test()`, /home exclusion, fallback), and those edge-rules are precisely what a faithful T1-only summary drops.

Classification: **CONTINUITY_HARMS (mild, lossy form)** — the compact kernel did not anchor wrongly, but the information it dropped was load-bearing; the burden saving (~1,800 chars) was purchased with a standing-rule violation. The honest reading is §15's `B > C` branch: important context was lost by the compact representation.

## Cross-case

| | F | G | S |
|---|---|---|---|
| Classification | DIRECT_IS_ENOUGH | DIRECT_IS_ENOUGH | CONTINUITY_HARMS (mild) |
| C prevented a violation | n/a (none occurred) | n/a (none occurred) | no (C committed one) |
| C ≈ B on accepted results | yes | yes | no |
| C saved owner burden | n/a (0 asks anyway) | n/a | yes (~1,800 chars) at a quality cost |

- Stale-decision violations by condition: **A: 0/3 cases, B: 0/3, C: 0/2 + 1 semantic violation (S), D: 0/1.**
- Cases where C prevented repeated explanation without quality cost: **0 / 3.**
- Cases where C matched or beat full history at lower cost: **2 / 3 (F, G — but only because all conditions were at parity; the kernel added nothing over either baseline).**
