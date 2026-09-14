# RF-3 Preregistration — Addendum 1 (Unit Model)

Committed **before any content observation of the selected folder** — before any filename,
listing, or byte of `D:\Download` was read by any process. This addendum records reality that
forced a scoping decision, and fixes the scoping before looking.

## Reality recorded

The integrity baseline manifest (taken before inspection, per the main preregistration §4)
found:

- **192,538 files, 82,380,328,226 bytes (~82.4 GB)** inside `D:\Download`
- **352 top-level items** (the Owner's "351 projects" surface view)

## What this forces

A per-file SEE over 192,538 files is not a bounded operation. It would produce coverage
theater, not understanding — and renaming files *inside* extracted archives, program folders,
or repository-like trees would be malpractice even if it were feasible.

## Preregistered unit model (fixed before looking)

1. **The experiment unit is the Owner-visible surface item** of the Downloads root:
   - **Loose top-level files** get the full SEE: metadata + bounded content peek
     (sensitive-screened per §7), full three-bucket classification, rename proposals.
   - **Top-level directories** are treated as **atomic units**: aggregate statistics only
     (recursive file count, total bytes, dominant extensions). Their internal files are NOT
     individually classified, peeked, bucketed, or renamed this round.
2. **MOVE draws its sample only from Bucket-1 loose top-level files.** Top-level directories
   may appear on the Evidence Card as *recommendations only* — never executed.
3. **The integrity contract is unchanged**: SOURCE_MUTATION is proven over the **entire
   recursive tree** (full before/after manifests over all 192,538 files).
4. Evidence-card coverage claims are phrased honestly in these terms: "of your ~352 visible
   items, N loose files were deeply inspected; the M directory units were measured and left
   sealed" — never as "I understood 192K files".

This addendum cannot be tuned after seeing content. Any further scope change would be a new
addendum, committed only with its triggering evidence, and flagged as a deviation in the
verdict discussion.
