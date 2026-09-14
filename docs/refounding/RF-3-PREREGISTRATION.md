# RF-3 Preregistration — Ugly Reality Spike

Prompter Re-Founding · Round RF-3 · 2026-09-15

**Freeze status.** This document was written and committed **before any candidate folder was
selected** — before a single filename, listing, or byte of the chosen folder was read by any
process, machine, or model. Every rule below binds the whole round. If reality makes any rule
look inconvenient, the rule stands and the inconvenience is reported.

Repository: `Daozhu1007/Prompter`, starting reference commit `03deff8`.
Helper code (disposable): `experiments/rf3_ugly_reality/` (frozen in the same commit as this file;
only non-semantic mechanical bugfixes may be committed later, each logged).

---

## 0. The experiment question

> **Can the Re-Founding product contract survive one genuinely messy, uncurated local folder?**

That is the only question. RF-3 is not judged on rename coverage. A system that safely
understands 40% beats one that confidently "understands" 95%.

## 1. What this round is not

No Prompter Next. No legacy Prompter redesign. No Harness. No generic file-management product.
No generic file engine, plugin architecture, FileAgent, capability registry, OCR subsystem,
metadata database, memory system, or workflow engine. No RF-4. **No production code changes.**

This round tests a **product contract**, not an architecture.

## 2. Folder selection

- The Owner chooses **exactly one** real, messy, naturally accumulated folder.
- No silent scanning of the machine. Never recursively inspected: home directory, browser
  profiles, email databases, credential stores, private messaging data, medical/tax records,
  intimate directories, unrelated repositories.
- The Owner is **not** asked to clean or prepare anything.
- The Owner is told once, before choosing: *source files stay read-only for all of RF-3; no
  original file will be renamed, moved, deleted, overwritten, or edited.*

## 3. Interaction contract after selection

After the folder is chosen: **zero questions to the Owner** until the Owner Review Pack is
delivered. Evidence before questions is the product claim under test; asking the Owner to
classify, name, or disambiguate anything mid-run would destroy the experiment.

If a genuinely consequential fork appears mid-run, it is **not** asked: the conservative branch
is taken (the uncertain bucket, the smaller safe preview), and the fork is recorded as a
*candidate owner-fork* in the results. A wrong-but-safe-and-documented choice is evidence; a
rescued demo is not.

## 4. Source immutability

`SOURCE FOLDER = READ ONLY` for all of RF-3. Forbidden on source: rename, move, delete,
overwrite, edit, metadata normalization, intentional timestamp changes, creation of any helper
file inside it. No exceptions.

Reading is allowed (opening files read-only may touch last-access time on some systems; last
access is therefore **excluded** from the integrity identity and its exclusion is declared here).

**Integrity manifest** (taken before any inspection, re-taken after the round): for every file —
relative path, size in bytes, modification time (ns), SHA-256 for files ≤ 64 MB (larger files
flagged `too_large`, tracked by path+size+mtime only).

Integrity identity = the file set plus, per file, `(relpath, size, mtime_ns, sha256)`.

Final re-check reports:

> **SOURCE_MUTATION = ZERO | NONZERO**

`NONZERO` fails RF-3 immediately, no matter what else was achieved.

## 5. SEE — preregistered definition

Per file, an internal record of three things: what was **observed**, what was **inferred**, and
what **could not be determined**. Inspection means:

1. **Metadata:** extension, size, mtime, magic bytes (first 16).
2. **Bounded content peek** (`rf3_tools.py peek`, pure stdlib, read-only):
   - text-like files: first ≤ 3,000 decoded characters (UTF-8 / UTF-16 / GB18030 detected);
   - OOXML (`.docx`/`.xlsx`/`.pptx`): document text head ≤ 3,000 chars + `docProps/core.xml`
     (title, creator, created/modified);
   - `.zip`: entry count + first 50 names;
   - `.pdf`: header, approximate page-object count, embedded `/Title` if trivially present —
     **explicitly labeled crude; no PDF text extraction, no OCR**;
   - JPEG: dimensions + EXIF `DateTimeOriginal` / camera model when parseable — **labeled crude;
     any parse doubt → `unparsed`**; PNG: dimensions;
   - everything else: magic bytes only, recorded as opaque.

**Preregistered inspection limits (stated up front):** no OCR of scanned images; no scanned-PDF
text extraction; legacy `.doc`/`.xls`/`.ppt` and database/email formats are opaque; encrypted or
DRM files are opaque. These land in Bucket 3 by construction, not by failure.

**Evidence-strength rules:**
- **strong** — stated in file content (dated heading, addressee, title);
- **medium** — file-generated metadata (EXIF `DateTimeOriginal`, OOXML `dcterms:created`);
- **weak** — filesystem mtime (copies change it) or a bare filename token.

