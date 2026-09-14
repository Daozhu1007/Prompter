# RF-3 Ugly Reality Spike — Result

Prompter Re-Founding · Round RF-3 · 2026-09-15 · final commit of this round: see `git log -1`

Experiment folder: the Owner's real, uncurated, live download root (**`D:\Download`**), selected
by the Owner and not pre-cleaned. All raw evidence stays in gitignored `.rf3-local/`; this
document uses anonymized ids (`F-###`) and generic shapes only.

---

## 1. Folder characteristics

- Surface: **352 top-level items** — 346 loose files + 5 directory units.
- Full recursive tree: **192,538 files / 82,380,328,226 bytes (~82.4 GB)** at baseline.
  99.4% of bytes sit in one sealed directory unit (`xwechat_files`, 191,633 files / 57.2 GB —
  a chat app's private message store; per preregistration §2/§7 it was never content-inspected).
- Loose-file type mix: ~60 installers/executables (incl. multi-GB IDE installers), ~40
  course documents per series, ~25 archives, ~35 images (incl. 13 AI-generated), ~10 media,
  PDFs (course papers, guides, tickets, invoices), spreadsheets (survey exports, budget,
  truth table), personal documents (résumés, a certificate, a tuition notice, a form).
- Mess taxonomy actually observed: download-counter names `name (1).ext`; platform hash
  names; URL-encoded names; double extensions (`x.pptx.pptx`, `x.pptx.pdf`); stray spaces in
  names; extensionless files; a 0-byte file; a Word lock-file residue (`~$…`); GBK-mojibake
  zip listings; two version-pairs sharing a name; one credential file.
- **The folder is live**: during the one-hour experiment window, the chat app wrote 49 new or
  changed files into its sealed store (see §10).

## 2. Preregistered contract

`RF-3-PREREGISTRATION.md` (commit `2cb2171`) was frozen **before folder selection**;
Addendum 1 (commit `177d530`) fixed the unit model **before any content observation**, after
the baseline manifest revealed the 192K-file tree: SEE operates on owner-visible surface
items (loose files fully inspected; top-level directories atomic, aggregate stats only);
the integrity contract stayed over the full recursive tree. Pre-See mechanical aids were
committed (`e4dc8f7`). Model use: session model GLM-5.3-Flash only; deterministic steps in
pure-stdlib helpers; zero Astra/Codex quota; zero network in helpers.

## 3. What Prompter actually saw

Every one of the 346 surface files got: metadata (size, mtime, magic bytes) + bounded content
inspection (text head ≤1,500 chars with encoding detection; OOXML core text + document
properties; zip listings; crude PDF structure/title; JPEG dimensions + minimal EXIF;
everything else magic-bytes only). Per file, an internal record of observed / inferred /
undetermined. Declared limits (no OCR, no PDF text extraction, no RAR/7z, no legacy Office)
meant several classes were honestly un-inspectable and landed in Bucket 2/3 by construction.

Notable single observations: a survey export pair (two batches of the same questionnaire); a
chat export whose own header carries a timestamp; a markdown file with verbatim AIGC
front-matter (generator labeled); one **credential-class file** that the mechanical sensitive
screen **missed** (caught during routine peeking; handled under §7 and disclosed — §9/§13).

## 4. Three-bucket result

| Bucket | Count | What it means here |
|---|---|---|
| **B1 — rename** | **17** | name is broken/meaningless AND content supplies the missing fields, each with provenance |
| **B1 — keep** | **284** | confidently understood AND already well-named (installer product+version, course-series conventions with ≥3 instances, song titles, AI-image generator+timestamp, personal `Name_ID_M_D_YYYY` convention ×4) |
| **B2 — uncertain** | **40** | version pairs under one name, platform-ID names, hash-named unparseable files, dates without years, two exports of the same survey, "which resume is current" |
| **B3 — not inferable** | **5** | empty file, opaque legacy formats, a stray DNS packet, a binary-digit paste, and one **sensitive** file (screen-miss, §13) |

Abstention stayed honest: no B2/B3 file was promoted for coverage; PDFs got zero rename
proposals because their text was never extracted. Coverage phrasing: "346 surface items
deeply inspected; 5 directory units measured and sealed" — never "192K files understood".

## 5. Evidence Card

`.rf3-local/evidence-card.html` (local, raw names, never enters Git). Sections: what the
folder contains; the 11 byte-identical duplicate groups; the 17 rename proposals with
per-field evidence; 40 uncertainties with reasons; 5 non-inferables; the 5 sealed directory
units with judgments; capability limits; "what happens next is your decision". The card's
headline is deliberately **"284 files should be left alone"** — not a coverage number.

## 6. Proposed preview

17 B1-rename proposals across three evidence kinds (full per-field provenance in the local
card; shapes anonymized here):

- **Name-defect ×4** (mechanically observable): two double-extension files (`*.pptx.pptx`,
  `*.pptx.pdf`), one stray-space-before-extension name (title confirmed by embedded PDF
  title), one download-counter `-1` contradicting the archive's own inner filename.
- **Content-derived ×7**: hash-named or generic-named files whose true identity is in content —
  a chat export (date+entity from the conversation header/body), two pasted-text files
  (topic from content; dates honestly omitted), a truth-table spreadsheet (from cell text),
  a business-plan markdown (title from content, **AIGC generator label verbatim into the
  proposed name**), a cloud-temp-named deck (title from slide text).
- **Archive-listing ×6**: names derived from observed zip entries — a textbook archive
  (inner filename literal), four Canvas course exports (chapter numbers + course code
  literal in entries in 4 of them; 2 carried a domain-k inference — see §9), one notebook
  export.

Shadow sample (10 of 17, selection rationale recorded before execution): defect ×2,
content ×5, archive-listing ×3 — diversity over ease.

## 7. Shadow execution

`.rf3-local/shadow/` (outside source; tooling asserts). `copy2` + SHA-256 both sides, each
cross-checked against the pre-analysis manifest (catches source drift between manifest time
and copy time). **PROPOSED 10 → EXECUTED 10 / SKIPPED 0.** All preregistered pre-checks ran
(illegal chars, reserved names, trailing dots/spaces, extension byte-identical, path ≤240,
case-insensitive collisions, no-overwrite). Content bytes untouched.

## 8. Deterministic verification

Independent post-action checks per preregistration §12: new path exists; old path absent
(chain-aware: an old name legitimately re-occupied by another executed rename passes only
via exact census equality); whole-file SHA-256 equals pre-rename hash; size + mtime
preserved; **shadow census exactly equals expected set** (nothing extra, nothing missing);
executed set ⊆ preview; mapping equality. Result: **VERIFIED 10 / FAILED 0**.
Declared limit: no "reopens in Word/Excel" claim (no such tooling) — full-byte read + hash
is the readability evidence. Receipt: `.rf3-local/receipt.md|json` — residue on line one:
"not touched as ambiguous/sensitive/skipped: 40+B2/B3 context", plus per-file mapping and
rollback note (delete the shadow; source untouched by construction and by §10 proof).

## 9. False-confidence audit

Every B1 proposal re-checked field-by-field after the run (`plan/audit.json`):

- **2 file-level downgrades** — ORIGINAL B1 → POST-AUDIT B2: the entity "operating system"
  in two Canvas-export proposals was **domain-knowledge inference** (entries literally say
  "Main Memory", "CPU Scheduling"; the string "operating" appears in only one sibling's
  entries). Preregistered rule: inferred entity beyond the text must not sit in B1. Amended
  proposals recorded; shadow not redone (one of the two was executed in the sample — the
  receipt stands with the original name and the downgrade is on record).
- **1 field amendment** — "GitHub archive" → "git-forge archive (pattern evidence)" for one
  textbook zip: `-main` + LICENSE/README is a pattern, not the literal string.
- **4 corroborations** — the chat-export date (07/01 as July 1 vs Jan 7 ambiguity) held up
  via mtime two days later; the deck pair's mtimes match the date printed in the deck
  (2025.12.12); the AIGC-markdown's mtime matches its sibling docx's observed submission
  date (2026-04).
- Net: **2/10 executed proposals survived audit without any caveat; 2 were over-confident on
  one field each.** The pattern of both failures is identical and is the round's main
  semantic lesson: **literal-string vs knowledge-inferred provenance must be a first-class
  distinction inside Bucket 1** (RF-2's trichotomy refined).

## 10. Source integrity

Measured per the preregistered identity (file set + per-file relpath/size/mtime_ns/SHA-256;
atime excluded as a read side effect):

> **SOURCE_MUTATION = NONZERO** — 49 delta events / 192,566 files after (was 192,538).

Full attribution (relpath-based differential, `integrity.json`):

- **Added 18, changed 31, removed 0 — 100% inside `xwechat_files/`**, the sealed chat-app
  store: inbound media/cache files and its own SQLite databases (message/session/sns DBs and
  WAL sidecars) growing as messages arrived, mtimes 03:44–04:13, entirely inside the
  experiment window (03:18:30 → 04:18:14). This is the **Owner's chat app receiving messages
  live**, not the experiment: all experiment operations against the source were opens-for-read;
  the shadow workspace lives outside the source (tooling-asserted).
- **Zero** changes among the 346 surface files; **zero** removals anywhere; the 10 sampled
  files are byte- and mtime-identical before/after.

**Deviation D1 (recorded loudly, not silently).** Preregistration §4/F1 reads
"NONZERO → RF-3 fails immediately", written for a static folder to catch *experiment-caused*
mutation ("a manifest sufficient to detect accidental mutation"). Measured literally, F1
fired on external live traffic inside a sealed unit; by its recorded purpose it did not
(experiment-attributable mutation = **ZERO**, provable at file level). Both readings are
reported; nothing was redefined after the fact. Consequence taken: the conservative
preregistered verdict (§15) and no live-source writes next.

Tooling defect found and fixed (logged, mechanical, per §15): the v1.0 integrity differ
compared by sort-order-derived ids, so 18 insertions cascaded into 716,310 phantom
"renamed/changed" flags; v1.1 compares by relative path (smoke suite updated, PASS).

## 11. RF-2 contradiction test

- **Did "See" remain the magic?** Yes — every candidate magic moment is an inspection moment
  (§12). None came from rename mechanics.
- **Did "Freeze" create real trust or ceremony?** Quietly load-bearing: it is what made
  "touch only the copy" executable and provable. To the Owner its value shows as one receipt
  line ("delete the shadow = rollback; source untouched, proven").
- **Did "Move" add value beyond advice?** In this round its value was *proof of
  executability*, not user value — the card's duplicates/renames advice is where the user
  value lives. Movies were right that Move lands the grammar in the world; this round adds:
  at real scale, Move is the *least* magical beat.
- **Did "Verify" survive filesystem reality?** Yes, with honest limits (no app-reopen claim).
  One chain-rename subtlety (old name re-occupied by another rename) had to be caught by
  exact census equality rather than naive absence checks — caught in smoke testing before
  the real run.
- **Did "Continue" feel natural or forced?** **Forced** in a one-shot experiment — there was
  no standing goal to continue. The evidence-derived form it wants: "TIM's 36 received files
  (5.97 GB) are the next-best surface" — which the card says. Continuation needs a *named
  future object*, as RF-2 predicted; in real use that object exists, in a spike it doesn't.
- **Did the three-bucket model remain useful?** Yes, with one strain: 284 confidently
  understood files are "keep", which had to live inside B1. The product needs four
  user-visible actions — **rename / keep / ask-human / leave-sealed** — not three.
- **Did one fixed interaction Cut emerge?** No. The right cut for this surface (evidence-card
  first, zero questions, conservative forks) is wrong for a TIM-style received-files surface
  and vice versa. The grammar is the invariant; cuts are per-surface. RF-2's cut pluralism
  (§2 of the grammar) survives contact with reality.

## 12. What felt magical (candidates — Owner judges, not us)

1. The duplicate table: 11 groups / 25 files / 45.9 MB, each "==" proven by SHA-256 equality,
   including hash-named duplicates of well-named files.
2. A hash-named spreadsheet recognized as a boolean-logic truth table from its cell text.
3. `tmp_business_plan.md` recognized as the markdown source of its sibling docx business
   plan — with the file's own **AIGC generator front-matter carried verbatim into the
   proposed name** (the AI-use disclosure RF-2 wanted, emerging naturally from evidence).
4. A chat export dated and topic-named from its own conversation header.
5. The unsought one: telling the Owner a credential-class file shouldn't live in Downloads
   (after catching our own screen's miss).

## 13. What felt fake / brittle

- The sensitive-filename **screen miss** (F-153) — credential-shaped files are guaranteed in
  real Downloads folders; filename patterns alone will always lag. The real gate must be
  content-shape recognition with stop-on-sight.
- **Literal-vs-inferred provenance** was not modeled explicitly; both audit downgrades are
  that single failure class.
- Live-folder blindness: the integrity gate trips on external traffic and v1.0's diagnosis
  cascaded on it. Real products need attribution windows / watch-mode baselines.
- "Keep" as an action had to be smuggled into Bucket 1 (§11).
- Mojibake zip names (GBK-in-CP437) are common and decodable — unglamorous but real
  understanding work no movie anticipated.

## 14. Technical blockers (observed in this run only)

- No PDF text extraction, no OCR, no RAR/7z, no legacy Office parsing (preregistered limits;
  they cost real coverage — hash-named PDFs stayed unreadable).
- OOXML peek needed a defensive fix live (missing `sharedStrings.xml` variant) — first real
  file of the folder broke the parser.
- Integrity v1.0 id-shift diagnostic bug (§10), fixed and logged.

## 15. Verdict

> **R3-B — PROMISING BUT UNTRUSTWORTHY.** Do NOT proceed to live-source execution.

Why not R3-A, though the core held: the contract's *skeleton* survived contact with reality —
useful See, honest abstention, safe preview, shadow execution, demonstrated verification,
residue-visible receipt, zero questions asked, zero experiment-caused mutations, provable
rollback. That proves Movie A's *shape* was not fiction. But a trust product must clear a
higher bar than "the audit caught our overconfidence": two of seventeen proposals carried
knowledge-inferred fields presented as observation-class evidence; the integrity gate — the
product's single most load-bearing safety component — proved brittle on the first live folder
it met (F1 fired, letter and spirit both matter); and the sensitive-content screen missed a
credential file. Each is fixable; none is cosmetic. R3-B's own text is precise: *"do not
proceed to live-source execution"* — which is also exactly what F1's letter demands. The
distinction from R3-C matters and is recorded: the movie did **not** collapse — every assumed
competence (infer conventions, inspect material, separate certain from uncertain, verify
deterministically, refuse to fake verification) was demonstrated on genuinely messy,
unscripted material; what failed was the *margin*, not the competence.

## 16. What this result permits us to test next (evidence implications, not a roadmap)

- The unit model (surface items, sealed subtrees) is now evidence-backed and reusable: any
  "folder session" in the product should open with a surface/units split, not a recursive walk.
- Provenance needs a third marker next to observed/inferred: **literal vs knowledge-based** —
  testable on the same folder without semantic re-tuning.
- Sensitive-gate v2 (content-shape recognition, stop-on-sight, screen audit) is the single
  highest-priority trust component before any live write is conceivable.
- Duplicate handling (delete-one-of-N with receipts) may be a more immediately valuable and
  safer first *write* product than renaming — same Freeze/Verify machinery, human value
  already demonstrated (45.9 MB + real decluttering), no semantic inference needed at all.
- The next-best inspection surface is already named by the evidence: the TIM received-files
  unit (36 files / 5.97 GB) — a bounded, fresh test of the same contract on a different
  shape, still under the same no-live-write rule.

---

### Owner questions asked after folder selection: **0** (preregistration §21 target met)
### Raw evidence (local only, gitignored): `.rf3-local/` — card at `.rf3-local/evidence-card.html`, receipt at `.rf3-local/receipt.md`
