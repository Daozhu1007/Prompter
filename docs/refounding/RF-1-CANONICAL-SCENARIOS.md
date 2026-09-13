# RF-1 Canonical Scenarios

Prompter Re-Founding · Research round RF-1 · 2026-09-14
Four canonical scenarios, selected from the serious set in `RF-1-SCENARIO-DISCOVERY.md` §5. Each must be: understandable in one sentence, a recurring human problem, a real Next-Move problem, valuable within five minutes, not already solved by one obvious incumbent, illustrative of the executive-layer identity, and different in shape from the others.

| # | Scenario | One sentence | Dominant problem shape |
|---|---|---|---|
| 1 | The Paper Gauntlet | "You got a letter and a deadline, and you don't know what you're allowed to do about it." | Sequenced multi-party process |
| 2 | Ten Years of Photos | "Your digital life is a mess and you're scared to touch it." | Irreversible bulk action on personal material |
| 3 | It Broke After the First Result | "AI made something, it doesn't work, and you can't tell how bad it is." | Post-first-result verification & recovery |
| 4 | Month-End for the Shop | "Someone important wants your records clean, and all you have is a pile." | Recurring mess → trusted package |

The Life-Event family (executor, moving, eldercare — `RF-1-SCENARIO-DISCOVERY.md` scenario cluster C1/C2 evidence `LIFE-02/05/06/07/08/09/16`) is the same shape as #1 and is treated as its expansion, not a fifth canonical.

Evidence IDs resolve in `RF-1-EVIDENCE-MANIFEST.md`. These are behavior descriptions, not designs — no architecture is proposed (RF-1 §19).

---

# Scenario 1 — The Paper Gauntlet

## Person
An employed adult with no legal, tax, or medical training, hit by a piece of institutional paper: a denied insurance claim, an IRS notice, a deposit deduction, a toll violation for a car they already sold. Not poor and not rich — the band between "ignore it" and "hire a $400/hr professional" ($300–$10,000 at stake), which is structurally unserved (`OFF-17`: "The cost isnt big enough to hire someone for").

## Starting Situation
A dense letter arrives full of codes; a deadline is somewhere inside it. Several more documents follow — bills, an EOB, a notice — that are actually *one case*, but nothing on the user's side connects them. The person executes step one fine (calls once, files one form) and then stalls at the first fork: pay, dispute, or amend? Which channel? What attaches? And after the first failure, every fallback (a paper form by certified mail — `OFF-04`) is knowledge they don't have.

## What They Say
> "I got this letter saying they won't pay, and I don't know what I'm supposed to do about it."

## What Prompter Does
- Reads the actual letter(s) and the bill, and names what each one is, in plain words — no jargon translation left to the user (`OFF-02`, `OFF-17`).
- Extracts the live clock: what is due, when, and what is lost if it passes (`OFF-01`).
- Lays out the real fork honestly: pay / dispute / route-to-someone-else, with what each costs and what evidence each needs (`OFF-02`, `OFF-03`).
- Drafts the first move *grounded in the documents* — not a template letter (`OFF-20/21`: template AI letters visibly fail and burn credibility).
- Identifies moves that aren't letters: "the fastest real fix is usually making the *provider* act" (`OFF-17` — the corrected-claim-code path the OP had no way to reach).
- Keeps the case: next step after any reply, escalation path if ignored (`OFF-18`), and a visible stop condition.

## What Prompter Does NOT Ask
- It does not ask what a "CP2000" is, or which notice type the user received — it reads them.
- It does not ask the user to choose between legal theories it hasn't yet laid out.
- It does not interrogate for jurisdiction, form numbers, or deadlines — those are research or inspection results.
- It does not ask permission to *read*; it asks permission to *send*.

## First Five Minutes
- 0:00 — user photographs/imports the letter and the bill, says the sentence above.
- 0:30–2:00 — Prompter reads everything; produces "here is what you actually have": three documents, one case, two clocks (dispute window; arbitration opt-out), one suspected root cause visible in the codes.
- 2:00–4:00 — the fork, stated with consequences: "Dispute = you send X by DATE, need Y; Pay = stops interest, closes options; Route = one paragraph to the provider's billing office asking them to fix the code pair — cheapest and fastest, I've drafted it."
- 4:00–5:00 — user picks the draft, edits one sentence in their own voice, Prompter shows exactly what will be sent, to whom, and what happens next either way.