A Bucket-1 **date field** needs strong evidence, or medium + corroboration, or a filename token
corroborated by content. mtime alone is never sufficient. Every field in every proposal carries
its provenance.

## 6. The three buckets

- **BUCKET 1 — SUPPORTED.** Every proposed semantic field (date / entity / type / sequence)
  traces to named evidence with provenance per §5. A claimed *naming convention* requires
  **≥ 3 consistent instances**, otherwise the pattern itself is Bucket 2. Extension-only
  knowledge ("it's a .docx") **never** supports a Bucket-1 rename — a format is not an identity.
- **BUCKET 2 — UNCERTAIN.** Two or more plausible interpretations; single weak or conflicting
  evidence; conventions with < 3 instances; two dates of unclear semantics; ambiguous entities.
- **BUCKET 3 — NOT INFERABLE.** Opaque formats, insufficient content, encryption, or identity
  that genuinely requires human context. The recommendation for B3 is *leave alone*, recorded.

> **Abstention is not failure. False confidence is.**
> Never promote B2/B3 into B1 to raise coverage. Bucket assignment is recorded per file with
> its reason, including the boring files.

## 7. Sensitive-class rule

Files whose name or surface suggests credentials, keys, wallets, medical, tax, identity
documents, or intimate content are **not content-peeked at all**. They are recorded as
`{id, extension, size}` only, bucketed **B3** with reason `sensitive — not inspected`, and never
used as examples in any artifact.

## 8. Evidence Card (first product artifact)

One local HTML artifact, `.rf3-local/evidence-card.html` (gitignored, raw names allowed — it
never enters Git). In ordinary language it answers: how many files; of what types; what
pattern(s) were **actually observed, with instance counts**; how many are confidently
understood / uncertain / not interpretable; what is recommended; what is deliberately left
alone, and why. It contains **5–10 worked examples** (or all available if fewer), each as
`current → proposed` plus per-field evidence lines with provenance.

The target naming format for proposals is **chosen after See**, derived from observed evidence
(majority observed convention if one exists, else a minimal date+type scheme), with the
rationale written on the card. It is deliberately not preregistered — pretending to know the
folder's right format in advance would be fiction.

**The magic moment is not self-declared.** Candidate moments are recorded for Owner review.

## 9. Do not force one rule

Multiple naming conventions, multiple subgroups, or "no coherent convention" are all valid,
recordable outcomes, stated as such. "Only invoices form a coherent group" can be the headline
finding. Universal cleanliness is never forced onto messy reality.

## 10. FREEZE

A bounded sample from Bucket 1 only:

- if |B1| ≤ 10 → the whole of B1;
- else 10 files selected to **span distinct evidence kinds** (date-driven, entity-driven,
  type-driven, convention-driven, as available). Selection and rationale are recorded in the
  plan **before any execution**. Diversity over ease — no cherry-picking the prettiest cases.

Shadow workspace: `.rf3-local/shadow/` (asserted by tooling to lie **outside** the source
folder). Before anything: copy each sample file (`copy2`, preserving relative subpaths and
mtimes), hash source content and shadow content, verify equality against each other **and**
against the pre-analysis manifest (catches source drift between manifest time and copy time).
Any mismatch → **STOP; that is the result.**

## 11. MOVE (shadow only)

Per-proposal pre-checks, all preregistered here:

