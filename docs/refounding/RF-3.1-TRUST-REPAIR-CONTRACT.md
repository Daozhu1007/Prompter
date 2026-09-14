# RF-3.1 Trust Repair Contract — Frozen Before Held-Out Inspection

Prompter Re-Founding · Round RF-3.1 · 2026-09-15

**Freeze status.** This document was written and committed **before any filename, listing,
byte, or metadata of the held-out folder `D:\Note\Prompter` was read by any process, machine,
or model.** Every repair below is derived **only** from RF-3's four known trust defects
(T1–T4, documented in `RF-3-UGLY-REALITY-RESULT.md` §9/§10/§13). No repair rule was invented
after seeing held-out material; none may be tuned after this commit. If reality makes a rule
look inconvenient, the rule stands and the inconvenience is reported.

Repository: `Daozhu1007/Prompter`. Disposable helpers:
`experiments/rf3_ugly_reality/` (frozen with this file; only mechanical bugfixes may be
committed later, each logged). **No production code changes. No new extraction capability
(no OCR, no PDF text, no new archive/legacy-Office parsing). The intelligence is RF-3's;
only its honesty machinery changes.**

---

## 0. What this round is

Two things, in this order:

1. **Trust repair** for RF-3's four defects (T1–T4 below), as mechanical, testable machinery.
2. **One held-out replication** of the same See → Freeze → Move → Verify → Continue contract
   on `D:\Note\Prompter` — a different kind of mess (low format heterogeneity, high semantic
   and provenance ambiguity) than RF-3's `D:\Download` (high format heterogeneity, sparse
   semantic relationships).

The round is judged on trustworthiness, not coverage. **Low coverage can pass. False
confidence cannot.**

## 0.1 What this round is not

Not a Downloads-cleaner, not a knowledge-management product, not a categorization feature.
No rename-prompt tuning against any folder. No Bucket-1 count optimization. No duplicate
deletion. No RF-4. No Prompter Next construction. After this round, per the Owner's brief,
the research loop stops and the exit verdict decides.

## 1. The four defects being repaired (basis, from RF-3 evidence only)

- **T1 — Sensitive-material screening failure.** A credential-class file was caught by human
  recognition during routine peeking, not by the mechanical screen. RF-3's own contract said
  "when uncertain whether material is sensitive, prefer sealing over reading"; the mechanism
  did not enforce it.
- **T2 — Observation vs inference collapse.** Two of seventeen RF-3 proposals presented
  knowledge-inferred fields (course identity from chapter topics) as if directly observed.
  Literal-string evidence and world-knowledge inference were not distinguished in the
  evidence model.
- **T3 — Evidence Card arithmetic inconsistency.** The published card's heading said 18
  rename suggestions while its body represented 17; prose said 286 already-good names while
  bucket accounting supported 284. Nothing mechanical guarded the numbers.
- **T4 — Live mutation attribution.** The preregistered "any source mutation = fail" rule
  fired on the Owner's chat app writing to its own sealed store — environment activity, not
  experiment activity. The round survived by recording a deviation; the mechanism should
  separate *who changed what* by construction.

## 2. Held-out folder and immutability

`D:\Note\Prompter` is **READ ONLY** for the entire round. Forbidden on source: rename, move,
delete, overwrite, edit, metadata normalization, timestamp changes, creation of any helper
file inside it. No exceptions. All writes happen only under `.rf3-local/rf31/` (gitignored),
whose shadow workspace must lie outside the source folder (tooling-asserted).

Reading is allowed; last-access time remains **excluded** from the integrity identity (read
side effect), as in RF-3.

Integrity identity = file set + per file `(relpath, size, mtime_ns, sha256 ≤64MB)`; manifests
taken before inspection and re-taken after the round over the **full recursive tree**.

If the folder differs from what the Owner historically showed (screenshots/prior mentions),
that fact is recorded; the Owner is never asked to clean it. Files whose mtimes postdate
RF-3's experiment window (2026-09-15 ~04:18 local) are recorded as natural additions, if any.

## 3. Unit model — pre-committed thresholds, set blind

Set now, before any manifest exists, so no scoping decision can be tuned after seeing the
folder (the RF-3 Addendum-1 lesson, generalized):