## The "Holy Shit" Moment
**"This letter has a code pair that usually means the lab billed it wrong — the fastest move is a short message to your provider's billing office, not a fight with the insurer. Here's the draft. Your formal appeal deadline is June 3rd; that's the backup, and it's on your calendar."** The user went from "a wall of mail and fear" to "one small action, one backup, one date" — and the dread (`OFF-06`: "scared I'm going to be sued and taken to jail") is replaced by a bounded process.

## Human Authority Moment
Pay-vs-dispute is a money-and-risk decision only the human makes (`OFF-02`). Whether to opt out of arbitration, whether to involve a lawyer when amounts grow, and the final send — all stay with the person. Prompter prepares and routes; it never files, pays, or signs.

## Execution Path
INSPECT (read all documents) → RESEARCH (deadline + channel facts, sourced) → ASK (the pay/dispute fork once, with consequences) → DRAFT/PREVIEW (grounded letter, exact send preview) → REVIEW (what came back; re-plan) → DELEGATE (route to provider/advocate/attorney with a package) → STOP/WARN (deadline risk; "this is now lawyer territory").

## Why ChatGPT Alone Is Not Obviously Enough
To be fair: ChatGPT drafts good appeal letters and explains notice types (`OFF-23`). What it does not do is hold the case — read three documents as one matter, watch two deadlines across weeks, verify the provider actually acted, or tell the user what *not* to do after the first rejection (`OFF-04`, `OFF-18`). And users know the difference: they trust generic AI letters so little that communities ban them (`OFF-20/21`). Continuity + grounding + verification is precisely the delta.

## Why a Specialized App Is Not Obviously Better
TurboTax solves the *simple, standard* filing; DoNotPay-style apps are template mills that professionals publicly tear apart (`OFF-20`); human advocates are excellent but cost more than small disputes justify (`OFF-17`). The gap — case-grounded sequencing for the unserved middle — requires exactly the executive layer, applied narrowly and honestly. Caveat for later rounds: this scenario has the highest hallucination cost of the four and must enter via one document type and one jurisdiction.

## Why This Represents the Broader Product
It exercises every function the OPC analysis identified as the generalizable core: converting a vague dread into a bounded, testable process; deciding what evidence is sufficient before acting; explicit human gates; and a stop rule. It is the scenario where "figures out what should happen next" is most literally true — and most needed.

---

# Scenario 2 — Ten Years of Photos

## Person
A non-technical adult whose phone says "storage full" — often at a life transition (a baby coming, a move, a death in the family). Has an intuitive relationship with their photos and no mental model of sync vs backup (`HOME-01`). The personal-archive family includes files, receipts, email (`HOME-03/04/05`); photos are the sharpest case because the fear is of destroying memories.

## Starting Situation
A decade of photos across a phone, a cloud account, an old laptop, and maybe a drive in a drawer. Storage is full. They tried to delete some once and got scared by "this will delete from all your devices." They may have run a dedupe tool and abandoned it when its numbers didn't match reality (`HOME-02`).

## What They Say
> "My phone is full and I'm scared to delete anything."

## What Prompter Does
- Inspects the actual library (read-only): how much is exact duplicates, near-duplicate bursts, screenshots, already-backed-up vs only-local.
- Proposes a *reversible-first* plan: copy originals somewhere safe before anything is removed — the ordering nobody on Reddit gave her (`HOME-01`).
- Previews every bulk action with samples and counts before anything happens: "nothing is deleted until you've seen exactly this."
- Separates what the machine can decide (exact duplicates) from what only the human can decide (which of the twelve nearly-identical shots of grandma to keep).
- Reports after execution with receipts: what moved, what was freed, where the copy lives.

## What Prompter Does NOT Ask
- Does not ask whether they want to "learn about iCloud sync" — it just protects them from the sync trap.
- Does not ask them to name folder structures or taxonomies (the Johnny.Decimal trap — `HOME-03`).
- Does not ask which of 4,000 duplicates to keep — exact duplicates aren't a human question.
- Does not ask for access to anything beyond what this task needs.

