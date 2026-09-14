# RF-2 Competitive Interactions

Prompter Re-Founding · Round RF-2 · 2026-09-14
Bounded substitute comparison (RF-2 §13): ~30 current sources, capped deliberately — this is an interaction benchmark, not a research sweep. The question is never “who has more features” but:

> **After the exact same ordinary user's first sentence, what does each product expect the user to know and do next?**

and, attached to it: *does it inspect actual material? who chooses the tool? who notices risk? who verifies? does it keep owning the goal after the first output? where does the user get stranded?*

Grades: **A** = official docs/current product pages fetched in full; **B** = credible hands-on/press; **C** = snippet-level or inferred (flagged). All observations are behavior descriptions as of 2026-09 from public sources — no purchases, no logins, no hands-on benchmarking of paid tiers. Full URL list with grades in `RF-2-EVIDENCE-NOTES.md`.

---

## 1. Frontier assistants vs Movie A's first sentence

> “这里一堆文件,我每次都要一个一个改名字,太麻烦了。” — a non-technical user with ~150 messy local files.

### ChatGPT (OpenAI)
- **What it can see:** by default, nothing local. The desktop “Work with Apps” feature reads only *specific open windows* (IDEs, text editors, terminals), only what's visible in them (last ~200 lines of open panes), and requires the user to open the chat bar, manually connect the app, and grant permission — macOS-scoped. **(A)**
- **What happened to its hands:** ChatGPT *Agent mode is retired* (~Aug 2026); the successor, ChatGPT Work + cloud browser, runs on a cloud computer — it **never touches the user's disk** and is told to pause for consequential actions. **(A)**
- **Net behavior for Movie A:** follow-up questions about the naming rule, then — best case — a PowerShell/Automator script the user must paste and run themselves, and then self-verify. **(A)**
- **Next-burden verdict:** the user supplies the material (paste/describe/upload), executes, and verifies. The session ends with an answer. The user is also the only one who notices that the script will blow up on filenames with parentheses.

### Claude (Anthropic)
- **Claude Cowork in the Desktop app (macOS + Windows) genuinely operates the machine** — “clicking, typing, and opening apps just like you would… work in your browser, open files, and run your dev tools automatically” — gated to Pro/Max paid plans, computer use in beta, per-app approval prompts, works in background windows on macOS 15+. **(A)**
- Risk posture is explicit: trained to avoid risky operations like file deletion, but the docs immediately warn the safeguards “aren't perfect” and the user remains the named backstop. **(A)**
- **Net behavior for Movie A:** with a paid plan, a desktop install, and approvals granted, Claude can plausibly inspect the folder and perform renames with diffs. **This is the one frontier product that can today approximate Movie A's skeleton** — for a subscriber who installs and approves it.
- **Next-burden verdict:** burden moves upstream (pay, install, approve). After that, Claude acts — but nothing in its interaction model holds the goal (no October folder), produces a receipt, guarantees an undo path, or separates “attempted/completed/verified.” The user still owns noticing what went wrong.

### Gemini (Google)
- Material arrives by upload or connected Google services; Deep Research consumes uploads and produces a *research plan the user reviews*; scheduled actions are recurring prompts (reminders/digests), not local automation. No local-disk or computer-agency surface exists for ordinary users. **(A, absence inferred from official help corpus — C)**
- **Net behavior for Movie A:** “please upload the files or describe the pattern,” then instructions or a script. The most bring-me-the-material of the four.
- **Next-burden verdict:** package, execute, verify — all the user's.

### Microsoft Copilot (Windows)
- **Copilot Vision is advisory by design:** “a second set of eyes… scan, analyze, and offer insights” on a screen the user chooses to share; it narrates, the user clicks. **(A)**
- **Copilot Actions** — the part that works on local files — exists but is deliberately contained: announced for Windows Insiders/Copilot Labs, **disabled by default**, sandboxed desktop, take-over button. **(B)**
- Windows 11 File Explorer “AI actions” (2025) read a single file into a chat pane (summarize/ask); no bulk operations. **(B)**
- **Next-burden verdict:** a coach, not a delegate. The user follows spoken instructions and does every click; even the agentic path is opt-in, sandboxed, and text-scoped today.

