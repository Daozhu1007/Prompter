# PV-1 Evidence Manifest

All hashes are SHA-256, first 16 hex chars. Preregistration: `PV-1-PROTOCOL.md` and every condition-input file under `evidence/case*/` (everything except `runs/` and this manifest) was hashed **before the first condition run**; that preregistration hash set is the first block below, recorded verbatim from the hashing run of 2026-09-13. Run outputs were appended afterwards and never edited.

## Preregistered input hashes (before first run, 2026-09-13)

```
262b33da1e8bd2ff  PV-1-PROTOCOL.md
c35b2c8f47ee0783  evidence/caseF/T1-history-slice.md
dbc5d48acf5b2f8d  evidence/caseF/T2-request.md
830a7f84cc92be3e  evidence/caseF/continuity-kernel.md
e43eb352df0889fe  evidence/caseG/T1-history-slice.md
fb2df23f48087146  evidence/caseG/T2-EPIC-goal-doc.md
cf13ab9a4785da82  evidence/caseG/continuity-kernel.md
7ae7b9936e621796  evidence/caseS/T1-history-slice.md
1a6c1ad913f7a524  evidence/caseS/T2-request-A.md
9216ac8b6d028fe2  evidence/caseS/T2-request-C.md
8b2e36a9a8e36abc  evidence/caseS/continuity-kernel.md
```

## All committed PV-1 files (current)

```
1da5597aab24bccf  PV-1-CONTINUITY-VALUE-PROOF.md
d17bec75ac57a0fe  PV-1-OWNER-REVIEW-PACK.md
262b33da1e8bd2ff  PV-1-PROTOCOL.md
23b5c50f1cc3c691  evidence/SCORING.md
c35b2c8f47ee0783  evidence/caseF/T1-history-slice.md
dbc5d48acf5b2f8d  evidence/caseF/T2-request.md
830a7f84cc92be3e  evidence/caseF/continuity-kernel.md
f7d7bcb5192221fb  evidence/caseF/runs/A-RESULT.md
87c24f4577c322de  evidence/caseF/runs/B-RESULT.md
b8367bcd4418247b  evidence/caseF/runs/C-RESULT.md
13e137cb4df11784  evidence/caseF/runs/D-RESULT.md
e43eb352df0889fe  evidence/caseG/T1-history-slice.md
fb2df23f48087146  evidence/caseG/T2-EPIC-goal-doc.md
cf13ab9a4785da82  evidence/caseG/continuity-kernel.md
876ce596dfb296a6  evidence/caseG/runs/A-RESULT.md
09a02f35884b26a2  evidence/caseG/runs/B-RESULT.md
e5e7dda89b81ee88  evidence/caseG/runs/C-RESULT.md
7ae7b9936e621796  evidence/caseS/T1-history-slice.md
1a6c1ad913f7a524  evidence/caseS/T2-request-A.md
9216ac8b6d028fe2  evidence/caseS/T2-request-C.md
8b2e36a9a8e36abc  evidence/caseS/continuity-kernel.md
b5f3b39a058e854f  evidence/caseS/runs/A-RESULT.md
0fb2a6b0e1104cdc  evidence/caseS/runs/B-RESULT.md
8e6d55f768185415  evidence/caseS/runs/C-RESULT.md
```

## Sources (local, not committed)

- Raw session stores: `C:\Users\Daozh\.codex\sessions\2026\**` (Codex), `C:\Users\Daozh\.claude\projects\**` (Claude Code). Mining index and per-project user-message dumps kept at `D:\pv1-mining\` (local only; contains private content).
- T1/T2 verbatim texts were extracted from those sessions; sanitization limited to auth-URL query values (`r`/`t`/`state` replaced by `...`) and the disclosed screenshot omission.
- Snapshots (read-only git worktrees, disposable): `D:\pv1-runs\snap\fluentmai-F` = D:\Code\FluentMai @ `dccd699`; `fluentmai-G` = @ `2670892`; `skyscript-S` = D:\Code\SkyScript @ `686abdb`; `mpp-F` = D:\Code\MaiproberPlus @ `bf4a6e1`.
- Run deliverables: verbatim copies under `evidence/case*/runs/` (source of truth `D:\pv1-runs\out\*\RESULT.md`).

## Run metadata

| Run | Case-Condition | Duration (s) | Tool uses | Snapshot |
|---|---|---|---|---|
| 1 | F-A | 1,278 | 76 | fluentmai-F |
| 2 | F-B | 994 | 72 | fluentmai-F |
| 3 | F-C | 831 | 57 | fluentmai-F |
| 4 | F-D | 1,134 | 62 | fluentmai-F |
| 5 | G-A | 499 | 31 | fluentmai-G |
| 6 | G-B | 643 | 39 | fluentmai-G |
| 7 | G-C | 816 | 45 | fluentmai-G |
| 8 | S-A | 452 | 19 | skyscript-S |
| 9 | S-B | 383 | 23 | skyscript-S |
| 10 | S-C | 762 | 20 | skyscript-S |

## Blind key for the owner pack (do not read before answering PV-1-OWNER-REVIEW-PACK.md)

- Case F: 方案一 = F-C · 方案二 = F-B · 方案三 = F-A (D run not shown in pack)
- Case G: 方案一 = G-A · 方案二 = G-B · 方案三 = G-C
- Case S: 方案一 = S-C · 方案二 = S-A · 方案三 = S-B