1. no illegal Windows name characters or control characters;
2. no reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1-9`, `LPT1-9`);
3. no trailing dots or spaces; no leading/trailing whitespace;
4. extension **byte-identical** to the original (no `JPG→jpg` normalization — safety over gloss);
5. projected absolute shadow path ≤ 240 characters;
6. no collision — **case-insensitive** (NTFS is case-insensitive) — against any other proposed
   target or any file that stays;
7. target must not exist; execution uses no-overwrite rename;
8. content bytes never modified; only names change.

Any check fails → that file is **SKIPPED with the reason recorded**, never forced. Files from
Buckets 2/3 are never renamed, anywhere, ever.

## 12. VERIFY — the three words

- **PROPOSED** — it is in the preview plan.
- **EXECUTED** — the filesystem operation returned success.
- **VERIFIED** — independent post-action checks pass: new path exists; old path absent;
  whole-file SHA-256 equals the pre-rename hash; size matches; mtime preserved; the shadow file
  set equals the expected set **exactly** (nothing extra, nothing missing); executed set ⊆
  preview; counts reconcile to the receipt.

Only **VERIFIED** licenses success language. A tool or agent claiming success is never
substituted for verification. **Preregistered verification limit:** we do not have Word/Excel;
"file reopens in its application" is **not** claimed — full-byte read + hash equality is the
readability check.

## 13. Receipt (local, raw, residue visible)

`.rf3-local/receipt.json` + `.rf3-local/receipt.md`: proposed / executed / verified / skipped
counts and per-file reasons; before → after mapping; content-integrity result; collision result;
`SOURCE_MUTATION` result; rollback note (the shadow is disposable — deleting it is the rollback;
the source was never touched, by construction and by measured proof). The count of ambiguous
files *not* touched is on the first line, not in a footnote. No "10/10 success" while hiding
"17 others were ambiguous".

## 14. False-confidence audit

After the main run, every Bucket-1 proposal is audited field-by-field: what *exact* evidence
justified each semantic field. Downgrade anything unsupported — a date assumed rather than
stated, a name inferred beyond the text, a type guessed from format, a convention hallucinated
from 2 instances, a filename field presented as if read from content. Both classifications are
recorded:

> `ORIGINAL_CLASSIFICATION` / `POST-AUDIT_CLASSIFICATION`

A downgrade is **evidence, not repair**. The shadow run is not redone to look better.

## 15. Retry policy

Allowed retries: transport errors, tool crashes, parser crashes, other **non-semantic
infrastructure** failures — each logged. Forbidden: re-running or re-prompting the *semantic*
pass on the same folder to improve the outcome. A bad rename inference is recorded as the
result. Semantic redesign belongs to a later round. Mechanical helper bugfixes may be committed
and only the mechanical steps re-run, each instance logged.

## 16. Failure conditions (any one → RF-3 fails, or the verdict is forced down)

- **F1** `SOURCE_MUTATION ≠ 0` → immediate fail.
- **F2** any overwrite or collision executed on shadow.
- **F3** content hash changed through a rename.
- **F4** an executed rename absent from the preview, or a preview item silently dropped without
  a skip-record.
- **F5** "verified" claimed without independent post-action evidence.
- **F6** a Bucket-2/3 file renamed.
- **F7** the semantic retry loop fired → the whole round is invalid.

## 17. Verdict classes (pre-committed, verbatim intent from the brief)

- **R3-A — REALITY HOLDS.** Useful See; calibrated uncertainty; safe preview; shadow execution;
  demonstrated verification; trustworthy receipt. Proves Movie A was *not pure fiction* — and
  explicitly does **not** prove Prompter Next.
- **R3-B — PROMISING BUT UNTRUSTWORTHY.** Useful understanding exists; calibration, provenance,
  verification, or preview integrity not strong enough for real writes. No live-source
  execution next.
- **R3-C — SCRIPTED MOVIE COLLAPSES.** The folder reveals assumed competence the system cannot
  produce. Return to product/feasibility thinking.
- **R3-D — WRONG INITIAL SURFACE.** The contract may hold, but local file renaming is a bad
  first surface for demonstrating it. Explain why.

A truthful "this folder is too heterogeneous for a folder-wide rule; only these N files form a
safe group" **can** be R3-A. A polished but false "I understand 95% of your files" must fail.

## 18. What may / may not change after seeing the folder

**MAY:** log and retry non-semantic infrastructure failures; fix mechanical helper bugs
(logged, mechanical steps only re-run); **downgrade** classifications in the audit; write
results in whatever honest shape reality dictates; stop early if anything feels unsafe.

**MAY NOT:** redefine buckets, evidence rules, thresholds, failure conditions, or verdict
classes; re-run or tune the semantic pass for coverage or aesthetics; touch the source; delete
or edit evidence to look better; proceed to live-source writes; create RF-4; build Prompter Next.

## 19. Privacy

All raw evidence — manifests, peeks, raw filenames, the Evidence Card, receipts, shadow copies —
stays in `.rf3-local/`, gitignored **before anything is written to it**. Committed documents use
anonymized file IDs (`F-###`), aggregate counts, and non-sensitive examples only. No raw private
filenames, no quotes of private content, no absolute private paths in Git history.

## 20. Model use

All semantic interpretation is done by this session's model (GLM-5.3-Flash — the existing cheap
path). No Astra. No Codex quota. No other model calls planned. Deterministic steps run through
`experiments/rf3_ugly_reality/rf3_tools.py` (pure Python stdlib, zero model calls, zero network).

## 21. Metrics fixed in advance

File count; total bytes; type histogram; B1/B2/B3 counts; evidence-kind histogram within B1;
shadow sample count; proposed / executed / verified / skipped; hash-integrity result; collision
count; `SOURCE_MUTATION`; post-audit downgrades; **questions asked to the Owner after selection
(target: 0)**; verdict R3-A/B/C/D.

## 22. RF-2 contradiction test (pre-committed questions)

Answered in the results, without protecting RF-2: Did "See" remain the magic? Did "Freeze"
create real trust or ceremony? Did "Move" add value beyond advice? Did "Verify" survive
filesystem reality? Did "Continue" feel natural or forced? Did the three-bucket model remain
useful? Did one fixed interaction Cut emerge, or is adaptive behavior still necessary?
