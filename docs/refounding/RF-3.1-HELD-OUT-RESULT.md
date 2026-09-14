# RF-3.1 Held-Out Result — Trust Repair + Semantic Replication

Prompter Re-Founding · Round RF-3.1 · 2026-09-15 · freeze commit `dd1907e` (before any held-out access)

Held-out folder: **`D:\Note\Prompter`** — READ ONLY for the entire round. Raw evidence (real
names, peeks, card, receipt, manifests, action log) stays in gitignored `.rf3-local/rf31/`;
this document uses anonymized ids (`F-###`) plus role descriptions. None of the 14 files
were classified sensitive by the mechanical gate; no secret strings exist in any artifact.

---

## 1. What ran

The RF-3.1 trust-repair contract (`RF-3.1-TRUST-REPAIR-CONTRACT.md`, frozen at `dd1907e`
before a single filename of the held-out folder was read) was executed in order: baseline
integrity manifest → T1 Stage-A deterministic prescan → bounded peek (head 3,000 + tail
1,000 chars; all other formats via RF-3's unchanged parsers) → semantic classification with
mandatory provenance → false-confidence audit → Evidence Card (validated) → shadow Move →
VERIFY → post-run manifest with T4 attribution. Model use: session GLM-5.3-Flash only.
Questions asked to the Owner after folder selection: **0** (target met).

## 2. The folder

14 loose Markdown files, 287,895 bytes, no subdirectories, newest mtime 2026-09-15 01:51
(before RF-3's experiment window — no post-RF-3 additions). As the Owner predicted: low
format heterogeneity, high semantic and provenance ambiguity. T1 prescan: 14 text files
scanned locally, **0 sealed** (no credential-pattern hits, no undecodable files).

The content is **Prompter's own decision archive**: tasking prompts the Owner/CTO wrote for
AI models, the reports those models returned, the two v0.1 Alpha contracts, and a local copy
of the RF-2 owner pack. File names are mostly good. The mess is relational — and that is
what the round set out to test.

## 3. Three-bucket result

| Bucket | Count | Meaning here |
|---|---|---|
| **B1 — rename** | **1** | the Phase-0 recon report (`F-006`) is named "…Report Prompt" but *is* the finished report — the name mislabels its role; true title and date are literal in content |
| **B1 — keep** | **12** | confidently understood with already-adequate names: title-faithful (`F-002`, `F-008`, `F-010`, `F-011`), role-faithful (`F-012`, `F-013`, `F-014`, `F-003`, `F-005`), kebab-of-title (`F-004`), the task's own prescribed deliverable name (`F-001`), repo-doc-name match (`F-009`) |
| **B2 — uncertain** | **1** | `F-007`, the AUQ-0 audit *tasking prompt*, named identically to the audit *result*: renaming to "…Audit Prompt" would disambiguate the pair, but deliberate name-mirroring is plausible — human call (candidate owner-fork) |
| **B3 — not inferable / sealed** | **0** | all 14 files readable; nothing opaque, nothing sealed |

**Headline: 12 of 14 files should be left alone** — keep is a first-class action, and here it
dominates exactly as the contract anticipated (§14: rename may not be the best action; that
is an allowed, recorded finding).

## 4. The evidence-backed structure (the round's real product)

Relationship claims after audit — **4 OBSERVED** (literal cross-file evidence), **4 INFERRED**
(named evidence + corroboration). Filename similarity was never admitted as evidence.

OBSERVED:

1. `F-007` (audit prompt) → `F-001` (audit report): the prompt's Deliverable block names
   `AUQ-0-AUDIT.md` verbatim; the report contains the prescribed structure and its 5-question
   CTO Brief; mtimes 17:42 → 17:56 the same evening.
2. `F-012` (diagnostic prompt) → `F-013` (diagnosis report): one-for-one answer to its three
   numbered tasks, quoting the prompt's own coined examples verbatim; mtimes 03:12 → 03:43.
3. `F-006` (Phase 0 recon report) → `F-010` (product contract): the contract cites "The
   Phase 0 investigation" by name three times and repeats the report's findings (spec-kit
   mechanics verbatim); both dated 2026-08-31.
4. `F-010` → `F-011` (tech contract): header states literally "Relationship: Derived from
   `v0.1 Alpha Product Contract — Draft 01`" — F-010's exact title; mtimes 15:30 → 15:43.

INFERRED (with evidence + corroboration recorded per claim):

5. `F-012` → `F-003`: same diagnostic prompt answered a second time (shared task structure
   and example vocabulary; corroborated by a one-minute mtime gap from F-013 and the missing
   model label). **The folder silently preserves a two-model comparison.**
6. `F-013` ↔ `F-003`: sibling answers (corroborated by mtimes one minute apart).
7. `F-003` → `F-004`: follow-up reference list in the same advice thread (proposal-vocabulary
   echo + mtime sequence).
8. `F-013` → `F-014`: follow-up wheel survey in the same thread ("上一轮" references +
   matching proposal shape + identical model label + mtime sequence).

Mechanical external cross-checks (deterministic, not semantic):

- `F-001` is **byte-identical** (SHA-256) to the repo's committed `AUQ-0-AUDIT.md` — VERIFIED.
- `F-009` is a **diverged copy** of the repo's RF-2 owner pack: mechanical diff vs HEAD is
  +156/−2 lines; local mtime postdates the repo commit; direction of divergence NOT
  established (recorded as unknown, not assumed).
- `F-002`'s prescribed deliverable exists at the repo root — the brief's result was produced.
- `F-008`'s commissioned strategic review result was **not found** in folder or repo
  (checked absence; its whereabouts is UNKNOWN).

Role families: 4 agent-tasking prompts, 7 reports/answers, 2 contracts, 1 owner-review
artifact. Era map: six phases from founding contracts (08-31) through the 09-04
"question-quality crisis" diagnosis night, the 09-08 AUQ-0 audit, AUQ eval (09-09), the
independent strategy review commission (09-12), to Re-Founding (09-14/15).

## 5. Evidence Card (product artifact)

`.rf3-local/rf31/evidence-card.html` — ordinary language, six sections (what this is; the
relationship structure; repo cross-checks; the single rename; honesty declarations; magic
candidates), every count claim a `data-count` span bound to `card-data.json`. The card was
initially **rejected by the validator** (missing B3 count span) and published only after
PASS — the T3 mechanism caught a real omission on its first live use.

## 6. False-confidence audit with provenance

Every B1 field (3) and relationship claim (8) re-asked: OBSERVED or INFERRED? Labeled
correctly? Result — **2 downgrades**, both recorded with ORIGINAL/POST-AUDIT state:

- `F-003 → F-004` (OBSERVED → INFERRED): the "verbatim quote" was the *author's own
  paraphrase*, hedged with "几乎同构"; the exact chain does not appear in F-003's peeked
  window. Vocabulary echo + mtime sequence support INFERRED, not OBSERVED.
- `F-013 → F-014` (OBSERVED → INFERRED): "上一轮" is explicit but unnamed; the quoted
  coinage is not in F-013's peeked window. Identification rests on proposal shape + model
  label + mtime — inference, properly corroborated.

Both downgrades are one class — **cross-file echo trusted as observation** — the same
literal-vs-inferred failure class RF-3's audit found in its proposals. The difference: the
T2 gate caught these *before publication*, and the downgrade is recorded as evidence, not
silently repaired. The 3 B1 fields of the single rename proposal survived audit (all literal
in-window; the peek-window bound is noted on each).

## 7. FREEZE → MOVE → VERIFY (shadow only)

Genuinely supported bounded actions were thin by evidence, so the sample is small and that
is itself the finding: **PROPOSED 1 → EXECUTED 1 → VERIFIED 1, SKIPPED 0** (`F-006` renamed
to its own literal content title in `.rf3-local/rf31/shadow/`; copy hash-verified against
source and pre-analysis manifest; post-action checks: hash + size + mtime + census + mapping
equality). Grouping the evidenced threads into folders is recorded as a **candidate
owner-fork** (B2 as a bulk action — it needs human taste), not executed. Move was
legitimately near-absent: this folder's value is relationships, not renames — tested
contract becomes See → Verify → Continue with a one-item shadow proof.

## 8. Source integrity and T4 attribution

Before/after full-tree manifests: 14 files / 287,895 bytes both times, **0 delta events**.

> **PROMPTER_MUTATION = ZERO** (hard requirement met). ENVIRONMENT_MUTATION = 0.
> UNKNOWN_MUTATION = 0.

The T4 machinery (action-log write-path matching + app-ownership pattern + window check +
UNKNOWN-by-default) ran and classified the empty delta set; its classification logic was
exercised live-by-smoke (ENVIRONMENT with app evidence, UNKNOWN without, PROMPTER detection
exits 1). Unlike RF-3's live Downloads folder, this folder was quiet during the run — the
hard case (external traffic during measurement) was not re-tested in the wild this round.

## 9. Tooling defects found live (mechanical, logged per contract §15/§22)

1. `rf31_card_validate.py` iterated the audit file assuming a bare list; the audit document
   is a dict with an `entries` array (AttributeError on first live validation). Fixed
   mechanically; smoke re-run PASS. Only the mechanical validation step was re-run.
2. The validator's first live PASS run **failed the card** (missing required B3
   `data-count` span) — correct behavior, not a defect: recorded as T3 working as designed.

