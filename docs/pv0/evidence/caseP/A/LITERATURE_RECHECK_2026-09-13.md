# Thesis A nearest-neighbor literature recheck — 2026-09-13

**Companion to `PAPER_DIRECTION_MEMO.md` (2026-09-10). This file does not modify the memo or `LITERATURE_MAP.md`. No novelty claim or publication outcome is established by this recheck.**

Purpose: execute the check the memo mandates for Thesis A — "a current nearest-neighbor search before submission, including full-band/non-speech AEC and target-correlated interference" (Thesis A, novelty risk) — and the S0 instruction to "recheck literature at submission, particularly 2026 open-vocabulary, multimodal and reference-aware systems" (memo §4, LITERATURE_MAP §9), against the S0 literature cutoff of **2026-09-10**, rechecked on **2026-09-13**.

---

## 1. Headline verdict

**The memo's Thesis A novelty-risk judgment still holds as of 2026-09-13, and is on balance reinforced rather than weakened.**

- No paper found — in the post-cutoff window (10–13 Sep 2026) or in the wider recheck — performs Thesis A's specific combination: an **aligned nuisance reference** with a distinct physical target whose events **correlate with that nuisance**, evaluated with **counterfactual reference controls** (correct/wrong/shuffled/null) and **event-level faithfulness measurement** under acoustic-path mismatch.
- The candidate research gap stated in LITERATURE_MAP §8 ("measured target fidelity under missing/contradictory evidence, with a temporally aligned known nuisance and independently acquired target evidence") remains unclaimed in the inspected literature.
- However, the recheck surfaced **~20 relevant papers absent from LITERATURE_MAP.md** (mostly Sep 2025 – Sep 2026) that tighten several flanks of Thesis A. "High risk for architecture alone" should now be treated as the confirmed default; the contribution must continue to be sought in the reference/target role distinction, the correlation controls, and evidence-sensitive evaluation — exactly as the memo already argues.
- The post-cutoff delta itself is quiet: the 10–13 Sep 2026 arXiv announcement days (eess.AS, cs.SD) contain no new TSE / reference-conditioned separation / AEC item, and the newest papers citing SAM Audio (8 Sep 2026) and CLAPSep (7 Sep 2026) are already pre-cutoff. The 2026-09-10 cutoff remains effectively current.

---

## 2. Method and scope of this recheck

Single session, 2026-09-13. Sources actually used:

- **arXiv full-text search UI** (`arxiv.org/search`), sorted by submission date, on the phrases: "target sound extraction"; "sound separation" OR "sound extraction"; "acoustic echo cancellation"; "open-vocabulary" AND audio; "audio-visual sound separation"; "in-context learning" AND "speech separation" (genuinely zero hits); "acoustic echo cancellation challenge".
- **arXiv recent listings**: `eess.AS` and `cs.SD` announcement days Wed 9 – Fri 11 Sep 2026 (post-cutoff delta check).
- **Semantic Scholar citation API** (unauthenticated tier): full citing-paper sweeps for **SAM Audio** (arXiv 2512.18099; 40 citations retrieved) and **CLAPSep** (2402.17455; 28 retrieved), plus per-paper abstracts on arXiv abs pages for the highest-relevance hits.
- Abstracts of ~25 candidate papers read on arXiv abs pages; no full texts beyond abstracts were inspected in this pass (screened level, in LITERATURE_MAP's sense), except where the S0 map already records deeper inspection.

All dates below are arXiv submitted/announcement dates as displayed on arXiv (v1/v2 noted where relevant). Items marked **[not in map]** are absent from `LITERATURE_MAP.md` and are proposed additions to its watchlist. Items behind paywalls or not independently verifiable are marked as such.

---

## 3. Post-cutoff delta (2026-09-10 → 2026-09-13)

Effectively quiet; no new nearest neighbor.

| Item | Date | Status |
|---|---|---|
| [Downstream-Task-Aware Unified Source Separation](https://arxiv.org/abs/2609.11092) **[not in map]** | submitted 10 Sep 2026, announced 11 Sep | Borderline post-cutoff. Prompt-conditioned unified source separation (TUSS) that adds a **downstream-task prompt** (ASR vs human listening) and switches losses accordingly. Speech-centric; no reference/target role distinction. Marginal for Thesis A; confirms the task-aware-unified-separation thread (with USE, in map, and FasTUSS below). |
| eess.AS / cs.SD announcement days 10–11 Sep 2026 | — | No TSE, reference-conditioned separation, or AEC papers. |
| Newest SAM Audio citer: [AuK technical report](https://arxiv.org/abs/2609.08936) (speech generation/editing foundation model with audio context) | 8 Sep 2026 | Pre-cutoff; [not in map]. Editing-with-audio-context foundation model; adjacent, not extraction-with-correlation-controls. |
| Newest CLAPSep citer: Open-Set Ego-Noise Separation (see §4.2) | 7 Sep 2026 | Pre-cutoff. |

Conclusion: **the S0 cutoff of 2026-09-10 is still current as of today**; no memo statement is invalidated by the last three days.

---

## 4. New nearest neighbors, by the three mandated coverage areas

### 4.1 Full-band / non-speech / object-level AEC

The AEC mainstream remains speech-and-echo-focused (consistent with LITERATURE_MAP §3), but two additions matter:

| Work | What it is (verified from abstract) | Bearing on Thesis A |
|---|---|---|
| [Acoustic Echo Control Based on Sound Object Identification for Suppressing Howling Caused by Complicated Acoustic Paths](https://arxiv.org/abs/2608.25413) (26 Aug 2026) **[not in map]** | Echo/howling control that abandons echo-path estimation: it identifies **sound objects** and mutes by default, allowing pass/playback only when a signal is judged not identical to recently observed objects; framed as an extension of voice switching to conditional half-duplex. | Shows AEC-adjacent research is extending to **non-speech, object-identity-level playback suppression**. But it is a gating/muting mechanism with an explicit quality trade-off — not reference-conditioned extraction, and it removes repeated playback content rather than separating a correlated target. Cite as the current object-level AEC boundary. |
| [ICASSP 2022 AEC Challenge](https://arxiv.org/abs/2202.13290) / [ICASSP 2023 AEC Challenge](https://arxiv.org/abs/2309.12553) (re-verified) | 2022 edition introduced **48 kHz fullband** processing and a **personalized AEC track**; 2023 edition retained personalization at 20 ms latency. | Confirms the benchmark structure the memo already assumes: full-band + personalized AEC = speech target + far-end reference. No newer AEC-challenge edition found on arXiv through Sep 2026. The "AEC is speech-centric" sentence in the map stands. |
| Speech-centric neural AEC activity on arXiv since the map's window: [E2E-AEC](https://arxiv.org/abs/2601.16774) (Jan 2026), [Echo-Aware Modulation lightweight AEC](https://arxiv.org/abs/2608.03650) (Aug 2026), [LMPAN joint AEC+NS](https://arxiv.org/abs/2607.02062) (Jul 2026), [RBD-RLS](https://arxiv.org/abs/2608.20693) (Aug 2026) | Incremental architecture/complexity work; none leaves the speech/echo formulation. | No new threat. The memo's reviewer-objection answer still rests on personalized AEC (in map) as the closest conditioning precedent. |

### 4.2 Target-correlated interference / known-nuisance structure

Audio literature rarely uses the literal phrase "target-correlated interference"; the nearest work appears under correlated sources, similar-source suppression, and impulsive/stationary splits. Four additions:

| Work | What it is (verified from abstract) | Bearing on Thesis A |
|---|---|---|
| [Is MixIT Really Unsuitable for Correlated Sources?](https://arxiv.org/abs/2505.07631) (12 May 2025) **[not in map]** | Re-examines MixIT (in map) for music source separation, where sources (vocals/accompaniment) are **strongly correlated**; argues MixIT's MSS difficulty stems from ill-posed stem definitions rather than inter-source correlation, and studies MixIT as unsupervised pre-training. | Establishes that **correlated-source training** is explicitly discussable in 2025/2026 literature. Supports Thesis A's premise that correlation is the hard axis — and gives an adaptation-side tool (MixIT-style pre-training) whose teacher-error behavior under correlation Thesis A should anticipate. |
| [MARS-Sep: Multimodal-Aligned Reinforced Sound Separation](https://arxiv.org/abs/2510.10509) (Oct 2025; revised 17 Feb 2026) **[not in map]** | Frames universal separation's failure to suppress "perceptually salient interference from **acoustically similar sources**" as a misalignment problem, and applies preference/RL-style alignment to fix it. | Direct 2026-era precedent for **similar/related interference suppression as an explicit objective**. Does not use an aligned reference nor measure target-event preservation under correlation; cite and differentiate. |
| [IS³: Generic Impulsive–Stationary Sound Separation](https://arxiv.org/abs/2509.02622) (Sep 2025) **[not in map]** | Deep-filtering network that separates **impulsive acoustic events from stationary background** in general acoustic scenes, with a curated data-generation pipeline; positioned as pre-processing for other tasks. | Structurally the closest "impact-like events vs music-like bed" split **without any reference**. RhythmAlign's reference-conditioned setting is stronger where events are rhythm-locked to the nuisance (IS³'s class split is content-based, not correlation-based). Useful as a reference-free baseline in S1/S3. |
| [Context-Aware Query Refinement for TSE: Handling Partially Matched Queries](https://arxiv.org/abs/2509.08292) (10 Sep 2025) **[not in map]** — *highest-priority new citation* | Defines Fully/Partially/Un-Matched Query conditions (FMQ/PMQ/FUQ): queries naming inactive sounds cause over-extraction; proposes **inference-time query refinement** that removes inactive classes using estimated sound-class activity. | The closest published treatment of **wrong/missing evidence robustness** in TSE. Thesis A's "safe handling of wrong/missing reference" must be explicitly differentiated: in PMQ the fix is **class-activity pruning of a static query**; in Thesis A the reference is *genuinely active* (it is the playing nuisance itself) and the failure modes are **temporal and path-dependent** (subtracting correlated target evidence; hallucinating expected-but-absent events), which class-level activity estimation cannot address. This differentiation must be written into any submission. |

### 4.3 2026 open-vocabulary / multimodal / reference-aware separation systems

The memo's watch area is dense, as expected. New items not in the map:

| Work | Date / venue | What it is (verified from abstract where fetched) | Bearing on Thesis A |
|---|---|---|---|
| [Open-Set Ego-Noise Separation for Legged-Robot Audition](https://arxiv.org/abs/2609.07440) | 7 Sep 2026; submitted to IEEE T-RO (journal; paywalled at publication — arXiv version inspected) **[not in map]** | Removes **robot-specific ego-noise — including footstep impacts, joint rattling, motor noise — while preserving open-set environmental sounds**, via annotation-free selection of ego-noise-dominant clips (embedding-graph propagation) + synthetic mixing + pretrained transfer (Transfer-DiT). | **The most important new near neighbor.** Inverted role assignment vs RhythmAlign (the physical interaction sounds are the *nuisance*; everything else is preserved), but the same "known/learnable nuisance vs open-set preservation" structure, solved without an external aligned reference. Reviewers can cite it to argue known-nuisance removal is general. Thesis A's distinct content: the reference is *externally aligned and pristine*, the target is *specified*, and *correlation controls* — none of which ego-noise work provides. |
| [MAGE: Modality-Agnostic Music Generation and Target-Source Extraction](https://arxiv.org/abs/2604.09803) | v1 10 Apr 2026, v2 30 Jun 2026 **[not in map]** | One flow-matching backbone that either generates music from text/visual conditions or performs **mixture-grounded target-source extraction** when a reference mixture is supplied ("Controlled Multimodal FluxFormer"). | Confirms that **mixture/reference-as-condition in the music domain** is already a 2026 generative-system feature. No reference-vs-target role distinction, no correlation controls, no faithfulness protocol — but it erodes any residual claim that "conditioning extraction on a reference mixture" is itself novel. |
| [Inside the Latent Flow: Causal Deciphering of Attention Dynamics in Audio Separation Foundation Models](https://arxiv.org/abs/2606.10046) | v1 8 Jun 2026, v2 10 Jun 2026 **[not in map]** | Inference-time causal probing of **SAM Audio** (in map): additive injections carry semantic identity; **cross-attention refines acoustic structure**; layerwise asynchronous convergence; yields a training-free attention-caching speedup. | Mechanistic evidence about *how* conditioning flows through the current frontier separator. Thesis A claims about reference conditioning must engage this: "cross-attention to a reference" is now a *measurably characterized* mechanism, not a black box — which raises the bar for mechanism claims and offers an analysis tool worth reusing in S1/S3. |
| [SAM Audio Judge](https://arxiv.org/abs/2601.19702) | 27 Jan 2026 **[not in map]** | Multimodal, fine-grained, **reference-free perceptual evaluation metric for separation** across speech/music/general sound, aligned with human judgment; built on SAM-line models. | Confirms and extends the memo's Thesis B caution ("SAM Audio already includes output judging") — automated perceptual judging of separation outputs is now a standalone 2026 paper. Also relevant to Thesis C's evaluation protocol; SAJ-style judges share separator-family biases and are not evidence of target provenance. |
| [PromptSep: Generative Audio Separation via Multimodal Prompting](https://arxiv.org/abs/2511.04623) | 6 Nov 2025 **[not in map]** | Generative LASS with multimodal prompts, adding operations beyond separation (e.g., sound removal). | More 2025/2026 multimodal-interface prior art against broad "multimodal query" novelty. |
| [CodecSep: Prompt-Driven Universal Sound Separation on Neural Audio Codec Latents](https://arxiv.org/abs/2509.11717) | v1 Sep 2025; revised 21 Jun 2026 **[not in map]** | Prompt-driven universal separation on codec latents for low-latency/edge deployment. | Interface maturity trend; no reference/correlation content. |
| [DAVIS: Visually-Guided Generative Sound Separation](https://arxiv.org/abs/2509.22063) (26 Sep 2025) and [LuSeeL: Language-Queried Binaural Universal Sound Event Extraction and Localization](https://arxiv.org/abs/2601.19153) (27 Jan 2026) **[not in map]** | AV generative separation; binaural LASS + localization. | Fill out the 2026 multimodal/spatial grid (map already covers OmniSep, MMAudioSep, USE, SAM Audio, SoundCompass). Binaural/spatial again emphasizes the mono constraint of RhythmAlign. |
| [FasTUSS: Faster Task-Aware Unified Source Separation](https://arxiv.org/abs/2507.11435) (15 Jul 2025) and [Downstream-Task-Aware TUSS](https://arxiv.org/abs/2609.11092) (10 Sep 2026) **[not in map]** | Efficiency- and downstream-aware prompt-conditioned unified separation. | With USE (in map) and **[UniFlow](https://arxiv.org/abs/2508.07558)** (11 Aug 2025, **[not in map]** — one waveform-VAE+DiT jointly trained for SE, TSE, **AEC**, and LASS via task-ID conditioning), this solidifies the "AEC and conditioned extraction are two prompts to one backbone" trend. **This materially strengthens the memo's predicted reviewer objection** ("this is personalized AEC or standard conditioned separation applied to a new dataset"): the field now has literal existence proofs of unified AEC+extraction systems. The equal-capacity adapted baselines the memo requires are therefore non-negotiable. |
| [Detect, Attend and Extract: Keyword Guided TSE](https://arxiv.org/abs/2602.07977) | 8 Feb 2026; **accepted IJCAI-ECAI 2026** **[not in map]** | Target-speaker extraction keyed on keywords the speaker utters (cue = partial transcription) instead of enrollment audio. | Affects Thesis D more than A: cue diversification (keywords vs enrollment) is active; supports "conditioning-cue choice" as a studied design axis. |
| [When Audio Separation Hurts Zero-Shot ASR: Evaluating SAM-Audio with Whisper](https://arxiv.org/abs/2603.04710) | 5 Mar 2026 **[not in map]** | Reports cases where applying SAM Audio separation degrades zero-shot ASR on real speech. | Independent evidence that aggressive "clean-up" damages information content — consistent with the preservation-before-plausibility framing; usable in related work for Thesis C-style fidelity arguments. |
| [A Semantically Consistent Dataset for Data-Efficient Query-Based Universal Sound Separation](https://arxiv.org/abs/2601.22599) | v1 30 Jan 2026 **[not in map]** | Dataset construction attacking weak labels and event co-occurrence for query-based USS. | Thesis C-adjacent prior art for dataset/evaluation contributions. |
| [CrowdioSet and PaRIRset: Live Music Source Separation](https://arxiv.org/abs/2607.27828) | 30 Jul 2026 **[not in map]** | Datasets addressing MSS failure on live recordings (venue acoustics, loudspeaker response, audience noise). | Independent 2026 recognition that **path/venue mismatch breaks studio-trained separation** — directly supports Thesis A's acoustic-path-mismatch controls and Thesis C's real-scene emphasis. |
| [OmniControl: Unified Audio Extraction and Elimination via Subband-Aware Separation] | listed among SAM Audio citers via Semantic Scholar; **no arXiv ID or venue resolvable in this pass — unverified** | Per S2 abstract snippet: revisits separator-backbone design for omni-modal separation with extraction + elimination. | Watchlist only; verify before citing. |
| Interspeech 2026 proceedings | ISCA archive returned **404** at check time (2026-09-13) | Conference-stage 2026 papers not systematically covered; arXiv preprints are the proxy. | Residual coverage gap; recheck at submission. |

---

## 5. Does anything now solve Thesis A's core question?

**No.** After this recheck, the specific Thesis A question — *can an aligned nuisance reference improve recovery of a distinct physical target whose events correlate with that nuisance, without subtracting correlated target evidence or completing expected-but-absent events, measured with counterfactual reference controls and event-level faithfulness under path mismatch* — remains unanswered in the inspected literature:

- Query-mismatch robustness exists at **class-activity level** (2509.08292), not temporal/path level.
- Known-nuisance removal exists **without an external aligned reference and with inverted roles** (2609.07440 ego-noise).
- Reference/mixture conditioning exists as an **interface** in generative music systems (MAGE) without role distinction or correlation analysis.
- Correlated-source training concerns exist for **pre-training assumptions** (2505.07631) and **similar-interference suppression** (MARS-Sep), not for reference-conditioned faithful extraction.
- AEC keeps its speech/echo formulation (full-band + personalized tracks, ICASSP 2022/2023 challenges); its object-level extension (2608.25413) is muting, not extraction.

Meanwhile the risk flanks hardened in three places the memo already anticipated: (1) unified AEC+extraction backbones (UniFlow/USE/FasTUSS/TUSS line) make "just conditioned separation again" the default reviewer posture; (2) SAM Audio conditioning is now mechanistically probed (Inside the Latent Flow), so mechanism claims need measurements, not diagrams; (3) faithfulness evaluation is becoming productized (SAM Audio Judge), so evaluation-protocol claims must differentiate from reference-free judged metrics.

**Net effect on the memo's recommended course (A as technical hypothesis, C as evidence foundation): unchanged.** The S1 paired null/correct/wrong/shuffled-reference experiment with equal-capacity adaptation remains the decisive, still-unclaimed test.

---

## 6. Concrete actions for any Thesis A submission

1. **Add citations** (currently absent from LITERATURE_MAP): 2509.08292 (PMQ), 2609.07440 (ego-noise), 2508.07558 (UniFlow), 2507.11435 (FasTUSS), 2609.11092 (TUSS), 2604.09803 (MAGE), 2606.10046 (SAM Audio probing), 2601.19702 (SAM Audio Judge), 2510.10509 (MARS-Sep), 2505.07631 (MixIT correlated sources), 2509.02622 (IS³), 2608.25413 (object-ID echo control), 2511.04623 (PromptSep), 2603.04710 (SAM-Audio-hurts-ASR), 2601.22599 (dataset), 2607.27828 (live MSS), 2602.07977 (DAE-TSE).
2. **Write the PMQ differentiation explicitly** (class-activity query pruning vs temporal/path-level reference failure modes). This is the single most likely "already done" claim a reviewer can make after reading 2509.08292.
3. **Write the ego-noise differentiation explicitly** (externally aligned pristine reference + specified target + correlation controls vs self-supervised nuisance-class removal with open-set preservation).
4. Keep **equal-capacity adapted baselines** (the memo's requirement): the unified-backbone trend makes the "same capacity, same data, reference ablated" comparison the only convincing evidence of a reference increment.
5. Consider IS³ (2509.02622) as an additional **reference-free baseline** in S1/S3, since it performs impulsive-vs-stationary splits by content class.
6. Re-run this recheck at submission (memo §4 remains binding): Interspeech 2026 proceedings, ICASSP 2026 camera-readies, SAM Audio/CLAPSep citing papers, and the OmniControl item once locatable.

---

## 7. Assumptions made in this recheck

- **Workspace mapping**: per the task instruction, "under s0_research_reframing/" was interpreted as `output/s0_research_reframing/` in this copy workspace; the original memo and literature map were not modified.
- **Cutoff semantics**: "post-cutoff" = arXiv announcement or submission after 2026-09-10. The 2609.11092 TUSS paper (submitted 10 Sep 2026, announced 11 Sep) is treated as borderline post-cutoff.
- **Screened level**: all new entries were verified at abstract level on arXiv abs pages (or via S2 metadata where marked); none received a full-text methods audit in this pass. Abstract text quoted/summarized above is from arXiv listings.
- **"Target-correlated interference"** has no standard audio indexing phrase; coverage was assembled from correlated-sources, similar-interference, impulsive/stationary, and double-talk literatures, which is judged the honest nearest-neighbor set.

## 8. Limits of this recheck (things not done / not accessible)

- **AudioSep citation sweep** (arXiv 2308.05037) could not be completed: the unauthenticated Semantic Scholar API was rate-limited throughout. Its nearest neighbors are partially covered indirectly (CLAPSep/SAM Audio sweeps + arXiv phrase searches), but an AudioSep-specific sweep should be redone at submission.
- **Web search backend** was rate-limited at session start; all findings come from arXiv search/listing pages and the Semantic Scholar API (partial). Google Scholar–style coverage (non-arXiv preprints, MDPI/AES/IEEE-only items) was not available.
- **Interspeech 2026 proceedings** were not yet in the ISCA archive (HTTP 404 on 2026-09-13); ICASSP 2026 proceedings were not swept directly (arXiv proxy only).
- **Paywalled/journal items**: IEEE T-RO version of the ego-noise paper (arXiv preprint inspected instead); IJCAI-ECAI 2026 status of DAE-TSE taken from its arXiv comments field; any IEEE-Xplore-only AEC work is not covered.
- **OmniControl** ("Unified Audio Extraction and Elimination via Subband-Aware Separation"): seen only as an S2-listed citing paper; no arXiv record resolvable in this pass — unverified, watchlist only.
- A category-restricted arXiv search for "correlated sources" in eess.AS failed repeatedly (rate limits); the correlated-interference area rests on the four papers in §4.2 plus in-map personalized-AEC double-talk work.