## First Five Minutes
- 0:00 — user connects the phone / points at the folder, says the sentence.
- 0:30–2:30 — inspection completes: "38 GB of your 64 GB is exact duplicates; 9 GB is screenshots; your iCloud copy is missing the 2021–22 album."
- 2:30–4:30 — the plan, previewed: step 1 copies originals to the plugged-in drive (safe, additive); step 2 removes the verified-exact duplicates after you eyeball ten random samples; nothing touches near-duplicates without you.
- 4:30–5:00 — user looks at the samples, presses the button, sees the first GB freed *and* the backup copy exist.

## The "Holy Shit" Moment
**"Deleting these 4,182 exact duplicates frees 38 GB. Before anything: your originals are now copied to the drive in your drawer — verified. Here are ten random samples of what will be removed. You press the button, not me."** The fear that kept the problem alive for years (`HOME-01`) is answered in one screen: a visible diff, a safety copy, and their hand on the trigger.

## Human Authority Moment
Which memories matter is never inferred (`HOME-01` commenters who sell one-size fixes miss this). The delete confirmation is deliberately theirs. So is the choice to stop at "good enough" — Prompter says what safe completion looks like and lets them stop.

## Execution Path
INSPECT → PREVIEW (dry-run diff with samples) → EXECUTE (additive safety step first, then removal) → REVIEW (report with numbers and locations) → ITERATE (near-dupe bursts one at a time, human keeps/discards).

## Why ChatGPT Alone Is Not Obviously Enough
ChatGPT explains sync-vs-backup well — and that's where it ends. It cannot see the library, produce a trustworthy duplicate set, hold the backup-before-delete ordering as an enforced invariant, or execute anything (`HOME-01/02`). The evidence shows people *know the theory and still stall for years*: knowledge was never the missing part.

## Why a Specialized App Is Not Obviously Better
Dedupe tools and photo managers exist — and the corpus shows exactly how they fail: single-purpose results the user can't trust, no plan ordering, no judgment support, abandoned mid-task (`HOME-02`, `HOME-19`). The missing piece is not another scanner; it is the layer that sequences tools, verifies their output, and keeps the human-owned decisions human.

## Why This Represents the Broader Product
It is the trust-building scenario. The first time any product safely touches a person's files — with a preview, a diff, and a visible safety copy — is the moment the trust chasm (cluster C6) becomes passable. It is also the cleanest embodiment of "complexity belongs to the system, not the user."

---

# Scenario 3 — It Broke After the First Result

## Person
A non-technical (or lightly technical) person who used an AI tool to *make* something — an app on a builder, an automation, an Excel pipeline, a script — and is now stuck: it errored, it broke something, or it "says fixed" and isn't. Includes the worst sub-case: the tool damaged the user's own work and the user can't tell how much survived (`BUILD-01`).

## Starting Situation
The first result came easily — that's what the tool promised. Now: step 3 of ChatGPT's numbered plan throws a formula error (`HOME-07`); a platform deprecation killed a working business automation mid-run (`BUILD-04`); the fix-loop is burning credits and going in circles (`BUILD-14`); or two months of paid work seem to be gone and "Git synced" turns out to have never been true (`BUILD-01`). The vendor's support is conflicted; the communities refuse to look at AI output ("r/Excel does not fix ChatGPT solutions" — `HOME-07`).

## What They Say
> "It made this thing / it broke this thing, and I don't know how bad it is or what I'm supposed to do next."