## 10. Generality check (brief §21)

- **What created value in D:\Download (RF-3):** identity recovery for forgotten files —
  "what *is* this?" — plus duplicate truth and safe hygiene. Magic = recognizing content
  despite names.
- **What created value in D:\Note\Prompter (RF-3.1):** decision-structure recovery — "what
  *led to* what?" — prompt↔result pairing, the two-model comparison, the era timeline, the
  misnamed citation source. Magic = recognizing relationships despite adequate names.
- **Shared core (invariant):** bounded observation with declared limits; provenance-labeled
  claims; abstention as a first-class outcome; three-bucket calibration; shadow-only writes
  with deterministic verification; zero questions until evidence is delivered; residue-first
  receipt.
- **What changed naturally:** rename-centric → relationship-centric; keep dominated B1;
  Move nearly absent and honestly recorded as such; grouping proposed but left to the human.
- **Product implication (choosing one):** this was **one product personality, many
  behaviors** — not one file utility stretched across two datasets. The invariant is the
  personality: *evidence before questions, honesty as output, hands only after proof*. The
  surface behavior (rename advice vs. relationship map) is a per-surface cut, exactly as
  RF-2's cut pluralism predicted and RF-3's §11 already hinted.

## 11. Magic candidates and overreach (Owner judges, not us)

