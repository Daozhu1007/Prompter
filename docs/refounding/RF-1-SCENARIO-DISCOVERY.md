# RF-1 Scenario Discovery

Prompter Re-Founding · Research round RF-1 · 2026-09-14
Companion documents: `RF-1-CANONICAL-SCENARIOS.md`, `RF-1-OPC-DECOMPOSITION.md`, `RF-1-ANTI-SCENARIOS.md`, `RF-1-EVIDENCE-MANIFEST.md`.
Evidence IDs (`OFF-01`, `HOME-07`, `ABAN-01`, `L-05`, …) resolve in the manifest.

---

## 1. Executive Findings

**The problem the Re-Founding hypothesis names is real, recurring, and visible far outside the founder's bubble.** Across ~150 public sources in six ordinary-life domains, people repeatedly describe exactly this shape: *they know the result they want, but they do not know what to do next* — which letter to answer first, whether to pay or dispute, which of two disagreeing tools to believe, whether the thing AI built can be saved, whether it is safe to let anything touch their files, when to stop researching and decide. The pattern holds for a salon owner, a bookkeeping firm, a grieving executor, a teacher of nine years, a pregnant non-technical homeowner, and a founder whose AI builder ate two months of work.

**But the missing thing is usually not intelligence, and not planning depth.** Across clusters, what people actually lack is:

1. **Eyes on their actual material** — generic chatbot answers fail at the last mile because they cannot see the letter, the library, the broken project, the receipts (`HOME-10`, `OFF-07`, `HOME-07`).
2. **A safe way to act** — the blocking fear is irreversible damage: delete the wrong photos, let AI touch the inbox, write to the real ledger (`HOME-01`, `HOME-05`, `OFF-06`).
3. **A trusted verdict** — "is this right?", "is it actually fixed?", "is this done?" — communities explicitly refuse to provide it for AI output, and vendors are conflicted (`HOME-07`, `BUILD-01`, `BUILD-04`).
4. **Sequencing under real-world constraints** — deadlines, institutions that demand documents in order, escalation paths nobody knows exist (`OFF-01`, `OFF-04`, `LIFE-16`).

**The Next-Move layer already exists as paid human labor.** Wedding coordinators ("listen to what the two of you want, and then make it happen" — `LIFE-18`), patient advocates, professional photo organizers who show up in Reddit threads (`HOME-01`), bookkeepers, probate attorneys, and an entire Upwork niche of "Lovable fixers" (`BUILD-20`) all monetize exactly this function. People pay for it when stakes are high. That is strong demand evidence — and a substitute threat.

**Trust, not capability, is the binding constraint.** Pew (2026, independently re-verified): 51% of US adults never use chatbots; among non-users, "not interested" (60%) and privacy (54%) and accuracy distrust (45%) all outrank "don't know how" (29%). Forced/ambient AI actively repels (Windows Recall retreat, Copilot non-usage — `ABAN-05/06`). Meanwhile people who DO adopt report real value (49% use; 73% of ChatGPT messages are non-work — `ABAN-02/08`). The market for an executive layer is therefore *not* "everyone who can't use AI" — it is the subset who want the outcome enough to grant access, which is narrower and skews capable.

**Ordinary chatbots already win the routine class.** The best single external datum: an EEF randomized trial (259 teachers) found ChatGPT **plus a short usage guide** cut lesson-planning time 31% with no detectable quality drop (`EDU-14`). A two-page guide — thin support — unlocked most of the value. This matches the owner's own PV-0A finding that "thin support captured all observed value." The residual that chatbots do not solve is everything *after* the first result: verification, sequencing, recovery, safe execution on real material.

---

## 2. Research Method