### The one feature that touches Movie A directly
- **“Copilot Suggested Rename” for OneDrive on the web** (Microsoft 365 roadmap ID 564909, rolling out into 2026): Copilot reads *inside* a file and proposes a descriptive name, per file, accept/reject each. **(B)** It is the industry's first shipped content-based naming suggestion — and it is one-file-at-a-time, cloud-client-only, with no folder-wide before→after, no ambiguity buckets, no undo record, and no verification pass. It validates the *want*; it does not deliver the movie.

**Movie A benchmark summary:** no mainstream product scans a folder, reads the documents, proposes a complete before→after with ambiguity buckets, executes on approval with an undo record, and returns with a verified receipt. The closest competitors split the job: Copilot names one file at a time; Claude Cowork can act but does not structure trust; everything else hands the user a script.

---

## 2. AI builders vs Movie B's first sentence

> “它昨天还好好的,现在这个功能坏了。我让 AI 修了好几次,它每次都说修好了,但是还是不行。”

### Lovable
- “Try to fix” scans logs and attempts a fix; 10 free fixes per account (24h refresh), then fixes bill as normal messages. Its own docs warn: **“Repeated blind fixes tend to pile up code that hides the real problem”** and route to root-cause Plan mode after 1–2 failures. **(A)**
- Diffs per version: yes (“View code changes”). **Partial revert: “No”** — restore is all-or-nothing; very old versions hit “Cannot revert this far back.” **(A)**
- **The data trap:** restore “restores your project's code only… does not restore or roll back your database data.” **(A)** Chen Lu's “我怕越修越坏” has a documented mechanism.
- No documented post-fix verification; user complaints describe fix-one-break-another loops and credit burn. **(C)**

### Bolt.new
- Version timeline with preview-before-restore, bookmarks, manual backups — the strongest restore UX of the chat builders; restore itself is free. **(A)**
- Same database gap: restoring an earlier project version “will not change your… Supabase databases.” **(A)**
- Error handling for a broken generation is advice (“smaller prompts, split files”), not diagnosis; no auto root-cause path, no post-fix verification. **(A)**

### v0 (Vercel)
- Best diff model: every change is “a new version… diffable, reviewable, and revertable.” **(A)**
- Most automated repair: build errors trigger auto-diagnose-and-fix; deploy failures get a **“Fix with v0”** button that sends logs to v0, which “diagnoses the issue and applies a fix automatically”; the agent can open and use the apps it builds and send screenshots while working. **(A)**
- Metered: free daily fix uses on paid plans, **only on unedited code**; after that, fixes cost credits. **(A)**
- **Verification is self-referential:** v0's screenshots diagnose v0's own work. No third-party witness exists anywhere in the flow.

### Replit Agent
- **Checkpoints are the billing unit:** one per completed request; every fix attempt that completes work is a charged checkpoint. Nothing refunds failed fixes; the company's own habit guide tells users when to give up (“use a checkpoint when the app is worse than before”). **(A)**
- Verification is self-reported (“Agent tests its own work”); no documented escalation if the fix fails — no auto-rollback, refund, or human path. **(A)**
- Task system offers real containment (isolated copies, Apply/Dismiss). Rollback is to-checkpoint, not surgical. **(A)**
- Unique property: **Replit monetizes the failure loop itself.** “Said fixed, isn't fixed” is literally the paid experience. **(C user complaints)**

### Claude Code / Codex CLI (the lightly-technical path)
- Full diff-before-apply per edit; real checkpoints (`/rewind`, code/conversation/both, 100 per session) — but checkpointing “does not track files modified by bash commands,” and the assumed backstop is Git, which the non-developer doesn't have. **(A)**
- **Next-burden verdict:** maximum transparency, maximum responsibility. Reading a diff is exactly the skill this user lacks.

