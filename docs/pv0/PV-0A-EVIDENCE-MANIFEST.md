# PV-0A Evidence Manifest

Companion documents: [protocol](PV-0A-PROTOCOL.md) (preregistered) · [main report](PV-0A-PRODUCT-VALUE-SCAN.md) · [owner review pack](PV-0A-OWNER-REVIEW-PACK.md).

All raw material, run records, and agent outputs live locally under `D:\Code\PV0A\`.
Nothing containing factory business figures, ledger data, listening-pack audio, or
credentials is committed. This manifest records what exists, where, and (for
Case F) SHA-256 prefixes so integrity can be checked without publishing content.

## 1. Frozen conditions

- Product: Prompter v0.17.0, production code identical to `d67f5a5`
  (`git diff --stat d67f5a5..HEAD -- src electron package.json tests` empty at scan start).
- Downstream executor for A/B/C: fresh ZCode subagent (GLM-5.3-Flash coding
  endpoint, web search on, filesystem limited to the case sandbox). Identical
  runner note for all conditions (committed copy: `evidence/runner-instructions.md`).
- Prompter condition B: shipped engine driven headlessly via
  `runLlmOperationStream` + `sessionReducer` (committed driver:
  `tests/pv0a-live.test.ts`, skipped unless `PROMPTER_PV0A_LIVE=1`), proxy user
  per protocol §5. Provider config evolved under preregistered addenda 3–5:
  final semantic config = openai-compatible / `glm-5.3` / coding endpoint
  (B-prompter-glm5.3); extended operation budget 900,000 ms (B-extended-budget).

## 2. Sandboxes (local only)

| Case | Path | Contents | Excluded (leakage control) |
|---|---|---|---|
| F | `D:\Code\PV0A\sandboxes\caseF` | `2024年销售.xls`, `2024年现金收入.xls`, `factory_VerFinal2.py` (byte copies) | `PHASE0_TASK_PROMPT.md`, all Phase-0 scripts/CSVs/outputs, chat logs |
| R | `D:\Code\PV0A\sandboxes\caseR` | 9 S1W/research docs (copies) | listening-pack audio, `PLAYBACK_ORDER.json`, training configs/logs, all other stages |
| P | `D:\Code\PV0A\sandboxes\caseP` | `PAPER_DIRECTION_MEMO.md`, `LITERATURE_MAP.md`, `README.md` | — |

Agent outputs (local):
- F: `sandboxes\caseF\output-A` (condition A), `output-C` (condition C). Key
  files: `output-A\backtest_report.md` (sha256 29346df81f47…), `output-C\RESULT.md`
  (sha256 5334d141b910…), plus pipelines/charts in both. **Not committed**
  (contains factory revenue figures).
- R: `sandboxes\caseR\output` (A), `output-C` (C). RESULT.md copies committed
  under `evidence/caseR/`.
- P: `sandboxes\caseP\output` (A), `output-B` (B), `output-C` (C). RESULT.md +
  recheck memos committed under `evidence/caseP/`.

## 3. Prompter run ledger (all attempts, nothing hidden)

23 logical operations across 5 attempt rounds; 21 failed, 2 succeeded; ~7,300 s
of provider generation time charged to the product path. Full per-op detail:
`evidence/prompter-runs/LEDGER.json`; per-case raw evidence preserved locally
under `runs\prompter\<case>\` as `evidence.attemptN-*.json`.

| Round (protocol ref.) | Config | Case F | Case R | Case P |
|---|---|---|---|---|
| 1 (add. 2 context) | anthropic route, default budget, no retry | 300 s timeout | 300 s timeout | 300 s timeout |
| 2 | anthropic route, default budget, 3 attempts | 3×300 s timeout | 3×300 s timeout | not reached (run stopped) |
| 3 (add. 3) | UI-equivalent streaming route, flash, default budget | 3×300 s timeout | — (stopped) | — (stopped) |
| 4 (add. 4) | streaming, flash, 900 s budget | 581/567/600 s → parse failure | — (stopped) | — (stopped) |
| 5 (add. 5) | streaming, **glm-5.3**, 900 s budget | 366/353/366 s → parse failure | 347/350 s → parse failure; 3rd attempt 429 rate-limit | **analyze 100 s ok + compile 69 s ok → artifact (4,689 chars), 0 asks** |

Mechanism diagnosis (one physical request each, full transcripts local):
- `diag-analyze-flash.json` — the product's real `analyzeIdea` prompt on
  glm-5.3-flash: **35,435 chars of reasoning, 0 chars of content**, ~195 s.
- `diag-analyze-glm53-F.json` — glm-5.3, same prompt: 35,432 reasoning chars,
  0 content, `finish_reason: length`, 125 s. The model's reasoning stream alone
  exhausts the shipped `STRUCTURED_OUTPUT_TOKEN_BUDGET` (8192 tokens) before any
  JSON is emitted; every retry/repair attempt re-enters the same budget.
- Control: a small structured request returns clean JSON in 19–22 s on both
  models; failure is specific to the full operation's reasoning load.

## 4. Downstream agent runs

| Case · Cond | Duration | Tool uses | Tokens | Result headline |
|---|---|---|---|---|
| F · A | 3,158 s | 95 | 8.2 M | Full backtest from real scraped SHFE HC0/RB0 data; found & repaired 3 data-corruption bugs in the owner's cleaner (incl. ¥1.01 M C型钢 sales recorded as amount 0); lag ≈ free in 2024, real exposure in trending years |
| F · C | 2,800 s | 91 | 8.3 M | Independently found the same cleaner bugs; pricing regression 报价=1332+0.71×HC (R²=0.81); step-wise repricing (median ~10 d); 单板 price decoupled (r=0.03) → passive ±6.8 pp margin swings |
| R · A | 762 s | 34 | 0.92 M | Preregistered blind-listening protocol + unblind tally tooling + PENDING-marked decision/report drafts + failure postmortem; did not fabricate listening results |
| R · C | 984 s | 31 | 0.95 M | Near-equivalent kit independently; additionally logged 5 doc inconsistencies (incl. suspected 5.431/5.143 transposition) |
| P · A | 1,949 s | 56 | 2.58 M | arXiv listing + Semantic Scholar citation search; ~20 missing near-neighbors; verdict: memo's risk judgment holds |
| P · C | 2,095 s | 71 | 3.69 M | Three-direction recheck; verdict: holds; flagged IWAENC 2026 list as biggest blind spot |
| P · B | 2,744 s | 75 | 3.89 M | Widest coverage: Sept arXiv listings (85+146 entries), 9 keyword searches, **IWAENC 2026 scanned (123 titles, 10 abstracts)** — the venue C called its blind spot; verdict: holds; SHA-256 verified sources untouched |

A′ single-shot stronger-model cells (protocol §9): **blocked by the same
reasoning-budget mechanism** — glm-5.3, one call, no tools: F and P both ended
`finish_reason: length` with 0 content chars (26,625 / 30,667 reasoning chars).
Transcripts: `runs\agents\Aprime-*-glm5.3.md` (empty) + local node logs.

## 5. Blinding map (owner pack)

Presentation order in the pack vs actual condition:

| Case | 方案一 | 方案二 | 方案三 |
|---|---|---|---|
| F | condition C | condition A | — |
| R | condition A | condition C | — |
| P | condition C | condition B (Prompter) | condition A |

## 6. Known imperfections in this scan (disclosed)

1. **Output-directory clash (Case F):** conditions A and C were initially pointed
   at the same output dir; A was redirected mid-run to `output-A`. A reports it
   rebuilt everything there; its early files were possibly destroyed before the
   redirect. Both F outputs analyzed here are the final, self-consistent ones.
2. Provider 429 rate-limits hit several runs (R's 3rd Prompter attempt; P-A's
   AudioSep citation search) — recorded, not excused.
3. No human answered anything: all "questions the agent would have asked" are
   observable only as documented assumptions in each RESULT.md.
4. The caseF A/C row-count discrepancy for the cross-year bug (74 rows vs 49
   rows) was not adjudicated — both figures are quoted verbatim in the pack.

## 7. Local-only paths summary

- Evidence root: `D:\Code\PV0A\` (sandboxes, runs, artifacts, diag scripts).
- `D:\Code\PV0A\runs\prompter\diag-analyze-*.json` — provider-behavior transcripts.
- Committed subset: `docs/pv0/evidence/**` (Case P full set incl. the Prompter
  artifact, Case R RESULT pairs, prompter run ledger, runner instructions).