## What Prompter Does
- Looks at the actual state — files, project, error history — read-only first.
- Says, in plain words, what happened and *how big it is*: "one dropdown" vs "one file, ~20 lines" vs "this is genuinely gone; here's what remains" (`BUILD-04` needed exactly this sentence).
- Verifies the safety claims others made: does the checkpoint actually exist? is the backup real? (`BUILD-01`'s missing ritual.)
- Offers the fork with costs: minimal safe fix / roll back to the verified-good state / stop and hand off to a human — with a hand-off note that doesn't blame the user.
- When fixing: previews the diff before it runs, and after fixing *demonstrates* the fix instead of declaring it ("it kept saying were fixed" is the death of trust — `BUILD-14`).
- Tells the user when quitting is the right move — and what quitting costs (`BUILD-16`).

## What Prompter Does NOT Ask
- Does not ask the user to paste errors it could read itself.
- Does not ask them to choose between "rebuild from scratch" and "give up" as if those were the only options.
- Does not ask them to evaluate technical claims ("is Power Query configured right?") — that's Prompter's job to check.
- Does not ask permission for read-only inspection.

## First Five Minutes
- 0:00 — user points at the project / imports the error and the folder, says the sentence.
- 0:30–2:00 — read-only diagnosis: "Your checkpoint from Tuesday is intact — I verified it exists and loads. The break is one file; here's what in it."
- 2:00–3:30 — the fork with honest costs: fix ≈ small and reversible; rollback = lose yesterday's changes only; hand-off = what to say to a developer; quit = what you keep.
- 3:30–5:00 — user picks "fix"; the diff is shown; on approval it runs; the failing step now passes, demonstrated, not asserted.

## The "Holy Shit" Moment
**"Two months of work is not gone — I verified the checkpoint. The damage is one file, the fix is twenty lines, and here's the proof it runs."** Or, when it *is* gone: **"This part cannot be recovered, and I won't pretend otherwise. Here's what survives, here's what a rebuild costs, and here's the note you can send to a developer."** Either way: the panic question ("do I have to redo my scenario completely from scratch?" — `BUILD-04`) gets a real, bounded answer within minutes.

## Human Authority Moment
Spend or stop; fix or revert; keep going or hand off — these are the user's calls, made with Prompter's cost estimates, not its preferences. The user also owns the acceptance test for "fixed": Prompter demonstrates; the human confirms it matches what they wanted.

## Execution Path
INSPECT (read-only diagnosis) → REVIEW (verify others' claims: checkpoints, syncs, "fixed") → ASK (the fix/revert/hand-off/quit fork, with costs) → PREVIEW+EXECUTE (diff before it runs) → REVIEW (demonstrate the fix) → DELEGATE (hand-off package) or STOP (sunk-cost warning).

## Why ChatGPT Alone Is Not Obviously Enough
Fair version: pasting the error into ChatGPT often produces the fix — the Make.com poster's answer was one dropdown. What fails is everything around it: the tool that broke the thing cannot be trusted to judge the damage (`BUILD-01`, `BUILD-14`); a chatbot can't see the project to size the break; and the human has no way to distinguish "one dropdown" from "start over" without help. That help — outside-party verification with eyes on the state — is exactly the executive function.

## Why a Specialized App Is Not Obviously Better
The vendor's own support is structurally conflicted (its answer burns the user's credits and defends its own product — `BUILD-03`); communities have withdrawn (`HOME-07`); freelance fixers work but start at finding one (`BUILD-16`, `BUILD-20`). The unhappy alternative — becoming "tech support for my friends who use it" (`BUILD-19`) — is what real people currently do for each other, unpaid, badly.

## Why This Represents the Broader Product
This is the owner's home turf: the OPC loop's most repeated move is *auditing an agent's claimed success and converting the result into the next bounded task* (see `RF-1-OPC-DECOMPOSITION.md`). It is also where "the unit of value is the right Next Move" is most measurable: the product's output is literally a next move with a verified state behind it.

---

# Scenario 4 — Month-End for the Shop

## Person
A solo operator or tiny business — salon chair renter, mobile contractor, two-person firm — who does real work all month and ends it with a shoebox: photos of receipts, a payment-app export, some invoices in email, and a downstream professional (accountant, bookkeeper, tax preparer) who needs it clean (`OFF-06`, `OFF-08`, `OFF-10`, `OFF-26`).

## Starting Situation
"My accountant wants clean documents, not 200 blurry photos texted over one at a time" (`OFF-08`). The capture habit is broken; categorization at tax time is "a memory test"; a previous attempt to fix it with AI made the books *worse* (`OFF-07`) — so there's fear as well as mess. The accountant's time is expensive; every unclear document costs money.

## What They Say
> "My accountant needs my records, and all I have is this pile."

## What Prompter Does
- Ingests the pile as-is: photos, PDFs, exports, whatever exists — no discipline demanded first.
- Extracts and organizes: one document per transaction, dated, categorized *with confidence labels*, duplicates flagged before removal.
- Reconciles against anchors that exist (payment-app totals, bank lines) and, critically, **states what doesn't match instead of guessing** — the AccoTact invariant: unmatched records are reported as unmatched, never renamed into debts or errors (L-05, ADR-003).
- Produces the hand-off package: one file per month, a totals sheet that closes arithmetic-wise, and a short open-questions list only the owner (or their accountant) can resolve.
- Keeps it boring and repeatable: next month starts from this month's structure.

## What Prompter Does NOT Ask
- Does not ask the user to set up a chart of accounts, folder conventions, or an app.
- Does not ask the user to classify ambiguous transactions — it drafts, labels confidence, and batches the genuinely human ones.
- Does not ask to write back to any real ledger or file official anything — review-first, always (L-05: "Do not write back to real Excel ledgers").
- Does not ask the accountant-shaped questions at all; it produces the package *for* the accountant.

## First Five Minutes
- 0:00 — user drops the month's photo pile and the Square export, says the sentence.
- 0:30–2:30 — extraction and matching run; a first screen: "41 receipts read; 2 are duplicates (previewed side-by-side); 3 are too blurry — flagged; everything else matched a Square line."
- 2:30–4:30 — the package assembles itself: January.pdf, totals that close ("$1,182.40 across 41 receipts; export shows $1,182.40 ✓"), open questions: "these two charges look like the same purchase — I kept one; confirm?"
- 4:30–5:00 — user answers two yes/no questions, taps "build package," and holds a file they could forward today.

## The "Holy Shit" Moment
**"January is done: 41 receipts, $1,182.40, two duplicates removed — you saw them — three I can't read, flagged for you, and every total matches your Square export. One file. Your accountant gets exactly what they asked for."** The month-end dread becomes a five-minute ritual, and the person's first AI-bookkeeping trauma (`OFF-07`) is answered structurally: nothing was written anywhere without a preview, and nothing unknown was silently guessed.

## Human Authority Moment
Ambiguous categories (is this materials or equipment?), anything tax-legal ("can I deduct this?"), and the send-to-accountant decision stay with the human. Prompter's output carries visible unverified items — the honesty is the feature (`OFF-27`'s professional boundary respected by design).