### The escape market (where users actually strand)
- Fiverr maintains **dedicated gig categories** for fixing builder output: “fix, debug and complete your lovable app” from ~$50; broader Lovable services from ~$20; app-fix gigs from ~$100. **(C)** A 2026 agency guide pegs realistic “fix my AI app” freelance jobs at $50–$500; r/lovable threads show non-coders debating “continue or hire a dev”; an r/nocode report describes burning “$700+ and 3 months” across 11 builders with the fix-and-break loop as the named bottleneck. **(C)**
- This is RF-1's “Upwork Lovable-fixers” finding re-confirmed at the category level: **the Next-Move layer already exists as paid human labor.**

**Movie B benchmark summary:** every builder's repair loop ends the same way — **the AI reports success; the human must verify; nothing verifies.** Diffs range from excellent (v0) to coarse (Replit); nobody rolls back the database; three of four meter the failure loop itself; the witness function (outside party with eyes on the state, facts-vs-hypothesis discipline, demonstrated fixes, verified backups) does not exist in any of them. Prompter's Movie B is not a better builder — it is the layer the builders structurally cannot be, because the witness must not be the party whose credits burn.

---

## 3. Folder tools vs Movie A (the conventional substitutes)

- **PowerToys PowerRename:** operates on file *names* and attributes only (regex, counters, date variables, photo EXIF). Never opens a document — the invoice's real date and customer inside the PDF are invisible to it. The user constructs the rule; Microsoft's own 2025-2026 suggestion for hard patterns is to ask Copilot to *write the regex for you* — AI drafts, the human still pastes, tunes, and applies. Preview pane + Explorer Ctrl+Z undo. **(A)**
- **Bulk Rename Utility / Adobe Bridge / macOS Finder:** same design — the user supplies find/replace text, numbering, date patterns; preview offered; no content reading anywhere. **(C for BRU/Bridge — long-standing behavior, official pages unreachable this session; B for Finder)**
- **Apple Photos / Google Photos dedupe:** genuine content inspection — but images only, and the product *refuses to decide*: pairs are surfaced, the human taps Merge, suggestions (blurry/similar/screenshots) require per-batch confirmation. “Machine detects, human decides, human confirms” — and never for documents. **(B Apple / C Google)**
- **Windows 11 File Explorer AI actions:** read one file into a chat pane; no bulk rename, no reorganization. **(B)**

**Folder-tools verdict:** every mainstream tool makes the *user* hold the naming intelligence. The naming rule, the content reading, the ambiguity handling, the rollback story — in 2026, all of it is still the user's job, modulo one per-file cloud suggestion. “Complexity belongs to the system, not the user” is not shipped anywhere in this category.

---

## 4. Student AI vs Movie C's first sentence

> “这个周五要交,我还完全没开始。老师的东西都在这里。”