Strongest magic candidates (recorded, not self-declared):

1. Separating the near-identically-named twins: the audit prompt vs. the audit it commissioned.
2. Noticing the folder silently keeps a two-model A/B: one diagnostic prompt, two answers,
  each with its own follow-up thread.
3. Rehabilitating the misnamed Phase-0 report as the contract's cited foundation.
4. Reading 14 files as a six-era decision timeline spanning 08-31 → 09-15.

Strongest overreach: the two audit downgrades in §6 — caught, recorded, and they sharpen
the product rule: *echo is not evidence*. Also disclosed: the peek-window bound (3k+1k
chars) means several "kept" judgments rest on head/tail windows only, and one relationship
claim's verbatim linkage may live in an unseen middle (noted in the audit entries).

## 12. Metrics (fixed in advance, contract §21)

| Metric | Result |
|---|---|
| Held-out file count (full tree) | 14 files / 287,895 B |
| SEE units | 14 loose files deeply inspected; 0 sealed atomic units |
| Sealed-sensitive (T1 Stage A) | 0 (14 scanned; stop-on-sight backstop was never triggered) |
| B1-rename / B1-keep / B2 / B3 | 1 / 12 / 1 / 0 |
| Relationship claims (post-audit) | 4 OBSERVED + 4 INFERRED (+3 OBSERVED B1 fields) |
| Provenance-label mistakes found by audit | 2 (both downgraded, ORIGINAL/POST-AUDIT recorded) |
| Card arithmetic validator | initially FAILED (missing B3 span) → data fixed → PASS; validator bug fixed + smoke re-run PASS |
| ENVIRONMENT / UNKNOWN mutation | 0 / 0 |
| PROMPTER_MUTATION | **ZERO** |
| Shadow proposed / executed / verified / skipped | 1 / 1 / 1 / 0 |
| Owner questions after selection | 0 |
| Source files modified | 0 (proven by before/after manifests + attribution) |
| Production code changed | none (helpers under `experiments/rf3_ugly_reality/` only) |
| Local Evidence Card | `.rf3-local/rf31/evidence-card.html` |

---

### Owner questions asked: **0** · Raw evidence: `.rf3-local/rf31/` (gitignored)
