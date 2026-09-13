# Thesis A nearest-neighbor literature recheck — 2026-09-13

**Status: recheck record only. No novelty claim is established. This file does not modify `PAPER_DIRECTION_MEMO.md` or `LITERATURE_MAP.md`; it supplements them.**

This memo executes the check that [PAPER_DIRECTION_MEMO.md](../../../PAPER_DIRECTION_MEMO.md), Thesis A ("Reference-conditioned extraction under target–nuisance correlation") explicitly requires before submission: a current nearest-neighbor search covering (1) full-band/non-speech AEC, (2) target-correlated interference, and (3) 2026 open-vocabulary / multimodal / reference-aware separation systems (memo §1 "Novelty risk" and §4 "Recheck literature at submission"). The S0 literature cutoff in the memo is 2026-09-10; this recheck was performed on **2026-09-13**, so it also covers the 2026-09-10 → 2026-09-13 delta.

All items below were verified against public sources (arXiv abstract pages, arXiv search/listing pages, conference websites, web search) on 2026-09-13 unless explicitly marked otherwise. Coverage is at the abstract/metadata level except where noted; see §6 Limitations.

---

## 1. Headline verdict

**The memo's Thesis A novelty-risk judgment still holds as of 2026-09-13.** Concretely:

1. **Architecture alone remains high-risk, exactly as the memo states.** Every new 2026 item found (E2E-AEC, RIR-prompt AEC, IWAENC-era ontology TSE, FlowSep 2, USE) supplies *more* prior art for conditioned/cancelled extraction structure, not less.
2. **No full-band/non-speech AEC system was found** that treats non-speech near-end events (impacts, friction) as the *protected target* rather than as noise. The AEC field, including its 2026 output, remains near-end-speech-centric. The specific worry the memo raised ("full-band/non-speech AEC" may already exist) is not confirmed by this search — the gap statement stands.
3. **No nearest neighbor was found for target-correlated interference** in the Thesis A sense: no public work conditions extraction on an *aligned nuisance reference* while the target's event structure is correlated with that nuisance, with controls against subtracting correlated target evidence or completing absent events. Searches for this structure returned only structural analogs (double-talk AEC, noisy-enrollment comparison, wrong-query robustness) — see §3.
4. **No new system since the cutoff (2026-09-10)** threatens or scoops Thesis A. One workshop held *inside the cutoff window* (IWAENC 2026, Sept 7–10) is a residual blind spot (§4, §6).

Nothing in this recheck justifies upgrading the memo's conditional publication-statement wording for Thesis A, and nothing justifies downgrading it either. The planned reviewer answer ("this is personalized AEC or standard conditioned separation on a new dataset" → equal-budget baselines + demonstrated conditioning failure + cross-domain evidence) remains the correct defense.

---

## 2. Full-band / non-speech AEC: nearest neighbors found

The memo asked specifically whether full-band/non-speech AEC already covers "protect a non-speech target under a known playback reference". Findings, newest first:

| Work | What it is (verified from abstract) | Why it is / is not a Thesis A threat |
|---|---|---|
| [E2E-AEC (arXiv 2601.16774, 23 Jan 2026)](https://arxiv.org/abs/2601.16774) | End-to-end neural streaming AEC without linear AEC or delay estimation; attention-loss reference–mic alignment; **VAD masks output when near-end speech is absent**. | Closest 2026 AEC mechanism to "learned alignment + reference conditioning". But the protected near-end signal is *speech*; VAD gating is precisely the speech-activity assumption Thesis A must drop. Not a threat; a strong equal-budget baseline family member. |
| [LMPAN (arXiv 2607.02062, 2 Jul 2026)](https://arxiv.org/abs/2607.02062) | Lightweight joint full-duplex AEC + noise suppression. | Speech-centric; no reference-conditioned non-speech target. |
| [Echo-aware modulation lightweight AEC (arXiv 2608.03650, 4 Aug 2026)](https://arxiv.org/abs/2608.03650) | Compact-latent frequency-time modeling for lightweight AEC. | Speech-centric efficiency work. |
| [EchoFree (arXiv 2508.06271, 8 Aug 2025)](https://arxiv.org/abs/2508.06271) | Ultra-lightweight neural AEC; evaluated on the **ICASSP 2023 AEC Challenge blind set (48 kHz full-band)**. | Confirms "full-band" in current AEC means *48 kHz speech telephony*, not non-speech targets. |
| [Small-footprint AEC for mobile full-duplex speech interactions (arXiv 2508.07561, 10 Aug 2025)](https://arxiv.org/abs/2508.07561) | Mobile AEC with augmentation, progressive learning, streaming. | Speech-only. |
| [RIR as a Prompt for AEC (arXiv 2505.19480, 26 May 2025)](https://arxiv.org/abs/2505.19480) | Conditions AEC on room impulse response prompts for unseen-echo-path generalization. | Relevant *conditioning* precedent (prompt = acoustic path, not a nuisance signal). Supports the memo's point that "conditioning AEC on auxiliary information" is not novel per se. |
| [Why Not Put a Microphone Near the Loudspeaker? (arXiv 2511.03244, 5 Nov 2025)](https://arxiv.org/abs/2511.03244) | Dual-microphone AEC paradigm; auxiliary ref mic near loudspeaker; Wiener pre-cleaning of near-end from reference. | Hardware-configuration change; speech target. |
| [Sound-object-identification echo control for howling suppression (arXiv 2608.25413, 26 Aug 2026)](https://arxiv.org/abs/2608.25413) | Echo/howling control using sound object identification. | About howling, not extraction of a correlated non-speech target. |
| AEC Challenge series ([ICASSP 2023, 4th edition](https://arxiv.org/html/2309.12553v1), [repo](https://github.com/microsoft/aec-challenge)) | Last edition found; introduced a **personalized AEC track**; datasets full-band 48 kHz. No 2025/2026 edition found in this search. | The personalized-AEC track (2023) remains the closest institutional precedent; the LITERATURE_MAP's Zhang et al. 2022 row still stands. |

**Sub-conclusion.** No evidence that "full-band/non-speech AEC" exists as a solved or attempted formulation. All 2025–2026 AEC novelty is in streaming, latency, footprints, alignment, and prompt/path conditioning — with near-end *speech* as the only protected signal. The memo's requirement is satisfied; its gap statement survives. Note for S1: E2E-AEC's attention-based reference alignment and the RIR-prompt idea are both legitimate equal-capacity adapted baselines to include when testing "pooled vs temporal reference".

---

## 3. Target-correlated interference: no direct nearest neighbor found

Searches (arXiv full-text search UI on "correlated interference"+separation, phrase combinations via web search, targeted title/abstract sweeps Sept 1–13, 2026) found **no audio paper** that treats a nuisance whose event structure is temporally correlated with the target as the conditioning signal, with safeguards against subtracting correlated target evidence. Exact-phrase "correlated interference" hits were only in quantum physics and MIMO communications.

The closest *structural* analogs found (all should be cited and differentiated in any Thesis A paper):

- **AEC double-talk handling** — the classical analog of "target active while reference-active", defined on speech; covered by the LITERATURE_MAP rows (personalized AEC, NKF, Meta-AF) and unchanged by the new items above.
- [Target Speaker Extraction through Comparing Noisy Positive and Negative Audio Enrollments (arXiv 2502.16611, Feb 2025, v3 Dec 2025)](https://arxiv.org/abs/2502.16611) — encodes the target from **noisy enrollment by comparing positive (target talking) vs negative (target silent) segments**, i.e., exploits reference segments that contain the nuisance. Nearest recent exemplar-robustness work; operates on speaker identity in monaural multi-talker mixtures, not on an *aligned, temporally correlated* nuisance reference, and not on non-speech events. Cite and differentiate.
- [Context-Aware Query Refinement for TSE: Handling Partially Matched Queries (arXiv 2509.08292, 10 Sep 2025)](https://arxiv.org/abs/2509.08292) — robustness to **wrong/unmatched queries** (PMQ/FUQ conditions) by eliminating inactive classes at inference. This is the "safe handling of wrong reference" requirement at the *semantic class-query* level; Thesis A's version is at the *aligned waveform reference* level. Cite; it strengthens the argument that wrong-reference safety alone is not a sufficient contribution.
- [Enhancing TSE with Explicit Speaker Consistency Modeling (arXiv 2507.09510, Jul 2025)](https://arxiv.org/abs/2507.09510) — reference-cue TSE robustness via speaker-consistency loss. Generic TSE robustness; no interference-reference interface.
- [A Knowledge-Driven Approach to Target Speech Extraction under Background Sound Effects for CASS (arXiv 2604.27403, Apr 2026)](https://arxiv.org/abs/2604.27403) and [AV-CASS (arXiv 2603.26113, Mar 2026)](https://arxiv.org/abs/2603.26113) — 2026 cinematic-audio extraction where structured effects/music co-occur with speech (Sound Demixing Challenge / CASS data). Adjacent application domain (aligned structured interference under production mixing), but no aligned nuisance-reference conditioning and no correlated-event controls. Worth tracking: the CASS/SDX challenge community is the nearest *venue-level* neighbor for "extraction under structured interference".

**Sub-conclusion.** The scientific question as stated in the memo ("Can aligned nuisance content improve recovery of a distinct physical target when its events correlate with the nuisance rhythm, without subtracting correlated target evidence or completing expected but absent events?") remains publicly unclaimed as of 2026-09-13. This is a *negative* finding from bounded search effort, not proof of absence (memo §9 conventions apply).

---

## 4. 2026 open-vocabulary / multimodal / reference-aware separation: delta vs the S0 cutoff (2026-09-10)

Verified unchanged (still exactly as recorded in the LITERATURE_MAP):

- [SAM Audio (arXiv 2512.18099, 19 Dec 2025)](https://arxiv.org/abs/2512.18099) — text/visual/temporal-span prompting, flow-matching DiT; still the closest broad system. No v2/revision since cutoff.
- [USE (arXiv 2512.21215, AAAI 2026 oral)](https://arxiv.org/abs/2512.21215) — unified separation/extraction, EDA attractors + multi-modal clue fusion. arXiv HTML currently renders the abstract only (body not retrievable this session; the LITERATURE_MAP's caution that "acoustic clues" must not be read as a verified waveform-reference interface still stands and could not be deepened here).
- [FlowSep 2 (arXiv 2608.22111, v2 25 Aug 2026)](https://arxiv.org/abs/2608.22111) — text-conditioned flow-matching LASS; comments field now reads "Submission to IEEE/ACM TASLP". Still text-queried, still not reference-conditioned.
- [Ontology-based Target Sound Extraction (arXiv 2609.00752, 1 Sep 2026)](https://arxiv.org/abs/2609.00752) — comments field now confirms **"Accepted for publication at IWAENC 2026"**. Hierarchy-of-classes queries; no reference interface.

New since the cutoff (2026-09-10 → 09-13) found in a sweep of arXiv submissions Sept 4–13 filtered for audio separation titles:

- [EConv-TasNet (arXiv 2609.11342, announced 10 Sep 2026)](https://arxiv.org/abs/2609.11342) — efficient Conv-TasNet for speech separation. Backbone-level efficiency work; no query/reference interface; no threat.
- [AudioICL-Bench (arXiv 2609.11252, 10 Sep 2026)](https://arxiv.org/abs/2609.11252) — benchmark testing whether Large Audio Language Models perform genuine *Task Learning from demonstrations* vs mere Task Recognition. Not a separator, but an early signal that "learning from in-context audio demonstrations" is becoming an evaluation topic — worth knowing when claiming an "exemplar/reference-conditioned" contribution.
- No reference-aware, multimodal, or open-vocabulary *separation system* new in the window. (Also noted: [FlexSED (arXiv 2509.18606)](https://arxiv.org/abs/2509.18606) is open-vocabulary *detection*; [DGMO (arXiv 2506.02858)](https://arxiv.org/abs/2506.02858) is training-free text-queried diffusion separation; neither conditions on a nuisance reference.)

Institutional deltas:

- **IWAENC 2026 was held Sept 7–10, 2026 in Cremona** ([workshop site](https://iwaenc2026.org/)) — inside/at the S0 cutoff. Individual paper titles are not yet publicly indexed (program page lists sessions only). IWAENC is the flagship AEC venue, so this is the main residual blind spot of this recheck; a targeted scan should be repeated when the paper list appears. The only confirmed Thesis A-adjacent item is the Ontology TSE paper above (class-hierarchy queries — not a reference-conditioning threat).
- **Interspeech 2026 has not yet been held** (late September 2026, Sydney — [site](https://interspeech2026.org/)); its proceedings do not exist. Any Thesis A submission must re-run this recheck against Interspeech 2026 proceedings once available.
- **DCASE 2026 Challenge** ([site](https://dcase.community/challenge2026/)) has **no language-queried separation task** (unlike 2024 Task 9); Task 4 continues Spatial Semantic Segmentation of Sound Scenes (S5) — relevant to Thesis C, not Thesis A. Tasks 3 (semantic acoustic imaging for SELD from spatial audio + audiovisual scenes) and 5–6 (audio QA, moment retrieval) confirm the conditioning-information trend without touching reference-conditioned extraction.
- No AEC-challenge or LASS-style challenge with a personalized/non-speech target track was found for 2026.

---

## 5. Does the memo's Thesis A judgment still hold? (point by point)

| Memo claim (Thesis A / §4) | Recheck result (2026-09-13) |
|---|---|
| "Novelty risk high for architecture alone; AEC, personalized AEC, informed separation, negative exemplars, attention conditioning already supply much of the structure." | **Holds, slightly stronger.** 2026 added more same-structure prior art (E2E-AEC attention alignment, RIR-prompt conditioning, noisy positive/negative enrollment comparison), all in speech/AEC space. Cross-attention to a music reference is still not a scientific advance by itself. |
| "Need a current nearest-neighbor search including full-band/non-speech AEC." | **Done; no such system found.** Full-band now means 48 kHz speech AEC (AEC-Challenge 2023 corpus, EchoFree). Non-speech near-end targets remain unprotected by the AEC literature. |
| "…and target-correlated interference." | **Done; no direct prior art found.** Closest analogs are double-talk AEC and PMQ wrong-query robustness — neither uses an aligned, event-correlated nuisance reference for a non-speech target. |
| "Recheck 2026 open-vocabulary, multimodal, reference-aware systems." | **Done.** No new system in the 09-10→09-13 window; the 2026 systems (USE, FlowSep 2, Ontology TSE) are class/text-clue-conditioned, none with an aligned nuisance-reference interface. |
| Reviewer-objection answer: equal-budget closest baselines + real conditioning failure + cross-domain evidence. | **Unchanged and still necessary.** The new AEC items (E2E-AEC, RIR-prompt) should be added to the candidate adapted-baseline list for S3. |

**Net effect: none.** The memo's Thesis A section needs no revision on the basis of this recheck. The two actions it mandates going forward: (a) re-run this check when IWAENC 2026 paper lists and Interspeech 2026 proceedings become public, and before any submission; (b) cite and differentiate the new structural analogs (2502.16611, 2509.08292, 2601.16774, 2505.19480) in any written Thesis A material so the nearest-neighbor claim is current.

---

## 6. Method, coverage, and limitations

**Method.** arXiv abstract pages and search/listing UI (curl), arXiv advanced search with date filters (Sept 1–13 and Sept 4–13, 2026), arXiv API (blocked by rate limits this session), conference websites (IWAENC 2026, Interspeech 2026, DCASE 2026, ISCA archive), and general web search where it recovered. Every claim above is anchored to a link; "verified from abstract" means the arXiv abstract page was fetched and parsed on 2026-09-13.

**Limitations, stated honestly:**

- **Paid full texts were not accessed.** IEEE Xplore–hosted items (e.g., the personalized-AEC-track challenge report, Deep Adaptive AEC) were not re-pulled; ISCA-archive PDFs were not re-fetched this session. This recheck is abstract/web-level and complements, not replaces, the LITERATURE_MAP's deeper inspections.
- **IWAENC 2026 paper-level search was not possible** (no public paper index at recheck time). This is the largest known blind spot; the Ontology TSE paper is the only Thesis A-relevant IWAENC 2026 item confirmed, via its arXiv comments field.
- **USE full text** could not be re-inspected (arXiv HTML renders the abstract only this session; PDF not parsed).
- **Search-engine instability**: arXiv search and the arXiv API returned intermittent rate-limit (429) and bad-request responses during the session; several queries were reformulated and rerun. The Sept 4–13 sweep used "separation" in all fields with local audio-keyword filtering, so a paper outside those terms' reach could in principle have been missed; title-level recall for "audio | sound | speech | music | echo | acoustic | …" within that window was checked over the full result pages returned (pages 1–2 for Sept 9–13, page 1 for Sept 4–8).
- **Semantic Scholar API** was rate-limited and not used; Google Scholar was not queried.
- Per LITERATURE_MAP §9 conventions: repository availability or acceptance notes were read from public pages on 2026-09-13; nothing was downloaded or reproduced.