- **NotebookLM (2025-2026):** upload brief + rubric + decks + recording → grounded study artifacts (study guides, briefing docs, quizzes, audio/video overviews). It transforms sources; **it does not act**: no deadline model, no scheduling, no reminders; it will compare rubric vs brief only if the student thinks to ask, and never volunteers the contradiction. **(A)**
- **ChatGPT Study Mode:** explicitly Socratic — “guides students with questions, scaffolding, and feedback,” designed to push back on “just do it for me.” Tutors in place; does not coordinate multi-day work toward a deadline. **(A)**
- **Gemini Guided Learning:** step-by-step breakdowns, guiding questions, quizzes — a tutor, not a project manager; no deadline tracking, no rubric-driven plan. Free AI Pro for university students is a distribution move, not a coordination feature. **(B)**
- **The assignment requirements problem:** none of the three extracts “what does this assignment actually require” unprompted, checks the brief against the rubric, listens to the recording for unwritten requirements, or sequences work toward Friday. The student owns extraction and sequencing — which is exactly the deficit RF-1's cluster C5 named.
- **AI-use disclosure, the 2026 reality:** universities standardize on *student-written declarations* (Melbourne “Acknowledging AI Tools,” Monash “Acknowledging the Use of AI,” ECU's literal template wording); the Cadmus assessment platform makes the student check an agreement at submission and tracks only whether they *viewed* the guidelines — “the declaration record comes from the student's own confirm actions… Cadmus does not detect or infer actual AI usage.” **(A Cadmus / B universities)**
- **No mainstream AI product generates an honest “what I did” disclosure for the student.** The one solved piece of Movie C's honesty requirement was solved by pushing a form onto the student. Movie C's usage ledger — the disclosure drafted *from the product's own recorded behavior* — has no shipped counterpart found.

**Student-AI verdict:** the industry converts the deadline pile into study aids and Socratic questioning. Nobody states the requirements, nobody sequences the week, nobody flags the rubric-vs-brief contradiction, and nobody will produce the disclosure. All three tutors, on receiving Movie C's first sentence, start *teaching the topic* — pedagogically correct, operationally useless at T-minus-3-days. And the essay mill remains one prompt away in the same products' default modes, which is precisely the temptation Movie C Cut 3 is built against.

---

## 5. Cross-cutting findings

1. **The industry default is still “the product answers, the user executes, the user verifies.”** All four frontier assistants end their turn with an answer (or a script); none keeps owning the goal after the first output; verification is nowhere anyone's job.
2. **Raw execution is arriving fast — the trust structure is not.** Claude Cowork acts on machines today; Copilot Actions is one default-toggle away; ChatGPT regrouped agency into the cloud. None of them ships the pieces the movies treat as the product: visible scope, read-only-first, ambiguity buckets, one-gate discipline, demonstrated verification, receipts with undo. **The moat, if any, is the interaction contract — not the hands.**
3. **The failure loop is monetized, never witnessed.** Builders bill per fix attempt, verify self-referentially, and cannot roll back data. The market's answer to the stranding point is a $20–$500 human gig — the strongest external confirmation that “fair witness with hands” names a real, unserved, paid function.
4. **The two closest shipped features bracket the gap.** Copilot Suggested Rename (content-based naming, one file, cloud-only, no rollback) and v0's “Fix with v0” (auto-diagnosis, self-verified) each deliver one movie beat in isolation; neither composes them into a session a normal person can stay inside.
5. **Where substitutes are genuinely enough (honesty required):** a competent user with Claude Cowork or Claude Code approximates Movie B today; a student who already knows to ask NotebookLM “compare the rubric and the brief” gets most of Movie C Cut 1's content; thin support (a guide + ChatGPT) captured −31% planning time in EEF's RCT and “all observed value” in PV-0A. The movies' claim is therefore not capability exclusivity — it is that the **ordinary user's next five minutes** are structured nowhere else.

---

## 6. Sources actually examined (consolidated)

Frontier assistants (8 deep-fetched + 2 snippet): help.openai.com Work with Apps / Agent retirement / cloud browser; support.claude.com Cowork computer use; claude.com dispatch blog (C); support.google.com Gemini Deep Research / scheduled actions; support.microsoft.com Copilot Vision; CNBC on Copilot Actions (B); Windows Insider blog (C).

Builders & recovery (13 official + 1 hands-on + ~8 community): docs.lovable.dev chat / debugging / history; support.bolt.new rollback-backup / troubleshooting / version-history; v0.app docs; docs.replit.com agent / billing / build-with-agent / task-system; code.claude.com checkpointing / permissions; axonbuild.com (B); Reddit r/nocode, r/vibecoding, r/buildinpublic, r/replit, r/lovable (all C, snippet-grade); fiverr.com category pages (C); forasoft agency guide (C).

Folder & student tools (14): learn.microsoft.com PowerRename; support.apple.com Finder rename / Photos duplicates (B); windowscentral.com File Explorer AI actions (B); support.microsoft.com Copilot in OneDrive (A); digitaltrends.com Suggested Rename (B); blog.google NotebookLM student features (A); openai.com Study Mode (A); gemini.google release notes (B); unimelb / monash / ecu AI-declaration pages (B); support.cadmus.io AI declaration (A).

Community/forum items are behavior-corroboration only and graded C; no claim in this document rests solely on a C-grade source. Full per-source list with grades and access notes: `RF-2-EVIDENCE-NOTES.md`.
