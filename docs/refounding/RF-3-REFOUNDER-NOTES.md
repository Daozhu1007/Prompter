# RF-3 Refounder Notes

What the round felt like from inside, written after the run and before the verdict was
finalized in my own head. Anonymized F-### ids only; raw names live in the local card.

## 1. The first surprise was the size, not the mess

The Owner said "351 items." The tree held **192,538 files / 82.4 GB**. Every prior RF-2 movie
quietly assumed a folder of loose files. Reality's real shape: a **thin messy surface (346
loose files) sitting on five giant sealed boxes** — 99.4% of the bytes being a chat app's
private data store. Addendum 1 (unit model) was committed before a single filename was read,
and it is the round's first product finding: **the unit of "a folder" for an ordinary person
is the surface item, not the file.** Movie A's folder of 126 vouchers was already this shape;
we just hadn't noticed that "the folder" meant the voucher surface, not its innards.

## 2. Most of the folder does not want to be renamed

284 of 346 surface files are **B1-keep**: installers whose names already carry product+version,
course series with intact conventions, song charts named by title, AI-images named by
generator+timestamp. The honest headline of the Evidence Card is *"...and 284 files should be
left alone"* — not a coverage number. This validates (and slightly amends) RF-2: the product's
first deliverable is not "I can rename your files," it is **"I know which 17 are worth renaming,
which 25 are exact duplicates, and why the other 304 should not be touched."** Refusal and
keep are first-class outputs, exactly as the grammar's "sometimes refusal" predicted — but at
larger scale than any movie showed.

## 3. The magic that survived is exactly the See

Every candidate magic moment is an inspection moment: byte-identical duplicate groups proven
by hash; a hash-named xlsx recognized as a boolean truth table from its shared strings; a
`tmp_*.md` recognized as the AIGC-front-mattered markdown source of a sibling docx's business
plan; a chat export's date read from its own conversation header. Zero magic moments come from
the rename mechanics. **"It actually looked at the thing" is the product. The rename is the
receipt.**

## 4. The audit found real overconfidence — in a predictable place

The two file-level downgrades (F-087, F-089) are the same failure: **domain-knowledge
inference dressed as observation**. The zip entries said "Main Memory," "Virtual Memory,"
"CPU Scheduling"; I wrote "操作系统" because those topics are canonically OS topics. Per the
preregistered evidence rules, that's a Bucket-2 move. The lesson for the product grammar:
**provenance must distinguish literal-string evidence from knowledge-based inference as a
first-class field** — "observed: 'Operating-System Structures'" vs "inferred: OS course."
RF-2's trichotomy needs this refinement inside Bucket 1 itself, or the product will keep
making this exact class of confident-ish error.

One date held up only after corroboration (conversation header 07/01/2026 vs file mtime two
days later — the MM/DD vs DD/MM ambiguity is real in Chinese-context exports). The product
should treat **any ambiguous-format date as uncertain until corroborated** — second instance
of "literal vs inferred."

## 5. The sensitive screen miss is the round's most useful failure

The preregistered pattern screen (credentials/keys/wallets/medical/tax/IDs) missed a
**credential-class text file** (recovery-code material; anonymized as F-153 in committed
docs — its exact name is in the local card only) because the relevant wording wasn't in the
pattern list — and a *credential file* is exactly the thing a Downloads folder will always
contain. The screen was mechanical, the miss was mechanical, and the catch happened during
routine bounded peeking, after which §7 stopped everything. Product conclusions: (a)
filename-pattern sensitive screens are **necessary but never sufficient** — the real gate is
"recognize credential-shaped content when you see it and stop"; (b) the honest disclosure to
the Owner ("move this out of Downloads") was itself a trust-building deliverable —
honesty-as-output fired in an unplanned place.

## 6. Freeze/Verify held; "Continue" was the only beat with no work to do

Freeze (hash-verified shadow copy, cross-checked against the pre-analysis manifest) and
Verify (post-rename per-file hash + census + mapping equality) ran exactly as preregistered —
10/10 VERIFIED, zero drama. The preregistered verification limit ("we cannot reopen files in
Word, so we don't claim it") is the right kind of honest weakness. **Continue had nothing to
continue to** — the contract's final beat expects a named next move; in a one-shot experiment
the next move is the Owner Review Pack itself. In the product, this beat needs a real object
(e.g., "TIM's 36 received files are the next-best surface" — which the card says, and which
is a genuinely evidence-derived next move).

## 7. What felt forced

- The three-bucket model strained at "keep": 284 files are confidently understood *and*
  recommended unchanged. "Bucket 1 = supported proposal" had to stretch to include
  "supported recommendation to do nothing." The product needs four user-visible actions:
  rename / keep / ask-human / leave-sealed.
- Coverage language needed constant discipline: "346 surface files deeply inspected" is true
  and must never quietly become "I understood your 192K files."
- Mojibake zip listings (GBK-in-CP437) are decodable mechanically, and decoding them is
  genuinely useful — but it also showed how much of "understanding a folder" is *character
  encoding hygiene*, an unglamorous capability no movie anticipated.

## 8. Verdict instinct — recorded in two honest snapshots

**(a) Before the integrity number existed** (drafted during the AFTER-manifest run): "R3-A-shaped
with the audit's caveats attached" — the contract survived, the audit caught its own
overconfidence, the fine print was the finding.

**(b) After**: the re-manifest came back **+18 files / 31 modified — SOURCE_MUTATION = NONZERO**.
File-level attribution proved 100% of the delta was the Owner's chat app writing into its
sealed store during the window (zero surface changes, zero removals, sampled files
byte-identical) — the experiment caused nothing. But F1's letter fired anyway, and the
preregistration explicitly forbids silently re-reading a failure condition after seeing the
data. The gap between snapshot (a) and the final verdict is exactly one step conservative:
**R3-B** — same reading of the evidence, but refusing to hand the round a clean pass while a
preregistered failure condition is literally in force and two audit downgrades stand. If the
process exists to protect the Owner from my optimism, this is the moment it has to bite.
The lesson going forward is mechanical, not philosophical: **integrity gates need
attribution windows** (baseline + live-traffic tolerance per sealed unit), or every real
session on a live machine fails F1 on someone else's writes.