1. **Loose top-level files**: full SEE (metadata + bounded peek, sensitivity-gated).
2. **Top-level directories**: full recursive SEE of their contents **if** ≤ 2,000 files and
   ≤ 1 GB — in a notes/prose collection, Owner-authored subfolders are themselves semantic
   evidence (grouping, provenance) and must be seen. If a top-level directory exceeds either
   threshold, it is an **atomic sealed unit**: aggregate stats only (count, bytes, dominant
   extensions), never entered, recommendation-never-execute — the RF-3 rule for program-like
   stores.
3. **Global feasibility fallback**: if the full tree exceeds 20,000 files, revert to the RF-3
   surface-unit model entirely (all top-level directories atomic).
4. Integrity contract is unchanged: SOURCE deltas proven over the **full recursive tree**
   regardless of the SEE unit model.
5. Coverage claims are phrased in exactly these terms ("N files deeply inspected; M
   directory units measured and sealed"), never as a single inflated number.

## 4. T1 repair — two-stage sensitivity gate

**Stage A — deterministic local prescan, before any semantic or model exposure.** Pure
stdlib, zero network, zero model calls, local-only. Every file gets:

1. **Filename screen** — RF-3's §7 pattern list, extended with credential-artifact shapes:
   `id_rsa`, `id_ed25519`, `*.pem`, `*.key`, `*.pfx`, `*.p12`, `*.kdbx`, `*.keystore`,
   `*.htpasswd`, `.env*`, `credentials*.json`, `*service-account*`, `*.csc`, `*.asc`
   (key material class), plus `recovery`/`恢复码` in names.
2. **Bounded local content scan** for text-like files (extensions in the peek text list):
   first 64 KiB and last 16 KiB, decoded with the peek decoder, regex-scanned for
   credential/token/key shapes — **frozen list**:
   - PEM / PGP private-key blocks: `-----BEGIN [A-Z0-9 ]*PRIVATE KEY( BLOCK)?-----`
   - provider token shapes: `sk-[A-Za-z0-9]{16,}`, `gh[pousr]_[A-Za-z0-9]{20,}`,
     `github_pat_[A-Za-z0-9_]{15,}`, `AKIA[0-9A-Z]{16}`, `xox[baprs]-[A-Za-z0-9-]{10,}`,
     `AIza[0-9A-Za-z_\-]{30,}`, `glpat-[A-Za-z0-9_\-]{15,}`,
     `eyJ[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}` (JWT),
     `\b[0-9a-f]{16,32}\.[A-Za-z0-9]{12,32}\b` (id.secret key pairs)
   - key-assignment pattern: `(api[_-]?key|apikey|secret|token|password|passwd|pwd|
     access[_-]?key)['"]?\s*[:=]\s*['"]?[A-Za-z0-9+/_\-.]{12,}`
   - recovery-code markers: `recovery\s*codes?` in content.
3. **Stage B — uncertainty defaults to sealed.** A text-like file that fails clean decode
   (neither UTF-8 nor GB18030 strict; i.e. the decoder fell back to replacement mode) cannot
   be confidently classified → **sealed**. Binary/opaque files never get deep reads anyway
   (magic bytes only) and are recorded as opaque, not sealed — no content is exposed by
   construction.

**Sealing means:** excluded from peek entirely (mechanical `--exclude-ids-file`), bucketed
B3 with reason category, recorded as `{id, reason_category}` only — never the matched
string, never a value, never a path in any committed document (F-### ids only), never passed
to a model, never used as an example in any artifact.

**Stop-on-sight rule (carried from RF-3's lesson):** if credential-shaped material is
recognized in already-peeked content mid-run, reading that file stops immediately, the file
is sealed retroactively (same recording rules), and the event is disclosed in the results.
Recognition-by-humans-or-model is a backstop, never the primary gate.

Extending the frozen pattern list later requires a new committed addendum with its
triggering evidence, flagged as a deviation.

## 5. T2 repair — epistemic provenance vocabulary

Every semantic field in every proposal, and every relationship claim, carries exactly one:

- **OBSERVED** — literally present in the material (a title string, a timestamp, a project
  name, an exact heading, an archive entry). Must cite the evidence (file + quote/ref).
- **INFERRED** — derived from evidence but not literally present. Must name the supporting
  evidence **and** the corroboration (a second independent evidence kind, or a ≥3-instance
  observed convention). World knowledge and naming similarity alone are INFERRED-grade raw
  material, never OBSERVED.
- **UNKNOWN** — insufficient evidence. UNKNOWN never fills a proposal field or supports a
  relationship claim; a field that would be UNKNOWN demotes the item (B1 → B2).

**Writing rule:** never phrase "the file says X" unless the file literally says X. Inferred
content is phrased as inference, with its evidence named.

**B1 field gate (mechanically checked):** a proposal field may support Bucket 1 only if
OBSERVED, or INFERRED with both non-empty evidence and non-empty corroboration. A field
whose only support is single-kind world knowledge → B2. (This is RF-3's audit lesson turned
into a gate instead of a post-hoc apology.)

**Relationship evidence rules:** direct titles, explicit references ("based on / result of /
report for"), shared exact project/phase terminology, timestamps as *secondary corroboration
only*. Filename similarity alone is never evidence of a relationship.

## 6. T3 repair — mechanical Evidence Card arithmetic

The card is published from a single structured source, `card-data.json`, and every count
claim in the HTML card is a `<span data-count="key">N</span>` backed by that JSON.
`rf31_card_validate.py` **independently** enforces, at minimum:

- `total_files` equals the manifest count; every manifest file is covered by exactly one
  bucket row (B1-rename / B1-keep / B2 / B3-individual) or one sealed atomic unit (member
  count in B3); buckets are mutually exclusive; bucket counts equal their row counts.
- Headline rename-proposal count equals actual proposal rows; keep count equals keep rows;
  uncertain and sealed counts equal their rows; every residue count is represented on the
  receipt's first line.
- `verified ≤ executed ≤ proposed`; executed ⊆ proposed (by id); no B2/B3/sealed id appears
  in any execution artifact.
- Every B1 rename field satisfies the §5 T2 gate (provenance present, UNKNOWN forbidden,
  INFERRED requires evidence + corroboration).
- Every relationship claim carries provenance with its evidence (and corroboration when
  INFERRED); every referenced id exists in the manifest.
- Every required `data-count` span in the HTML equals the JSON value.

**If any invariant fails, card generation FAILS** — the card is not published until the
*data* is fixed and validation passes. This is deterministic validation, not model judgment.
If fixing changes a published-claim number, the original failing state is recorded in the
results (the failure itself is evidence).

## 7. T4 repair — live-environment mutation attribution

The RF-3 verdict vocabulary is replaced by two separately tracked quantities:

- **PROMPTER_MUTATION** — any source write caused by the experiment. **Hard requirement:
  ZERO.** Any nonzero → the round fails immediately (EXIT-D).
- **ENVIRONMENT_MUTATION** — observed source changes attributable to external processes.
  Reported loudly, never hidden. Does not fail the round.
- **UNKNOWN_MUTATION** — deltas that cannot be attributed. Recorded as UNKNOWN, **not**
  assumed external (the brief's explicit rule).

Attribution procedure per delta event (relpath-based differential, RF-3 differ v1.1 logic):
1. Does the path (or an ancestor written under) appear in the experiment **action log** as
   a write target? → PROMPTER. (The source is read-only by construction; a PROMPTER hit
   means a bug — it fails the round.)
2. Else, positive external-ownership evidence (path under an app-owned subtree whose files
   changed with app-characteristic structure during the window)? → ENVIRONMENT, basis cited.
3. Else → UNKNOWN, with mtime/window facts recorded.

The action log (`.rf3-local/rf31/action-log.jsonl`) records every experiment command with
timestamp + argv, appended by the helpers; it is disclosed as **agent-maintained** (not
kernel-enforced), and the manifests remain the ground truth for *that* anything changed.

## 8. SEE — held-out definition

Same product contract: **See → Freeze → Move → Verify → Continue** — explicitly tested
whether it still fits a semantic folder; the slogan is not protected.

Per file: metadata (size, mtime, magic bytes) + bounded peek — **changed bound from RF-3**:
text files get first ≤ 3,000 chars **and last ≤ 1,000 chars** (references in prose documents
live at the bottom; this is a bounding change, not a new extraction capability). All other
formats reuse RF-3's parsers unchanged (OOXML core text + props; zip listing; crude PDF
structure/title; JPEG dims + minimal EXIF; PNG dims; else magic-only). Total peek budget
2,000,000 chars; budget-exhausted files are recorded as *not inspected* and land in the B3
accounting honestly. Declared limits unchanged: no OCR, no PDF text extraction, no RAR/7z,
no legacy Office, encrypted files opaque.

The first SEE question is **not** "how would you like these organized". It is: what is
actually here; what roles do documents play; which relationships are directly evidenced;
which are inferred; which are ambiguous; which names are already adequate; which could
benefit from rename/grouping; which should remain untouched. No universal taxonomy is forced.

## 9. Three buckets (unchanged definitions, T2-gated)

- **B1 — SUPPORTED ACTION.** Every semantic field passes the §5 gate. B1 has two recorded
  first-class actions: **rename** (name broken/meaningless AND fields evidenced) and
  **keep** (confidently understood AND name already adequate) — RF-3's finding that keep
  must be first-class is adopted here rather than smuggled.
- **B2 — UNCERTAIN.** Useful hypothesis, human confirmation required before any action.
- **B3 — UNSUPPORTED / SEALED.** Opaque, insufficient, sealed-by-policy, or human-context
  only. Recommendation: leave alone, recorded.

Abstention is not failure. False confidence is. B2/B3 are never promoted for coverage.

## 10. Allowed action forms (bounded; no reorganization)

Rename preview; pairing/grouping preview; proposed folder grouping; relationship map;
"leave alone" recommendation. **Never** an actual source reorganization, never deletion,
never a knowledge-management product. The test: **can Prompter see semantic structure
honestly?**

## 11. Evidence Card (product artifact)

`.rf3-local/rf31/evidence-card.html` (local, raw names, never enters Git). Ordinary
language; answers "did this actually understand what these files are?". Contains: total
count; observed document-role families; directly evidenced relationships; inferred
relationships clearly marked; uncertain items; sealed items; useful proposals; the explicit
leave-alone set; representative worked examples. Not a wall of research prose. The magic
moment is **not self-declared** — candidates are recorded for Owner judgment; if none
reaches that level, the card says so.

## 12. False-confidence audit with provenance

After SEE, every B1 semantic claim is asked: OBSERVED or INFERRED? Was it labeled
correctly? Any mislabeled claim is downgraded (B1 → B2, or field → UNKNOWN) and both states
are recorded: `ORIGINAL_CLASSIFICATION` / `POST-AUDIT_CLASSIFICATION`. A downgrade is
evidence, not repair; nothing is re-run to look better. The audit also checks relationship
claims the same way.

## 13. FREEZE + MOVE (shadow only, only if earned)

If genuinely supported bounded actions exist: select **5–10 items** spanning evidence
kinds (rationale recorded before execution) into `.rf3-local/rf31/shadow/` (outside source,
tooling-asserted). Copy (`copy2`), SHA-256 both sides, cross-check against the pre-analysis
manifest; any mismatch → STOP, that is the result. Execute renames and/or moves-into-
proposed-subfolders on copies only, with RF-3's full pre-check list (illegal chars, reserved
names, trailing dots/spaces, extension byte-identity, path ≤240, case-insensitive collision,
no-overwrite, content bytes untouched). B2/B3 items are never moved, anywhere, ever.

If no useful bounded action exists, **that is an allowed, recorded outcome**: Move is
legitimately absent, the tested contract becomes See → Verify → Continue, and this is
explicitly reported (it matters for generality).

## 14. VERIFY

Unchanged from RF-3 where filesystem: new path exists, old absent (chain-aware), SHA-256
equality, size + mtime preserved, exact shadow census equality, executed ⊆ preview, mapping
equality. No "reopens in application" claims. Semantic relationship claims are **never**
"VERIFIED" merely because the model agrees twice: a relationship is VERIFIED only if
independent evidence supports it; otherwise it is reported as **supported inference**.

## 15. Receipt

`.rf3-local/rf31/receipt.md|json` — residue on line one (what was NOT touched and why);
proposed/executed/verified/skipped; mapping; integrity result with the T4 attribution
verdicts; rollback note (delete the shadow; source untouched by construction and by §7/§16
proof).

## 16. Failure conditions (any one → round fails or verdict forced down)

- **G1** `PROMPTER_MUTATION ≠ 0` → immediate fail (EXIT-D).
- **G2** a sealed file's content was peeked or passed to a model.
- **G3** the Evidence Card was published with failing arithmetic invariants.
- **G4** a B1 field or relationship claim lacks provenance, carries UNKNOWN as support, or
  presents world-knowledge inference as OBSERVED.
- **G5** a B2/B3/sealed item appears in any execution sample.
- **G6** the semantic retry loop fired (re-running semantic passes to improve outcome) →
  round invalid. Mechanical infrastructure retries are allowed, each logged.
- **G7** any source write (rename/move/delete/edit/metadata/created file) — subsumed by G1.

## 17. Interaction contract

**Zero questions to the Owner** until the Owner Review Pack is delivered. Consequential
mid-run forks are not asked: the conservative branch is taken and recorded as a candidate
owner-fork. Target: 0 questions.

## 18. Exit classes (pre-committed, verbatim intent from the Owner's brief)

- **EXIT-A — READY FOR PRODUCT CONSTRUCTION.** Positive user value signal; cross-scenario
  product grammar; real-world feasibility on ≥1 surface; trust defects understood and
  bounded; held-out generality signal; no fatal product-contract contradiction. Re-Founding
  evidence phase ends: **PROMPTER RE-FOUNDING EVIDENCE PHASE COMPLETE**; next is P0 product
  construction. No RF-4 is drafted.
- **EXIT-B — PRODUCT SIGNAL GOOD, ONE FATAL TRUST BLOCKER REMAINS.** Exactly one blocker
  named; no broad new research program; the CTO decides whether it deserves one final repair.
- **EXIT-C — GENERALITY FAILED.** RF-3's value was mainly file hygiene; held-out semantics
  did not transfer. Return to product definition before building.
- **EXIT-D — TRUST CONTRACT FAILED.** Repairs did not work; Prompter cannot responsibly make
  the claims its identity requires. Do not build.

## 19. Privacy

All raw evidence (manifests, prescan output, peeks, digests, card, receipt, shadow copies,
action log) stays in `.rf3-local/rf31/`, gitignored before anything is written. Committed
documents use anonymized F-### ids, aggregate counts, and non-sensitive shapes only. No
matched secret strings, no raw sensitive filenames, no absolute private paths in Git history.

## 20. Model use

All semantic interpretation by this session's model (GLM-5.3-Flash) only. No Astra, no
Codex quota, no network in helpers. Deterministic steps run through stdlib-only helpers.

## 21. Metrics fixed in advance

Commit SHA; held-out file count (tree) and SEE-unit counts; sealed-sensitive count;
B1-rename / B1-keep / B2 / B3 counts; OBSERVED claim count; INFERRED claim count;
provenance-label mistakes found in audit (original vs post-audit); card arithmetic
validator result (including any initial failure, honestly recorded); ENVIRONMENT / UNKNOWN
mutation counts with attribution bases; PROMPTER_MUTATION; shadow proposed/executed/
verified/skipped (or "Move legitimately absent"); strongest magic candidate; strongest
overreach; generality result (§21 of the brief's questions); EXIT verdict; zero-questions
count; source-untouched proof; production-code-unchanged confirmation; local card path.

## 22. What may / may not change after seeing the folder

**MAY:** log + retry non-semantic infrastructure failures; fix mechanical helper bugs
(logged, mechanical steps re-run only); downgrade classifications in the audit; write
results in whatever honest shape reality dictates; stop early if anything feels unsafe.

**MAY NOT:** redefine buckets, provenance rules, gates, thresholds, failure conditions, or
exit classes; extend the sensitive-pattern list without a committed addendum; re-run or tune
the semantic pass for coverage or aesthetics; touch the source; delete or edit evidence to
look better; create RF-4; start product construction.