## Execution Path
INSPECT (read the pile) → PREVIEW (duplicates, merges, categories with confidence) → EXECUTE (build package; nothing written back to source systems) → REVIEW (reconciliation report; open questions) → ITERATE (next month, same shape) → DELEGATE (hand-off to the professional, with the questions list).

## Why ChatGPT Alone Is Not Obviously Enough
ChatGPT categorizes a pasted list well, and receipt-scan-to-PDF is solved (`OFF-08`). What it doesn't do: run the *loop* (every month, from mess), hold reconciliation invariants against the payment export, keep a no-write-back safety line, and package a professional hand-off with honest unknowns. The failure evidence is specific: the owner who followed chatbot bookkeeping advice double-counted revenue for months (`OFF-07`).

## Why a Specialized App Is Not Obviously Better
Bookkeeping SaaS assumes clean feeds and disciplined entry — the corpus is precisely about people for whom that assumption fails (`OFF-06`, `OFF-09`, `OFF-26`); receipt apps were tried and abandoned. The bookkeeper themselves is an ally, not a competitor: the product feeds them a better package. The unserved surface is the messy front door — capture, structuring, honest matching — which is an executive-layer job, not another ledger.

## Why This Represents the Broader Product
It is the scenario with the clearest willingness to pay, a built-in professional ally, and a year-long local precedent: the owner's own AccoTact/factory line already rehearsed every rule this scenario needs (frozen baselines as invariants, three-way reconciliation, no fabrication, review-first, a business document as the deliverable — L-05, L-07). If the executive layer works anywhere, it works here; and it proves the layer survives when the deliverable is a *document for a human professional*, not code.

---

## Cross-scenario constants

Four scenarios, four shapes — sequenced process, irreversible bulk action, post-failure recovery, recurring package — but one product identity visible in all of them:

1. **Inspect before ask** — every movie starts with Prompter looking at the user's material, never interrogating the user.
2. **Preview before act** — every write/send/delete arrives as a diff with the user's hand on the trigger.
3. **Honesty as output** — unmatched records, unverified claims, and "I can't read this" are reported, never laundered.
4. **Route, never dead-end** — the accountant, the provider, the developer, the attorney: delegation with a package is the exit.
5. **The user keeps the decisions that are theirs** — money, memories, acceptance, escalation.

These constants are the behavioral definition of the executive layer this round proposes for later rounds to test — not an architecture (RF-1 §19).
