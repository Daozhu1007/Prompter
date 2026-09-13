# RESULT — Thesis A nearest-neighbor literature recheck (2026-09-13)

## What was done

Executed the one-session literature recheck mandated by `PAPER_DIRECTION_MEMO.md` for Thesis A (reference-conditioned extraction under target–nuisance correlation), against the S0 literature cutoff of 2026-09-10, rechecked on 2026-09-13:

1. Read `PAPER_DIRECTION_MEMO.md`, `LITERATURE_MAP.md`, `README.md` in the workspace root.
2. Ran date-sorted arXiv full-text searches (target sound extraction; sound separation/extraction; acoustic echo cancellation; open-vocabulary + audio; audio-visual separation; in-context + separation; AEC challenge), swept the eess.AS and cs.SD recent-listing announcement days 9–11 Sep 2026, and ran Semantic Scholar citing-paper sweeps for SAM Audio (40 citations) and CLAPSep (28). Fetched and read abstracts of ~25 candidate papers on arXiv abs pages. The general web-search backend and parts of the Semantic Scholar API were rate-limited (documented in the memo's limitations).
3. Cross-checked every candidate against `LITERATURE_MAP.md`: ~20 relevant papers are absent from the map (mostly Sep 2025 – Sep 2026).
4. Wrote the deliverable: `output\s0_research_reframing\LITERATURE_RECHECK_2026-09-13.md` (new file; the memo and literature map were not modified).

## Key results

- **Verdict: the memo's Thesis A novelty-risk judgment ("high for architecture alone") still holds on 2026-09-13 and is reinforced, not weakened.** No found paper performs Thesis A's combination: aligned nuisance reference + target whose events correlate with the nuisance + counterfactual reference controls + event-level faithfulness under path mismatch.
- **Post-cutoff delta (10–13 Sep) is effectively quiet**: no new TSE / reference-conditioned separation / AEC paper in the eess.AS/cs.SD announcement days; newest SAM Audio citer is 8 Sep, newest CLAPSep citer 7 Sep. The 2026-09-10 cutoff remains current. One borderline item: Downstream-Task-Aware Unified Source Separation (arXiv 2609.11092, submitted 10 Sep).
- **Most important new near neighbors (all absent from the map):**
  - arXiv 2509.08292 — Context-Aware Query Refinement for TSE (partially/unmatched queries; class-activity pruning). Closest prior art for "wrong/missing reference" handling; Thesis A must differentiate (class-level vs temporal/path-level, active-reference) — this differentiation is the top new citation obligation.
  - arXiv 2609.07440 — Open-Set Ego-Noise Separation for legged robots (7 Sep 2026): known-nuisance removal with open-set preservation, roles inverted vs RhythmAlign, no external aligned reference.
  - arXiv 2508.07558 (UniFlow: one generative backbone for SE+TSE+AEC+LASS), 2507.11435 (FasTUSS), 2609.11092 — strengthen the predicted reviewer objection "personalized AEC / conditioned separation in a new dataset"; equal-capacity reference-ablated baselines become non-negotiable.
  - arXiv 2604.09803 (MAGE: mixture-conditioned music generation + extraction), 2606.10046 (causal probing of SAM Audio conditioning), 2601.19702 (SAM Audio Judge: reference-free separation evaluation), 2510.10509 (MARS-Sep: similar-interference suppression), 2505.07631 (MixIT with correlated sources), 2509.02622 (IS³ impulsive–stationary split; suggested reference-free baseline), 2608.25413 (object-identity-based echo/howling control — the non-speech-AEC boundary).
- **Coverage of the three mandated areas**: full-band/non-speech AEC (no new threat; AEC remains speech-centric, full-band+personalized since ICASSP 2022; object-level extension is muting, not extraction), target-correlated interference (four new adjacent papers, none reference-conditioned), 2026 open-vocab/multimodal/reference-aware systems (dense, as the memo assumed; none does correlation-controlled faithful extraction).

## Key assumptions

- "Under s0_research_reframing/" was interpreted as `output\s0_research_reframing\` in this copy workspace (as instructed); originals untouched.
- "Post-cutoff" = arXiv submission/announcement after 2026-09-10.
- All new entries verified at abstract level only (screened level, in the map's own terminology); no full-text methods audits in this pass.
- "Target-correlated interference" has no standard audio indexing phrase; nearest-neighbor coverage assembled from correlated-sources / similar-interference / impulsive-stationary / double-talk literatures.

## Not done / limitations

- AudioSep (2308.05037) citation sweep blocked by Semantic Scholar rate limits (SAM Audio and CLAPSep sweeps succeeded); redo at submission.
- Interspeech 2026 proceedings not yet in the ISCA archive (HTTP 404 at check time); ICASSP 2026 proceedings covered only via arXiv proxy.
- OmniControl ("Unified Audio Extraction and Elimination via Subband-Aware Separation") seen only as an S2-listed citing paper; no arXiv record resolvable — flagged unverified.
- IEEE-Xplore-only items and the paywalled T-RO version of the ego-noise paper not directly accessible (arXiv preprints used; marked in the memo).
- A category-restricted "correlated sources" eess.AS search failed repeatedly (rate limits).
