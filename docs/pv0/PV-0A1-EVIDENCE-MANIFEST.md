# PV-0A.1 Evidence Manifest

Companion documents: [protocol](PV-0A1-PROTOCOL.md) (preregistered before runs) ·
[main report](PV-0A1-RELIABILITY-SEMANTIC-SPLIT.md) · [owner review pack](PV-0A1-OWNER-REVIEW-PACK.md).
Parent scan: [PV-0A-EVIDENCE-MANIFEST.md](PV-0A-EVIDENCE-MANIFEST.md).

All raw material, run records, and agent outputs live locally under `D:\Code\PV0A\`.
Nothing containing factory business figures, ledger data, listening-pack audio,
key material, or credentials is committed. Case F artifacts stay local with
SHA-256 recorded (same pattern as PV-0A).

## 1. Conditions run (all preregistered in PV-0A1-PROTOCOL.md)

- **B0 — shipped product**: frozen v0.17.0 engine, stored BYOK config
  (openai-compatible / `glm-5.3` / coding endpoint), shipped resource contract
  (`STRUCTURED_OUTPUT_TOKEN_BUDGET` 8192, 300 s ceiling, shipped internal
  ladder), ONE logical operation per case. Driver: `tests/pv0a1-b0.test.ts`
  (no mocks, no overrides; skipped unless `PROMPTER_PV0A1_LIVE=1`).
- **B\* — semantic unblock diagnostic (non-production)**: byte-identical
  semantics; only the output budget overridden to the preregistered 32768
  inside the B\* driver's module graph (`tests/pv0a1-bstar.test.ts`, env-gated
  `PV0A1_OUTPUT_BUDGET`; production source untouched) plus the shipped caller
  option `upstreamTimeoutMs = 900000`.
- **§6 observability checks**: one raw streaming request per case replaying the
  real `analyzeIdea` prompt at 32768 (`tests/pv0a1-observe.test.ts`).
- Downstream executors: fresh ZCode subagents, runner note verbatim
  (`docs/pv0/evidence/runner-instructions.md`, condition-B form), sandboxed,
  web search available. Fresh output dirs (`output-Bstar`) per the PV-0A
  hygiene lesson.
- A and C are NOT rerun; frozen PV-0A outputs are the comparison anchors:
  F `sandboxes\caseF\output-A|output-C`, R `sandboxes\caseR\output|output-C`.

## 2. Run ledger (PV-0A.1; every attempt recorded, nothing hidden)

| Run | Case | Outcome | Provider time | Detail |
|---|---|---|---|---|
| B0 | F | **FAILED** (reliability) | 300.0 s | `analyzeIdea` aborted at the shipped 300 s ceiling; 48,161 reasoning chars captured, 0 content delivered, 2 physical requests; no artifact, no asks |
| B0 | R | **FAILED** (reliability) | 300.0 s | same shape; 50,980 reasoning chars, 0 content, 2 physical requests |
| §6 check | F | content observable | 381.6 s | 53,544 reasoning chars + 6,046 content chars, `finish: stop`, JSON parse OK |
| §6 check | R | content observable | 459.3 s | 71,683 reasoning chars + 7,144 content chars, `finish: stop`, JSON parse OK |
| B\* | F | **COMPLETED** | 925.0 s | `analyzeIdea` 762.9 s (106,441 rc) + `compileArtifact` 162.1 s (15,878 rc); **0 asks**; artifact 4,716 chars |
| B\* | R | **COMPLETED** | 1,176.6 s | analyze 362.9 s (48,473 rc) + generateQuestion 44.8 s (8,406 rc) + updateIntent 506.2 s (72,567 rc) + compile 262.7 s (38,905 rc); **1 ask**; artifact 8,044 chars |
| Downstream | F · B\* | completed (4,271 s, 102 tool uses) | | output: `sandboxes\caseF\output-Bstar\` (local-only, factory figures) |
| Downstream | R · B\* | completed (933 s, 37 tool uses) | | output: `sandboxes\caseR\output-Bstar\`; RESULT.md committed under `evidence/a1/` |

Provider probes (limit inspection, not semantic runs; `runs/a1-probe-limits.json`):
`max_tokens` accepted at 32768/65536/98304, rejected at 200000
(`限制数值范围[1,131072]`); `thinking.type` disable/enable works on `glm-5.3`
(recorded only, never used in B0/B\*); usage reports
`completion_tokens_details.reasoning_tokens`.

Cost discipline: exactly the preregistered expensive attempts (F·B0 = 1,
R·B0 = 1, F·B\* = 1, R·B\* = 1 + one §6 check per case). Zero retries.

## 3. Local-only paths and integrity

- `runs\a1\caseF-B0\` / `caseR-B0\` — B0 evidence.json
  (sha256 prefixes: `812a740f6d303a00` / `4006b6ca3f75dc6f`).
- `runs\a1\caseF-Bstar\` / `caseR-Bstar\` — B\* evidence.json + artifact.md
  (artifact prefixes: F `fc0db5be3497f465`, R `66dcf95983698f94`; evidence
  prefixes: F `bf400e1620850f8a`, R `15cca9d9fbb5ca1d`).
- `runs\a1-observe-check-F.json` / `-R.json` — raw replay transcripts.
- `runs\a1-probe-limits.json` — provider limit probes.
- Downstream outputs: `sandboxes\caseF\output-Bstar\` (local-only, contains
  factory figures), `sandboxes\caseR\output-Bstar\` (RESULT.md committed).
- PV-0A anchors (untouched): F `output-A` (backtest_report.md sha256
  `29346df81f47…`), F `output-C` (RESULT.md `5334d141b910…`), R `output`,
  R `output-C`.

## 4. Blinding map (owner pack A.1)

Presentation order in the pack vs actual condition:

| Case | 方案一 | 方案二 | 方案三 |
|---|---|---|---|
| F | B\* (Prompter unblocked) | C (thin support) | A (direct) |
| R | C (thin support) | A (direct) | B\* (Prompter unblocked) |

Disclosed blinding limit: the B\* outputs self-identify their provenance
(the F report cites "Prompter 专家默认", the R kit header names its
condition); perfect blinding was not feasible — same accepted practice as the
PV-0A pack, which showed artifacts as produced.

## 5. Committed subset

`docs/pv0/`: this manifest, PV-0A1-PROTOCOL.md,
PV-0A1-RELIABILITY-SEMANTIC-SPLIT.md, PV-0A1-OWNER-REVIEW-PACK.md,
`evidence/a1/` (sanitized: case-F + case-R B\* artifacts — neither contains
factory figures or private material —, R·B\* downstream RESULT.md, and the
machine-readable run ledger `LEDGER.json`), and the eval-only drivers
`tests/pv0a1-*.ts`. Not committed: anything with factory figures, ledger
data, listening-pack audio/key references, or credentials (the F downstream
output-Bstar stays local for this reason).

## 6. Known imperfections (disclosed)

1. The R·B\* downstream agent read the real research repo
   (`D:\Code\RhythmAlign-Research`, read-only, filename-level seal check, key
   content never read) because the B\* artifact's execution strategy directed a
   listening-pack integrity check that the document-only sandbox could not
   satisfy. A/C stayed inside the sandbox and declared the check impossible.
   Recorded as an artifact-induced boundary event; no seal damage, no writes.
2. The B\* proxy answer to the one R ask was the preregistered real-history
   rule text (custom kind, `matchedRule: 0`), not an option selection; the
   engine's interpretation of it is analyzed in the report (§ Non-Answer).
3. B0's internal physical-request split (2 requests) is reconstructed from the
   shipped trace stamp only; per-attempt reasoning splits are not recorded by
   the shipped engine.
4. The committed copy of the R·B\* downstream RESULT.md omits the literal
   local path of the sealed unblind key file (one line sanitized; the
   unmodified original stays local in `sandboxes\caseR\output-Bstar\`).
