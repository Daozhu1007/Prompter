# RF-2 Evidence Notes

Prompter Re-Founding · Round RF-2 · 2026-09-14
Sources, product observations, and uncertainties behind `RF-2-PRODUCT-MOVIES.md`, `RF-2-COMPETITIVE-INTERACTIONS.md`, and `RF-2-PRODUCT-GRAMMAR.md`. RF-2 is bounded by design (RF-2 §13): **~30 external sources** plus the repository's own prior evidence. Grades: **A** = official doc/current product page fetched in full; **B** = credible hands-on/press, or official page partially retrieved; **C** = snippet-level or inferred.

---

## 1. Method

- Three bounded web sweeps (frontier assistants; AI builders' recovery UX; folder tools + student AI), each capped at ~10 sources, run 2026-09-14. No purchases, no logins, no paid-tier hands-on. Product behavior is described from public documentation and credible secondary accounts — it is *documented behavior*, not a lab benchmark.
- Reddit thread bodies were bot-blocked on direct fetch; community evidence is snippet-grade (C) and used only to corroborate patterns visible in official docs.
- Movie A/B/C scenarios inherit RF-1's evidence base (`RF-1-EVIDENCE-MANIFEST.md`; IDs like `HOME-01`, `BUILD-01`, `OFF-17` resolve there). No new scenario research was done.
- Internal evidence (legacy Prompter behavior, prior evals) was read from this repository directly; paths below.

## 2. External sources — frontier assistants (sweep 1)

| # | Source | Grade | Used for |
|---|---|---|---|
| 1 | help.openai.com/en/articles/10119604 (Work with Apps on macOS) | A | Reads only specific open windows (IDEs/editors/terminals), last ~200 lines, per-app manual connect; diffs for IDE files only |
| 2 | help.openai.com/en/articles/11752874 (ChatGPT agent) | A | Agent mode retired (~Aug 2026), replaced by ChatGPT Work + cloud browser |
| 3 | help.openai.com/en/articles/20001280 (cloud browser) | A | Cloud computer; never touches local disk; pauses for sign-in/consequential actions; “check the result… before relying on it” |
| 4 | support.claude.com/en/articles/14128542 (Claude Cowork computer use) | A | Desktop app operates the machine (beta, Pro/Max); per-app approvals; background operation on macOS 15+; safeguards “aren't perfect,” user is backstop |
| 5 | claude.com/blog/dispatch-and-computer-use | C | Same capability framed for Cowork + Claude Code |
| 6 | support.google.com/gemini/answer/15719111 (Deep Research) | A | Upload/connector-fed material; research plan reviewed by user before running |
| 7 | support.google.com/gemini/answer/16316416 (scheduled actions) | A | Recurring prompts/reminders, not local automation |
| 8 | support.microsoft.com Copilot Vision | A | “A second set of eyes… answer questions and guide you” — advisory posture; shared-screen only; 47h retention |
| 9 | cnbc.com/2025/10/16 (Copilot Actions) | B | Local-file actions: disabled by default, sandboxed desktop, take-over button |
| 10 | blogs.windows.com Windows Insider (Dec 2025) | C | Copilot text editing in Vision sessions, Insiders rollout |

Cross-sweep conclusion (recorded in competitive doc §5.1): all four assistants end the turn with an answer; execution exists only in Claude Cowork (paid, beta) and opt-in Copilot Actions; **verification is nowhere anyone's job.**

## 3. External sources — AI builders & recovery (sweep 2)

| # | Source | Grade | Used for |
|---|---|---|---|
| 11 | docs.lovable.dev/features/projects/chat.md | A | “Try to fix” = log-driven single-shot; 10 free fixes/24h, then credit-billed |
| 12 | docs.lovable.dev/prompting/prompting-debugging.md | A | Official warning: “Repeated blind fixes tend to pile up code that hides the real problem” |
| 13 | docs.lovable.dev/features/projects/history.md | A | Per-version diffs; partial revert “No”; credits not refunded; “Cannot revert this far back”; **restore is code-only, not database** |
| 14 | support.bolt.new rollback-backup | A | Visual timeline, preview-before-restore, bookmarks; restore doesn't touch Supabase data |
| 15 | support.bolt.new troubleshooting | A | Broken generations → behavioral advice, no auto root-cause |
| 16 | v0.app/docs | A | Every change a diffable version; auto-diagnose-fix; “Fix with v0” sends logs and applies fixes; agent screenshots its own work; fixes metered, unedited-code-only |
| 17 | docs.replit.com/replitai/agent + /billing/ai-billing.md | A | Checkpoint = billing unit per completed request; self-tested work; no rollback/refund/human path on failed fixes |
| 18 | docs.replit.com/learn/build-with-agent.md | A | Official advice to checkpoint “when the app is worse than before” |
| 19 | docs.replit.com task-system | A | Background tasks in isolated copies; Apply/Dismiss containment |
| 20 | code.claude.com checkpointing + permissions | A | Diff-before-apply; `/rewind` (code/conversation/both); doesn't track bash-modified files; Git assumed backstop |
| 21 | axonbuild.com Bolt write-up | B | Files-only restore corroborated |
| 22 | fiverr.com gig categories (lovable-app / fix-lovable / lovable-bug-fix / lovable-app-fix) | C | Dedicated fix-my-builder-app market: ~$20–$500 |
| 23 | r/nocode “$700+ testing 11 AI app builders”; r/vibecoding; r/buildinpublic; r/replit “Buyer Beware”; r/lovable “hire dev?” | C (all) | Fix-loop burn, credit complaints, exit debates — corroboration only |
| 24 | forasoft.medium.com agency guide | C | Realistic freelance fix jobs $50–$500 |

## 4. External sources — folder tools & student AI (sweep 3)

| # | Source | Grade | Used for |
|---|---|---|---|
| 25 | learn.microsoft.com PowerToys PowerRename | A | Names/attributes/EXIF only; never reads document contents; user constructs rule; preview + Explorer undo; MS suggests asking Copilot to write the regex |
| 26 | support.apple.com Finder batch rename | B | Name-pattern formats only, no content reading |
| 27 | support.apple.com Photos duplicates | B | Content-based detection for images; human taps Merge; never auto-decides |
| 28 | windowscentral.com File Explorer AI actions | B | Single-file read into chat pane; no bulk operations |
| 29 | support.microsoft.com Copilot in OneDrive (A) + digitaltrends.com on “Copilot Suggested Rename” (B; M365 roadmap ID 564909) | A/B | The one shipped content-based naming suggestion: per-file, OneDrive web, accept/reject each; no folder-wide preview/rollback (as reported into 2026) |
| 30 | blog.google NotebookLM student features (Sep 2025) | A | Source-grounded study artifacts; no deadlines, no scheduling, no unprompted rubric-vs-brief contradiction |
| 31 | openai.com ChatGPT Study Mode | A | Socratic; “pushes back on just do it for me”; tutors in place, no project sequencing |
| 32 | gemini.google release notes (Guided Learning) | B | Tutor, not project manager; free AI Pro for students is distribution |
| 33 | University of Melbourne / Monash / ECU AI-acknowledgement pages | B | Student-written disclosure declarations are the 2026 norm |
| 34 | support.cadmus.io generative-AI declaration | A | Platform records the student's own confirm actions; “does not detect or infer actual AI usage” |

Google Photos storage-manager behavior and Bulk Rename Utility/Adobe Bridge details are grade C (inferred from long-standing behavior; official pages unreachable this session) and carry no load-bearing claim.

## 5. Internal evidence (repository, read directly)

- **Legacy interaction model:** `README.md` (artifact-ending positioning; 4-step loop); `src/lib/schemas.ts:668` (phase machine); `src/lib/llm/prompts/ask-policy.ts` (“Unknown ≠ Ask”; SAFE-DEFAULT TEST); `src/lib/constants.ts` (`DEFAULT_QUESTION_CAP = 12`, stall breaker, 8192 structured-output budget); `.auq-live-eval-results.md` (real verbatim AUQ questions, quoted in the movies doc's legacy sections); `docs/pv0/evidence/caseP/B/PROMPTER-ARTIFACT.md` + `src/lib/compiler/render.ts` (real artifact skeleton, authority-protocol line).
- **No execution verification in legacy:** Astra review — “The product does not verify that the user's actual task succeeded… its main success state is still being ready to ask another AI to do the work” (`docs/reviews/ASTRA-PROMPTER-PASS2/3`).
- **Prior-round verdicts inherited:** Astra strategic review (verdict C; “built too much around deciding when to ask”); PV-0A (“thin support captured all observed value”); PV-0A.1 (shipped engine B0 failed both open-ended real cases — 0 content at the 300 s ceiling); PV-1 (`CONTINUITY_NOT_DIFFERENTIATED`; verbatim rules load-bearing, compact kernel lossy); AUQ-3.3 (extra asks ratify defaults).
- **RF-1 constraints applied:** the five cross-scenario constants; anti-scenarios #1, #3, #6, #7, #8, #9, #13 shaped cut design (each mapped in `RF-2-PRODUCT-MOVIES.md` §2); the “fair witness with hands” reading (`RF-1-OPC-DECOMPOSITION.md` §6).
- **Terminology note:** “See → Move → Verify” does **not** appear anywhere in the repository before this round (grepped docs+src); it is new coinage from the RF-2 brief. The grammar round therefore evaluated it fresh and amended it (§3 of the grammar doc).

## 6. Uncertainties, caveats, and known gaps

1. **Documented behavior ≠ tested behavior.** All competitor observations come from public docs/secondary sources as of 2026-09-14. Paid-tier hands-on behavior (Cowork quality, v0 fix success rates) was not probed, per the RF-2 no-spend rule. Cowork's real-world Movie-B competence is therefore *plausible*, not measured — this weakens K1's strawman but strengthens its trend.
2. **Snippet-grade items carry no load.** Fiverr pricing, Reddit complaint patterns, Google Photos mechanics, and BRU/Bridge details are corroborating color. The competitive conclusion (verification gap; monetized fix loops; code-only rollback) rests on A-grade official docs alone.
3. **The movies are staged competence by design, and RF-2 did not test feasibility** (K2, the strongest kill). Every extraction beat — convention inference, two-line root cause, recording-minute requirement, real-paper finding — is asserted, not demonstrated. The grammar's trust contract raises the cost of a mis-reading: one dishonest-feeling “已核验” outweighs nine good movies.
4. **Latency numbers are illustrative.** Timestamps exist to test pacing, not to promise engineering targets; Movie C's 2:30 full-material read (including a 90-minute transcription) is explicitly flagged as the most staged beat in the document.
5. **Copilot Suggested Rename rollout status** is roadmap/press (B): it may be broader or narrower than described by the time this is read; the load-bearing point (per-file suggestion, cloud client, no folder-wide preview/rollback) is stable across reports.
6. **Chinese-market substitutes were not swept.** 豆包/Kimi/通义 and the WeChat file ecosystem (where Movie A's files actually come from) are absent from the benchmark; the founding user's actual alternatives may differ from the US-centric set. Gap inherited from RF-1's US/UK-heavy evidence base, flagged there too.
7. **The response form in the Owner pack is untested instrument design** — question wording may itself bias the Owner's reactions; treat first reactions as data, not verdicts.
8. **One deliberate asymmetry:** movies cast trusting users (all access granted); the refusal branch appears only in Movie B's cross-cut. Real adoption will not look like the movies' Frame 0. Recorded as §11.6 of the movies doc rather than smoothed over.