- **Zero-interview, public-evidence + existing-history only.** No participants recruited, nobody contacted. Reddit users were read, never messaged.
- **Track A (outside world):** six parallel evidence sweeps across deliberately different domains — office/paperwork/small-business admin (OFF), everyday home computing (HOME), education + job seeking (EDU), creators/family/life admin (LIFE), AI abandonment/failure (ABAN), and non-programmers building with AI tools (BUILD). Each sweep searched, then opened and read full pages; a search snippet alone was never treated as proof. Reddit full text was read via the public Arctic Shift archive where direct fetching was blocked; inaccessible sources (Trustpilot, G2, The Student Room, LinkedIn, app stores) are recorded as leads, not evidence.
- **Track B (owner's OPC workflow):** read-only inspection of 11 local repositories (Prompter, RhythmAlign, RhythmAlign-Research, SkyScript, AccoTact, FluentMai, FactoryEnhancePlan, KeanSeatsCatcher, DSColorSteel.com, maimaidx-prober, LimitPractice), including git histories, `Prompt\` task-brief folders, ADRs, eval reports, preregistrations, and preserved owner-typed specs. Decomposed in `RF-1-OPC-DECOMPOSITION.md`.
- **Verification:** two load-bearing sources were independently re-fetched during synthesis (Pew 2026 numbers; EEF trial) and one quote's attribution was corrected (ABAN-09 is a quoted passage inside an HN comment).
- **Totals:** ~117 sources opened (full text), ~32 snippet/title-level leads, 11 local repos. Full lists with grades in the evidence manifest.
- **Known biases:** English-language and US/UK-heavy; Reddit skews tech-adjacent; the owner's local context (Chinese factory bookkeeping) is under-represented in public evidence and is instead covered by Track B.

---

## 3. Raw Scenario Inventory

40 curated scenarios (84 were captured raw; near-duplicates merged). Format: who · want · current workaround · friction · why current AI usage fails · evidence. Missing-element tags: [begin] where to begin, [material] what material matters, [tool] which tool, [can-it] whether AI can do it, [delegate] what to delegate, [human] what must stay a human decision, [research] whether research is needed, [trust] whether output is trustworthy, [review] how to inspect/review output, [execute] how to safely execute, [after-fail] what to do after failure, [stop] when to stop, [drift] the goal itself changed.

**OFF — paperwork, institutions, small business**

1. **F1 student, $58K ER bills.** Beat a "pre-existing" denial; 9 bills still arriving; arbitration opt-out deadline in 3 weeks. Workaround: filed first appeal alone, lost, now crowdsourcing on Reddit. Friction: deadlines, insurers, hospitals, lawyers must be sequenced; nobody owns the case. AI fails: a chatbot drafts letters but cannot hold the case, watch the clock, or know which channel (hospital billing dept should appeal) is the live fix. [begin][material][delegate][human][stop] — `OFF-01`
2. **IRS CP2000 notice.** Pay $6,438, dispute, or amend? Wrong move burns the deadline window; penalty-abatement rules differ per penalty type. Workaround: screenshots to Reddit 24 days before deadline. AI fails: pay-vs-dispute is a consequential fork needing grounded rule knowledge; generic answers risk real money. [human][research][execute][stop] — `OFF-02`, `OFF-03`
3. **IRS payment plan, every channel failing.** Portal down for a month, 2-hour holds then disconnection, levy threat Monday. A commenter reveals Form 9465 by certified mail — which the couple had never heard of. AI fails: after failure, the fallback (paper form, certified mail) is tribal knowledge. [after-fail][execute] — `OFF-04`
4. **Salon owner, tax terror.** "I don't know what to do. I'm scared I'm going to be sued and taken to jail." Venmo/Square records unsorted since opening. AI fails: she needs a *bounded first move* (export histories, hand to an enrolled agent) plus calm calibration of actual risk — a chatbot answer cannot carry the fear or the consequences. [begin][delegate][human] — `OFF-06`
5. **Bookkeeping AI made it worse.** Cleaning-company owner followed ChatGPT's Square-clearing-account advice; it caused reconciliation issues; now deleting duplicates monthly and offering strangers money to help. AI fails: no way to validate advice against a live 3-system integration before applying it. [trust][review][can-it] — `OFF-07`
6. **Mobile welder's receipt pile.** "My accountant wants clean documents, not 200 blurry photos texted over one at a time." Evenings lost converting one-by-one; categorization at tax time is "a memory test." AI fails: the conversion is solved; the *gathering, structuring, and habit* is not. [tool][delegate][execute] — `OFF-08`
7. **Document chaos, no system sticks.** Invoices/receipts/contracts across computer, email, cabinet, cloud; tried folders + Drive + paper simultaneously. Top comment: "the problem isn't the tools, it's that you haven't committed to ONE system." A bookkeeping firm variant: chasing ~24 clients' monthly documents through email strings. AI fails: choosing and *sticking to* one process is a coordination problem, not a knowledge problem. [begin][tool][execute] — `OFF-09`, `OFF-10`
8. **Sold car that won't go away.** Filed the Release of Liability same day; toll violations keep coming; NRL filed, records pulled, toll disputes, complaints, involuntary-transfer form faxed — still stuck. AI fails: multi-agency sequencing with no visible end-state; each next step is tribal knowledge. [after-fail][tool][stop] — `OFF-11`
9. **Farmers-market licensing.** "I have no idea what I need to do (and Google hasn't been much help)." A knowledgeable local assembled the checklist (producer certificate, seller's permit, cottage-food permit, health permit, insurance). AI fails: obligations are scattered across federal/state/county/market layers; no ordered path exists to be found. [begin][material][research] — `OFF-12`
10. **First business purchase.** Chef buying a pizza shop; seller "can provide no recent financials": "I guess im just lost on my next step to take." Already pulled agency records; needs due-diligence sequence and what evidence is sufficient before $375K. AI fails: due diligence is a multi-document, multi-agency investigation with a suspicious narrative to test. [begin][material][research][human] — `OFF-13`
11. **Security-deposit fight.** "Should I send a formal demand letter, or is this straight to small claims court territory?" Second case: did everything right (certified letter, filing, postmark evidence) and is now emotionally done ("i really dont even care about the money"). AI fails: statutory deadlines + evidence timelines + escalation + attrition; the win condition includes *knowing when to stop*. [research][material][stop][execute] — `OFF-14`, `OFF-15`, `OFF-16`
12. **The $900 denial, too small for a pro.** "How do I, the Individual who knows nothing about my care, argue that this was necessary? The cost isnt big enough to hire someone for." Actual fix (provider corrects the claim code) was knowledge OP had no way to reach. Second case: insurer "can't find" a tracked appeal while the 30-day clock runs; escalating by faxing "5x a day, everyday." AI fails: grounded code-level knowledge + process state the person cannot hold alone. [begin][material][delegate][after-fail] — `OFF-17`, `OFF-18`
13. **AI created a new obligation.** "ChatGPT... just informed me that I'm supposed to register as a foreign entity in every state I work more than 3 gigs in. Is that true?... how are people supposed to know this stuff?" Commenters flag overstatement; OP must now research a lawyer. AI fails: generated the problem, then cannot be trusted to bound it. [trust][research] — `OFF-19`

**HOME — ordinary computer work**

14. **Ten years of photos, full phone.** Pregnant, non-technical: "How do I even begin organizing and backing up photos from the past 10 years?" Doesn't understand delete-from-phone-vs-iCloud; commenters sell contradictory fixes (NAS / thumb drives / paid iCloud / hire an organizer). AI fails: the job is coordinating backups, tools, and deletions safely — nobody in-thread even suggests AI. [begin][tool][human][execute] — `HOME-01`
15. **Dedupe results nobody trusts.** 4,000 iCloud photos + old copies; dupeGuru caught 1,700 (expected ~4,000), second tool added 18 including false positives; now hand-checking filenames, terrified of deleting keepers. AI fails: two single-purpose tools ran fine; the missing piece is judgment about *which results to trust and what next*. [tool][trust][review][execute] — `HOME-02`
16. **A decade of files.** ~50% estimated trash; tried Johnny.Decimal, abandoned: "I found it hard to recall later where I had put what." Commenters offer opposing philosophies; one promises "AI file management will do all the work" — a promise, not a method. [begin][material][stop] — `HOME-03`
17. **Receipts, returns, warranties across four media.** "My receipts are spread between emails, screenshots, paper slips and random folders." Everyone invents a fragile private system (shoeboxes, magnets on garage doors). AI fails: cross-media reconciliation and live-deadline tracking is continuous work, not a question. [begin][tool][delegate] — `HOME-04`
18. **90,000 emails.** "How do I even begin to clean this up?!" Real things were missed. One commenter suggests Claude-with-Gmail access; another: "Don't do this. Don't allow any AI access to your shit." AI fails: the access-and-preview problem — bulk action on the most sensitive inbox with no way to see what would be deleted. [begin][can-it][trust][execute][human] — `HOME-05`
19. **Inherited spreadsheet monster.** "I spent hours just trying to make sense of it before I could even start my analysis." Advice ranges from rebuild to "have Claude do a full audit... save a copy"; a skeptic: AI audits are "Lazy. No guarantee its right." AI fails: even when AI summarizes, someone must decide what's load-bearing; fear of breaking live dependencies blocks action. [begin][review][trust][execute] — `HOME-06`
20. **ChatGPT's plan, stuck at step 3.** Home user built a TV price tracker with ChatGPT; step 3 throws a formula error; asked r/excel to check ChatGPT's instructions — moderators removed the post: "r/Excel does not fix ChatGPT solutions." AI fails: the purest Next-Move gap in the corpus — AI produced a plan, the person can't execute past step 3, can't judge the plan, and humans refuse to look. [trust][review][after-fail][stop] — `HOME-07`
21. **The lawyer who can't use cloud AI.** Multi-GB client CSVs + confidentiality rules → her engineer husband built her a local-model desktop tool with visible SQL and "the original file is never modified." AI fails: privacy boundary → an entire product was invented by one household to close it. [can-it][delegate][review][execute] — `HOME-08`
22. **Runaway automation nobody consented to.** OneDrive Known Folder Backup silently uploaded ~400GB of RAW files and moved them out from under Lightroom; ~10 hours to manually recover. A scanner bounce created a 50,000-email loop; the non-technical office worker asks for "technical words I can use with my IT department." AI fails: undoing a bulk operation the system fought back against; no mental model of what happened. [after-fail][execute] — `HOME-12`, `HOME-15`
23. **Purchase-research paralysis.** "There's a lot of options and it can get really overwhelming... How do you decide what to buy?" Corroborated: "I over-research everything to the point that I... just don't buy." AI fails: the missing artifact is a stopping rule — "your shortlist and the reason to stop" — a decision, not information. [stop][research][trust] — `HOME-13`, `HOME-14`

**EDU — teachers, learners, job seekers**

24. **Teacher, AI-distrustful, guilty.** "Snowed under... overwhelmed by the planning." Uses Gemini/ChatGPT but school mandates Copilot ("I find copilot rubbish"); peers warn pupils will notice; "You have to know what you are doing to spot when it gives you random shit"; "it feels like cheating." AI fails: inspection burden + tool mandates + moral load. [tool][trust][review][human] — `EDU-09`
25. **Total planning paralysis.** Nine-year teacher post-leave: "I half plan multiple lessons or just stare blankly at a screen for hours." The forum's answer is a decision recipe ("Use ChatGPT!... whatever you come up with will be good enough") — not a better generator. AI fails: knowing the outcome but not the content decision; no stopping rule. [begin][material][stop] — `EDU-11`
26. **The teacher who built his own tool.** ECT at 40: "The volume is relentless; I was spending entire weekends just trying to get through the week ahead"; generic AI gives "a text outline that you still have to turn into actual resources." Predicted the trap: "as much time telling the tool what to plan, and checking and refining, as... planning." [can-it][review][tool] — `EDU-10`
27. **20 hours a week, silence back.** "I spend over 20 hours a week searching, tailoring my resume, and submitting applications, only to receive minimal responses." AI fails: no feedback loop; which postings are real/worth it is unknown. [research][after-fail] — `EDU-02`
28. **250 automated applications.** Engineer's pipeline: "soul-crushing cycle of copying and pasting"; feared hallucinated requirements; "Nothing worse than wondering 'did that email actually go through?'" Scraping failed; hand-copied HTML. AI fails: safe execution + send-verification, not drafting. [execute][trust][after-fail] — `EDU-08`
29. **CV after a 10-year gap.** "I need help, all I have are my gcses and that's it." A stranger teaches the executive move: start from "what are they looking for?" AI fails (2023, pre-ChatGPT — and still): which of a life's activities count as evidence for this goal. [begin][material] — `EDU-13`

**LIFE — creators, family, life events**

30. **Reseller cross-listing.** Keep one inventory live on 4 marketplaces; delist instantly on sale; new platform policies criminalize clumsy sync. AI fails: per-platform rules + account-risk + continuous state. [tool][execute][after-fail] — `LIFE-25`, `LIFE-26`
31. **Etsy solo operator.** 100+ listings need SEO-rewrites; Star Seller requires 95% first-message response within 24h; generic AI output "customers ignore." AI fails: orchestration across many items + SLA + brand voice, not one-shot text. [tool][trust][review][delegate] — `LIFE-27`, `LIFE-24`
32. **Wedding planning without a decision order.** "HELP!!! I don't even know where to begin planning a wedding." And the top-voted answer to "give me an app": hire a coordinator, whose job "is to listen to what the two of you want, and then to make it happen." AI fails: sequencing consequential human decisions under family/vendor pressure; apps do checklists, not judgment. [begin][human][delegate][stop] — `LIFE-01`, `LIFE-18`
33. **The newly named executor.** Grieving child must sequence: will access needs a death certificate; banks need probate; probate needs documents; grief has deadlines. "I needed a death certificate to even get access to the will." AI fails: institution-ordered maze with no shared process state. [begin][material][delegate][execute] — `LIFE-05`, `LIFE-06`, `LIFE-16`
34. **Eldercare POA fear.** Caregiver with 15-year-old POA documents: "I'm terribly frightened I'm going to mess something up and mess up her benefits." Quoted $400–700/hr for an elder-law attorney. AI fails: jurisdiction-specific, consequential, low-error-tolerance — and the human is terrified of delegating. [can-it][human][execute][trust] — `LIFE-02`
35. **Move/declutter: where do I even start.** Three independent Mumsnet threads across three years: "where to start with decluttering with impending move... I feel a bit overwhelmed!" [begin][stop] — `LIFE-07`, `LIFE-08`, `LIFE-09`
36. **School-forms chaos.** "I've already had over 10 emails since Tuesday with reminders, things we need to do together." Forms scattered across apps/portals/paper. [begin][material][execute] — `LIFE-10`, `LIFE-11`
37. **Household decision load.** "The hardest part of cooking is often the mental load of 'what am I going to eat?'"; "planning a meal every night of the week is nearly impossible." ChatGPT already generates preference-aware meals — "what he's really missing is integration with grocery execution." Plus subscription cancellation: hostile flows, fear of giving an agent phone authority. AI fails: decision fatigue + execution, not information. [delegate][execute][human] — `LIFE-13`, `LIFE-14`, `LIFE-19`, `LIFE-21`

**BUILD — non-programmers building/automating with AI**

38. **The agent that ate two months.** "Agent has cost me 2 months of work" — AU$14,000 spent; believed Git sync + checkpoints protected her; Git was never actually synced. AI fails: she had no verification ritual for the agent's claims ("connected/synced") and no recovery playbook. [trust][review][after-fail][execute] — `BUILD-01`
39. **Silent breakage, total panic.** OpenAI deprecates DALL-E 3; a working business scenario dies with `[400] style: Unknown parameter`: "I don't know what to change 'cause I don't understand what's wrong... do I have to redo my scenario completely from scratch?" (Answer was one dropdown.) AI fails: post-failure scope estimation — the person can't tell a 1-line fix from a rebuild. [after-fail][review][stop] — `BUILD-04`, `BUILD-05`
40. **"I am lost and don't know where to start."** Seller knows the outcome exactly (ChatGPT writes product descriptions into WooCommerce) but cannot map it to triggers/actions; another builds a script with ChatGPT that works but won't fire — the deploy/trigger model defeats them. AI fails: want→mechanism translation and the last mile of *running* the thing. [begin][tool][execute] — `BUILD-06`, `BUILD-07`
41. **Non-technical builders after the first result.** The PM who invented her own executive layer (PRDs, tiny increments, fearless reverts: AI is "a junior dev with outstanding syntax knowledge but terrible judgment"); founders who "literally don't speak the language these tools expect"; the Lovable quitter ("endless circular loop of fixing things that it kept saying were fixed"); the non-dev who "can't find where my backend lives"; the 80% wall → Fiverr hand-off. An entire paid fix-it niche exists (`BUILD-20`). AI fails: everything after the demo — verify, diagnose, sequence, exit. [trust][review][after-fail][delegate][stop][drift] — `BUILD-08`, `BUILD-09`, `BUILD-14`, `BUILD-15`, `BUILD-16`

**Cross-domain meta-evidence (abandonment/failure patterns)**

- **The blank page:** "beginners have unknown unknowns... they don't know what to ask" (quoted commentary, `ABAN-09`); "an oracle that knows all answers is useless if you don't know what to ask" (`ABAN-10`).
- **Half of adults never start — and it's not skill:** not interested 60% > privacy 54% > accuracy 45% > know-how 29% (`ABAN-01`).
- **The evaluation chasm:** "I'm hesitant to use ChatGPT whenever I really want the information to be correct" (`ABAN-17`); confident wrong answers experienced firsthand (`ABAN-12`); over-trust at the opposite pole (`ABAN-13`).
- **Walls of text:** "too verbose and very hard to skim through... easily four times longer" (`ABAN-11`).
- **The interrogation problem:** "How do I make GPT-5 stop with these questions?" (`ABAN-14`) — the AI asks the user questions the user cannot answer; power users invert the interface (`ABAN-15`).
- **Forced AI repels:** Recall retreat, Copilot non-usage, GPT-5 silent-model-switch revolt (`ABAN-05/06/07`).
- **The family gatekeeper:** 70-year-olds adopted instantly once a relative installed and framed the tool (`ABAN-22`).

---

## 4. Scenario Clusters

**C1. The Paper Gauntlet.** Multi-institution sequenced processes with deadlines: insurance appeals, IRS notices, DMV/title, executor/estate, eldercare/benefits, licensing, deposit disputes. Signature: no shared process state exists anywhere; institutions demand things in order; the fallback after failure is tribal knowledge (Form 9465 by certified mail); consequences are severe and the "too small for a pro" band ($900–$5,000) is structurally unserved. Dominant missing elements: sequencing, material triage, escalation paths, calibration of real risk, stop rules.

**C2. The Personal Archive.** Years of unorganized personal material plus fear of irreversible loss: photos, files, receipts, emails, passwords, spreadsheets. Signature: tools half-work and are then abandoned because their *results* can't be trusted and nothing sequences them (backup-before-delete, keep-vs-merge judgment). Dominant missing: preview, reversibility, trust in results, human-owned selection decisions.

**C3. Stuck After the First Result.** An AI/tool produced something — a plan, an app, an automation, a script — and the person cannot verify it, fix it, or decide whether to continue: Excel plan stuck at step 3, agent ate the repo, DALL-E deprecation broke a business flow, Lovable fix-loops, Apps Script that "works but won't fire." Signature: the first result is easy; everything after (is it right? how big is the break? fix, roll back, pay, or quit?) is unserved — vendors are conflicted, communities refuse ("r/Excel does not fix ChatGPT solutions"), and an ad-hoc paid fixer market fills the gap. Dominant missing: verification, plain-language diagnosis, safe recovery, escalation/exit judgment.

**C4. The Recurring Small-Operator Process.** Solo businesses whose real problem is *running a process*: month-end document packages, client document chasing, cross-listing sync, Etsy stack. Signature: high frequency, real money, a downstream professional (accountant/bookkeeper) who wants structured input; habit and completeness — not knowledge — are the failure points. Dominant missing: continuous state, completeness checking, review-first execution, hand-off packaging.

**C5. Judgment Before Generation.** Teachers, job seekers, creators, buyers, cooks: generation is solved; selection, sequencing, and standard-setting are not. "Total planning paralysis," purchase-research paralysis, wedding decision order, meal decision load, CV-after-gap. Signature: the person can already get infinite good output; what they lack is the *decision recipe* — what matters, in what order, and when to stop. The EEF trial proves a thin guide unlocks this class.

**C6. The Trust Chasm.** People who don't use AI at all, refuse access, or over-trust: Pew non-users (indifference + privacy + accuracy distrust), the 90k-email "don't allow any AI access to your shit," the lawyer's confidentiality wall, the bookkeeping subreddit's AI ban, Recall/Copilot backlash, over-trusting relatives. Signature: the binding constraint is not capability; it is legible boundaries, preview, provenance, and reversibility — or nothing happens at all.

**Cross-cutting finding:** the same four deficits recur in every cluster — **eyes on material, safe action, trusted verdict, sequencing** — and the human world already staffs all four with paid roles (coordinator, advocate, organizer, fixer, bookkeeper). Track B shows the owner independently built the same four functions for himself (see `RF-1-OPC-DECOMPOSITION.md`).

---

## 5. Serious Candidate Ranking

Rubric 1–5: frequency, pain, process uncertainty, multi-capability need, iteration value, five-minute magic, safe-assist feasibility, differentiation vs chatbot, differentiation vs vertical SaaS, early-prototype feasibility, story clarity, expansion potential.

| # | Candidate | Freq | Pain | Uncert | MultiCap | Iter | Magic5 | Safety | vsChat | vsSaaS | Feas | Story | Expand | Σ |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Personal Archive Tamer (photos/files/emails/receipts, preview-first) | 5 | 4 | 4 | 4 | 4 | 5 | 4 | 5 | 3 | 4 | 5 | 5 | **52** |
| 2 | Stuck-After-First-Result Rescue (diagnose AI-built things) | 5 | 5 | 5 | 4 | 4 | 4 | 4 | 4 | 4 | 3 | 4 | 4 | **50** |
| 3 | Paper Gauntlet Navigator (appeals/notices/estate/deposits) | 5 | 5 | 5 | 4 | 4 | 4 | 3 | 4 | 3 | 3 | 5 | 4 | **49** |
| 4 | Small-Operator Month-End (mess → professional-ready package) | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 3 | 3 | 4 | 5 | **47** |
| 5 | Life-Event Coordinator (executor, move, eldercare — Gauntlet family) | 3 | 5 | 5 | 5 | 3 | 3 | 3 | 4 | 4 | 3 | 4 | 4 | **46** |
| 6 | Job-Search Campaign Manager (target→tailor→track→stop) | 4 | 4 | 4 | 4 | 4 | 3 | 4 | 3 | 3 | 3 | 3 | 3 | 42 |
| 7 | Household Running System (forms, meals, subscriptions) | 5 | 3 | 3 | 4 | 4 | 3 | 3 | 3 | 2 | 3 | 4 | 4 | 41 |
| 8 | Teacher Planning Copilot (material-grounded, inspection-first) | 4 | 4 | 3 | 3 | 4 | 3 | 4 | 3 | 3 | 3 | 3 | 3 | 40 |
| 9 | Automation Keeper (Make/Zapier/Apps Script fix-it) | 3 | 4 | 4 | 3 | 3 | 4 | 3 | 3 | 3 | 3 | 3 | 3 | 39 |
| 10 | Purchase Decision Stopper (shortlist + stopping rule) | 5 | 3 | 3 | 2 | 2 | 4 | 5 | 2 | 2 | 5 | 3 | 2 | 38 |

**Strategic judgment (not the mechanical top total):**

- **#1 Archive Tamer** wins on more than score: it is the *trust-building* scenario. Its magic moment (a previewed, reversible bulk action on the user's own files) directly answers the trust chasm, it is feasible for an early prototype (local file access + dry-run), and it is a gateway: once the system has safely touched your files once and shown you a diff, every other scenario gets easier. Its weakness is willingness-to-pay (consumers, episodic).
- **#2 Rescue** is the deepest pain and the clearest paid precedent (fixer niche), and it maps 1:1 onto the owner's lived competence (the OPC loop IS rescuing agent work). But it is noisy: vendor support forums, Discord communities, and freelancers all contest the space, and "rescue" is episodic — hard to retain.
- **#3 Gauntlet** is the highest-stakes and highest-pain, with a brutally underserved middle band (too small for an advocate). It is also the hardest to do safely and honestly: jurisdiction variance, hallucination cost, and the risk of becoming DoNotPay (template mill, regulatory heat). Strategic value: it is the scenario that most needs — and most demonstrates — *sequencing + evidence-sufficiency + stop rules*, the owner's proven strengths. Best entered narrow (one document type, one jurisdiction) with strict human gates.
- **#4 Month-End** has the clearest willingness-to-pay (business money), a built-in downstream ally (the accountant wants this package to exist), and a working local precedent: the owner's own AccoTact/factory line is a year-long rehearsal of exactly this scenario. It is the least "consumer-sexy" and the most obviously real.
- #5–#10 are real but either lower-frequency (#5), contested (#6, #8, #9), already thin-solvable (#7, #10 — ChatGPT + a guide is enough), or strategically adjacent to the owner's past mistakes (#8 teacher market is crowded and the EEF result caps the gap).

**Serious set = #1–#5** (with #5 folded into the Gauntlet family), canonical selection in `RF-1-CANONICAL-SCENARIOS.md`.

---

## 6. What Existing AI Already Solves Well

Honesty section; do not manufacture gaps.

- **One-shot answers on known procedures.** The simple CP2000 case resolved with one competent Reddit-style answer: agree and move on (`OFF-03`); the salon case got a calming one-shot (export histories → enrolled agent) (`OFF-06`).
- **Content generation with the human as judge.** Itineraries (both ChatGPT and Claude produced workable Tunisia plans — `LIFE-28`), recipes (`LIFE-20`, `LIFE-21`), product descriptions from a photo (`LIFE-27`), cover letters for people who just need a draft (`EDU-03`).
- **Guided troubleshooting where the human supplies eyes and hands.** A dead PC fixed over a 6-hour photographed-error loop (`HOME-17`).
- **Routine professional generation + a short guide.** EEF: ChatGPT + guide = −31% planning time, no quality drop (`EDU-14`). Power users hand-build guardrails and are fine (`EDU-15`, `BUILD-08`).
- **Simple conversions and single-purpose tools that work.** JPG→PNG, phone-scan-to-PDF ("that part's solved by literally anything" — `OFF-08`), dedupe scanning itself (`HOME-02`).
- **Steady-state triage with clear rules.** Scheduled Gemini surfacing actionable mail: "It's gotten it right 100% of the time" (`HOME-05`); scheduled AI monitoring as an accepted pattern.
- **Cheap second opinions when the question fits one prompt.** "ChatGPT saved me from spending $600 on a laptop I didn't need" (`HOME-18`).

---

## 7. Where the Executive Layer Appears Valuable

1. **Sequenced multi-party processes with deadlines** (C1): nobody holds the process state; the fallbacks after failure are invisible; the winning move is often "make someone else act" (provider corrects the claim; hospital billing appeals). This is *exactly* Next-Move territory: which action, which channel, by when, with what attached.
2. **Irreversible bulk operations on personal material** (C2): preview → human look → reversible-first ordering is a product behavior, not a prompt. Nobody wants "AI deleted my photos"; everyone wants "show me what will change before it does."
3. **Post-first-result verification and recovery** (C3): "the tool says fixed" is the moment trust dies (`BUILD-14`, `BUILD-01`). An outside party who reads the actual state and says, in plain words, "here is what broke, here is how big, here are your three options and their costs" owns the moment every existing actor is conflicted for.
4. **Mess → professional-ready package** (C4): the welder, the salon, the firm chasing clients — someone must gather, structure, reconcile, and *flag what couldn't be verified* (the AccoTact lesson: state unmatched records, don't call them debts).
5. **Decision recipes over generation** (C5): the EEF guide, the wedding coordinator, "what are they looking for?" — thin, high-leverage, and already proven to work as *content*; productizing it means applying it to the user's actual material, which content cannot do.
6. **Trust posture as a feature** (C6): grants, previews, provenance ("this came from your letter, this is my inference"), never-ambient integration. Evidence says this is not packaging — it is the product.

---

## 8. Where It Does Not

- **One well-formed question, fast feedback.** Astra's own probe: trivial lookup 17.6s direct vs 342.8s through the old Prompter. An executive layer here is pure latency.
- **Content the user can already judge.** Drafts for people with taste and time (`EDU-03`).
- **Anything a single excellent vertical app already owns** — TurboTax for the simple filing, dedupe tools for scanning, scan-to-PDF. Stand between user and tool only when tool choice/judgment is the wall.
- **Guided repair where the human enjoys eyes-on hands-on** — the PC-rescue loop works because the human is the sensor and actuator; coordination adds nothing.
- **High-stakes professional judgment itself.** Tax positions, medical decisions, legal representation: the product must *prepare and route* (to an enrolled agent, attorney, provider), never decide. Unsupervised orchestration in these areas is an anti-scenario (see `RF-1-ANTI-SCENARIOS.md`).
- **Ambient/pushed assistance.** Recall and Copilot-button backlash prove the layer must be pulled into tasks, never resident. If the user didn't ask, the executive layer should not exist on screen.
- **Interrogation of people who can't answer.** "How do I make GPT-5 stop with these questions?" (`ABAN-14`) — asking the user for unknown unknowns is a failure mode, not clarification. The owner's own history (AUQ evidence: clarification should cost zero on execution-ready inputs) predicted this.

---

## 9. Five-Minute Magic Patterns

The magic moment, everywhere in the evidence, is the same shape: **a visible state change on the user's own material + a named next move + an explicit statement of what stays theirs.**

1. **Inventory → deadline map.** Photograph the letter pile; five minutes later: "three deadlines, one is this week; the fastest real fix is a one-paragraph message to the provider's billing office — draft attached; the formal appeal is the backup, here it is."
2. **Previewed bulk action.** "These 4,182 are exact duplicates; nothing is deleted; here are ten random samples; step one copies originals to the drive in your drawer; you press the button."
3. **Plain-language diagnosis of a broken thing.** "Your checkpoint from Tuesday is intact — I verified it. The break is in one file; the fix is ~20 lines. Here's the diff before it runs." (Counterfactual scope: "this is a one-dropdown fix, not a rebuild" would have saved the Make.com poster a panic.)
4. **Mess → package.** "January: 41 receipts, $1,182.40, two duplicates removed (previewed), three illegible — flagged; totals reconcile with your Square export; one file for your accountant."
5. **The stopping rule.** "Stop researching. These three are the realistic candidates; here is why the fourth isn't; decide between these two."

What the magic is *not* (confirmed by evidence and the owner's own AUQ history): a 2,000-word plan, a prettier prompt, five clarification questions, a dashboard.

---

## 10. Capability-Proportionality Patterns

- **INSPECT before ASK is the dominant pattern.** In nearly every scenario the system can see what the user cannot articulate (the denial code, the duplicate set, the broken file). Asking the user first is the failure mode (`ABAN-14`); inspection first is the product.
- **PREVIEW is the trust primitive.** Every cluster-C2/C4 scenario converts from refused to accepted when the operation is previewable and reversible-first. The lawyer's tool (visible SQL, never-modify-original) is a hand-built PREVIEW (`HOME-08`).
- **ASK only for human-owned forks, and the forks are recognizable:** pay-vs-dispute (`OFF-02`), keep-which-memories (`HOME-01`), accept-fix-or-revert (`BUILD-01`), continue-vs-hire-vs-stop (`BUILD-16`), which channel to escalate (`OFF-17`). These match Prompter's user-owned decision classes almost one-to-one.
- **RESEARCH is bounded and rare**; the valuable form is "research until a decision, then a stop rule" (`HOME-13`), not open-ended gathering.
- **DELEGATE is an exit, not a feature:** to the accountant, the provider's billing office, a human fixer, the attorney. "Never dead-end the user" in this corpus means *route*, with a prepared package.
- **REVIEW is where current AI loses:** "it kept saying were fixed" (`BUILD-14`); "I always ask it to provide links to supporting evidence" (`OFF-25`). A result that carries its own verification (diff, total, tracking confirmation, source line) is qualitatively different.
- **STOP/WARN is genuinely valuable twice:** deadline risk (C1) and sunk-cost exits (C3: "the last 20% will cost more than a developer").
- **DIRECT is the floor, not the enemy:** a large fraction of inventory entries end at "and then a competent chatbot answer would have finished it." The executive layer must recognize when it is unnecessary — the owner's own PV-0A verdict is the internal mirror of this.

---

## 11. Trust / Authority Patterns

1. **Access is the moat and the wall.** People refuse AI access to inboxes, files, health data (`HOME-05`, `HOME-08`, `ABAN-01`). The product that gets access will be the one that visibly takes less: read-only first, dry-runs, scoped grants, local where possible.
2. **Never speak in the user's voice.** The AI-drafted appeal-letter backlash (`OFF-20/21`: "obvious AI drivel" damaging credibility) and the teacher's "feels like cheating" (`EDU-09`) both punish output that pretends to human judgment. Label machine work; route human-voice moments back to the human.
3. **Provenance or nothing.** The GPT-5 silent-switch revolt (`ABAN-07`) is a mass experiment proving users need to know *what acted and why it changed*. The owner's UX-2 invariant ("nobody but the user can say 'user-required'") is the internal version of the same law.
4. **Over-trust is as dangerous as refusal.** The friend who took ChatGPT's musician bio over sourced Wikipedia (`ABAN-13`) shows the product must also *push back* on premature acceptance — surface the source, offer the check.
5. **The trusted-setter-up role is real.** Adoption lands when a family member installs and frames (`ABAN-22`). A product cannot be that relative, but it can ship the relative's script: small verifiable first tasks, no interrogation, visible wins.
6. **Professional boundaries are hard edges.** r/Bookkeeping's mod rule (don't feed client data to AI) and the lawyer's household workaround (`HOME-08`) define where the product must say "this stays local" or "this needs your accountant" — and mean it.
7. **What Prompter may decide vs not** maps cleanly onto the corpus: autonomous = inspection, previews, drafts, organization, package assembly; preview-required = any write/delete/send; human-only = money forks, keep/delete of memories, accept/reject of results, escalation, and "am I being treated fairly" judgments. This is Prompter's legacy authority model, validated from the outside.

---

## 12. Unexpected Scenarios (outside founder experience)

- **AI as the source of new obligations.** ChatGPT told a business owner he must register as a foreign entity in every state (`OFF-19`) — possibly wrong, immediately consequential, and now *his* coordination problem. Assistants create work while trying to help.
- **Undoing automation nobody consented to.** OneDrive moving a photographer's library, the 50k-email loop (`HOME-12`, `HOME-15`): a growing class of "reverse what the system did" problems with no owner.
- **Communities institutionalizing anti-AI rules.** r/Excel "does not fix ChatGPT solutions"; r/Bookkeeping's mod deleting AI suggestions (`HOME-07`, `OFF-27`). The help layer for AI output is being *deliberately withdrawn* — a hole, not a niche.
- **The moral load, not just workflow load.** Teachers' guilt (`EDU-09`), pupil-report authenticity (`EDU-12`): adoption blockers that no feature checklist addresses.
- **Grief as an executive context.** The executor cluster (`LIFE-05/06/16`): sequencing under emotional attrition, where "i really dont even care about the money" (`OFF-15`) is the failure state of a process nobody owns.
- **The market already prices Next-Move labor.** Wedding coordinator, patient advocate, photo organizer, Upwork Lovable-fixer, probate attorney: the function is bought today at $50–$500/hr wherever stakes justify it.
- **Non-technical people inheriting opaque generated systems.** "I'm not a developer and can't find where my backend lives" (`BUILD-15`): a new class of ownership without comprehension.

---

## 13. Biggest Threat to the Re-Founding Hypothesis

Trying to kill the idea, in order of severity:

1. **Thin support may be enough — again.** PV-0A already showed direct + a two-sentence helper matched the product on real tasks. Externally, EEF shows a *paper guide* unlocks 31% of the routine gap (`EDU-14`), and Reddit threads repeatedly resolve with one competent answer. If the whole executive layer compresses into "a good guide + eyes on the material + vanilla ChatGPT," there is no product — only content. The Re-Founding must find the part that *cannot* compress: state, access, preview, verification, sequencing — the things a guide cannot hold.
2. **The people who need it most will refuse it.** Pew: indifference and distrust outrank skill gaps (`ABAN-01`); the 90k-email user refuses the exact access the product needs (`HOME-05`). The addressable population may collapse to capable, willing users — i.e., the founder's bubble wearing a costume.
3. **Incumbents absorb the layer.** ChatGPT/Copilot/Gemini are shipping connectors, actions, and previews natively. What remains defensible — neutrality across tools, privacy posture, cross-file/cross-vendor continuity, honest verification — is real but hard to communicate and easy to default away from.
4. **Frequency ≠ stakes.** High-frequency scenarios (photos, meals) are low-stakes and low-WTP; high-stakes scenarios (appeals, estates) are rare per person and trust-gated. No obvious wedge combines both yet.
5. **Safety perimeter is expensive.** The Gauntlet family is where the pain is, and also where a wrong answer costs money, deadlines, or health. The owner's own claim-hygiene discipline (AccoTact ADRs: no fabricated steel prices, no "debts") shows the cost of doing this honestly.

---

## 14. Story Implications

The evidence supports a story close to the founding line but narrower than "it runs your life":

> **"Show it the mess — the letter, the folder, the thing that broke. It looks at what you actually have, does the safe parts, and tells you what happens next. The decisions stay yours."**

- Every canonical scenario passes this story without the words agent, prompt, MCP, context, or model. The system may be complex; the story holds.
- The trust posture is *part of* the story, not fine print: "nothing happens until you've seen it," "it tells you when it doesn't know," "it tells you when to stop."
- The negative story is equally load-bearing: it does not watch you, does not ask what you can't know, does not pretend to be you, and gets out of the way when a direct answer is enough.
- Sequences of small verifiable wins — not dashboards or plans — are the felt experience the evidence rewards.

---

## 15. Questions Still Unanswered

1. **Access:** will target users grant file/inbox scopes at all, or must v1 live entirely on bring-your-own-material (drop a folder, photograph a letter)? This single decision changes the whole product.
2. **Retention:** gauntlets end, archives get cleaned. What is the recurring hook — recurring processes (month-end), life's next event, or nothing (episodic tool)?
3. **Market:** US/UK evidence dominates; the owner's own context (Chinese SME/factory paperwork) showed the same shape locally. Which market, language, and regulatory perimeter first?
4. **Reliability honesty:** PV-0A showed the shipped stack hanging on real tasks. Before any scenario is canonical, the 5-minute magic must be *demonstrable at current model reliability*, not at demo reliability.
5. **Segment economics:** consumers (low WTP, high volume) vs micro-business owners (higher WTP, real stakes, professional allies). Which funds the trust work?
6. **Thin-support boundary:** how much executive layer survives the "a guide + file eyes + ChatGPT" compression test? (This is testable and should be, before any architecture exists.)

---

## 16. Final Strategic Question

> **After looking outside the founder's bubble, is there a coherent recurring human problem behind "simplified CTO / knows the Next Move," or are we merely projecting the founder's personal OPC workflow onto unrelated tasks?**

### Verdict: **B — PROMISING BUT CONCENTRATED** (with a sharpened reading that stops short of D)

**Why not A.** The pattern is not uniformly cross-domain. It is strong and evidence-dense in sequenced paperwork, personal-computer material, small-operator processes, and post-AI-result recovery. It thins out exactly where life leaves documents and software: physical-world goals, relationships, health *decisions* (as opposed to health *paperwork*), skilled trades. A claim of "everyone, everywhere needs an executive layer" would outrun the evidence.

**Why not C.** This is not founder projection. The corpus is dominated by people the founder has never met — salon owners, bookkeeping firms, teachers of nine years, executors, caregivers, non-technical PMs — independently describing the same four deficits (eyes on material, safe action, trusted verdict, sequencing), and in many cases *paying humans* to supply them. Stronger still: the owner's private OPC triad (reaction→bounded problem; evidence honesty; human-gate routing) matches the outside-world deficits function by function — a cross-validation the founder could not have designed on purpose.

**Why not D (yet).** The research did sharpen the framing — the evidence supports "a trusted capable party that looks at your material, does the safe parts, and names the next move" more than it supports "simplified CTO," because planning sophistication is rarely what's missing and trust always is. But "Next Move" survives as the correct unit of value; the refinement changes the *posture* (less orchestration, more witness-with-hands), not the problem definition itself. Record the refinement; do not re-brand on it.

**Why B.** The problem is real, recurring, and monetized-by-humans today, but concentrated in document-and-computer-shaped life. The honest consequence: pick canonical scenarios inside the concentration (where the evidence is dense), design for the trust chasm as a first-class constraint, and treat expansion beyond the concentration as an unproven bet that later rounds must earn.

---

*No product decision is made in this round. This document brings the world back to the CTO and Owner.*
