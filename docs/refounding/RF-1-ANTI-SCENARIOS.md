# RF-1 Anti-Scenarios

Prompter Re-Founding · Research round RF-1 · 2026-09-14
Where Prompter should not exist. Strategically load-bearing: each entry is a *commitment to not compete*, with the evidence that would flag the situation at runtime. Evidence IDs resolve in `RF-1-EVIDENCE-MANIFEST.md`. Internal evidence (the owner's own evals) is cited as the harshest witness.

---

## 1. The one-well-formed-question class — strongest anti-scenario

A single answer resolves it; feedback is instant; nothing follows.
*Evidence:* Astra's probe — "DeepSeek 官网": raw same-model control 17.6s vs 342.8s through the product, which also manufactured a fork and a 3,504-character specification (L-01 docs/reviews). Simple CP2000 cases resolve in one competent answer (OFF-03). PC repair where the human supplies eyes/hands works beautifully as a chat loop (HOME-17).
*Runtime flag:* the input names one object, one question, no files, no deadline. **Behavior: get out of the way (DIRECT), and measure itself against the raw assistant.**

## 2. Trivial transformations

JPG→PNG, scan-to-PDF, single-file renames. "That part's solved by literally anything" (OFF-08, welder thread).
*Flag:* deterministic conversion, zero judgment, zero sequencing. **Behavior: name the tool, end.**

## 3. Content generation for people who can already judge

Cover letters ("input the job description... Edit and submit" — EDU-03), recipes (LIFE-20), itineraries (LIFE-28), product descriptions from photos (LIFE-27). The chatbot is the right UX; an executive layer adds latency and genericism.
*Flag:* the user has taste/context and time; output feeds their own judgment same-session. **Behavior: at most thin support.**

## 4. Routine professional work where a guide suffices

EEF: ChatGPT + a two-page guide = −31% planning time, no quality drop (EDU-14). PV-0A: "Thin support captured all observed value" (L-01 docs/pv0).
*Flag:* the task class has known, stable best practice; the gap is habit, not judgment. **Behavior: the honest move may be to write the guide, not the product.**

## 5. Domains owned by an excellent vertical product

TurboTax for standard filings; dedicated dedupe/scan tools for the mechanical layer; booking apps for the standard wedding checklist. Where one obvious incumbent is essentially perfect, standing between user and tool is value destruction.
*Flag:* a single well-adopted app's name appears in every help thread as the *answer* (not one option among confusion). **Behavior: route; don't wrap.** (Prompter's value in these spaces, if any, is the messy front door *before* the tool — see Scenario 4 — not the tool's job.)

## 6. High-stakes professional judgment — unsupervised

Tax positions, medical decisions, legal representation, anything with statutory or clinical consequence. The corpus's professionals set hard edges: accountants' ADRs refusing to compute profit (L-05), the compliance research that redirected the product away from "fully automated accounting" (L-05), the bookkeeping subreddit's AI ban (OFF-27).
*Flag:* consequential, jurisdiction/profession-gated, irreversible if wrong. **Behavior: prepare, route to the licensed human, and stop. Never orchestrate past the gate.**

## 7. Ambient / forced assistance

Windows Recall ("a failure in its current form" — ABAN-06), Copilot buttons nobody uses (3.3% pay — ABAN-05), silent model switching that caused the GPT-5 revolt (ABAN-07).
*Flag:* the user did not pull the layer into a task. **Behavior: do not exist on screen uninvited. Pulled, never pushed.**

## 8. Interrogating users about what they cannot know

"How do I make GPT-5 stop with these questions?" (ABAN-14); the founder's own measured evidence that extra asks ratify defaults rather than change outcomes (AUQ-3.3, L-01); "unknown unknowns" (ABAN-09/10).
*Flag:* the honest answer to "what do you want?" is "I can't know until I see it." **Behavior: inspect first; ask only human-owned forks; treat clarification as a cost, defaulting to zero.**

## 9. Memory-for-memory's-sake continuity

PV-1 verdict: CONTINUITY_NOT_DIFFERENTIATED — the repo, the docs, and the owner's verbatim restatements carried everything; the compact kernel was the one condition that *harmed* (invented a tolerance the owner's Rule 4 forbade) (L-01 docs/pv1). External mirror: people successfully re-explain; chat sessions plus files already carry state.
*Flag:* a proposal to "remember" without a named loss that survives the repo/filesystem. **Behavior: no memory abstraction without a demonstrated, measured loss it prevents.**

## 10. Everything-after-you's-fine automation upkeep for the already-fluent

Zapier/Make practitioners who can map triggers/actions and read error emails (the corpus's *answerers*, not askers — BUILD-04's moderator, not OP); power users with hand-built guardrails (EDU-15, BUILD-08).
*Flag:* the user diagnoses faster than a coordinator could. **Behavior: none — this population doesn't need the layer; selling to them produces the founder's-bubble product.**

## 11. Speed-critical lookups

Any task where latency is the product (navigation, conversions mid-conversation, "what's the address"). Astra's 17.6s-vs-342.8s is the internal proof (L-01).
*Flag:* sub-second expectation. **Behavior: never touch.**

## 12. Situations whose complexity belongs to a human professional relationship

Wedding coordination under family politics, eldercare with a resistant parent, emotionally loaded negotiations (LIFE-02, LIFE-18). The missing party is a *person* — trusted, embodied, socially authorized. A software executive layer here is at best a checklist and at worst a substitute for the actual job.
*Flag:* the binding constraint is trust/authority between humans, not information or sequencing. **Behavior: support the human coordinator with packages; do not impersonate the coordinator.**

## 13. Trust-unwilling users, high stakes, no gate

If a user refuses access (HOME-05: "Don't allow any AI access to your shit"), the material is confidential (HOME-08's lawyer), or stakes are high with no preview possible — there is no honest product. The lawyer's household answered it with local-only tooling; that's a boundary, not a market segment to push.
*Flag:* access refused or un-previewable × consequential. **Behavior: say so, offer the local/manual path, and leave.**

---

## Summary table

| # | Anti-scenario | One-line rule |
|---|---|---|
| 1 | One-well-formed question | Answer or step aside; measure against the raw assistant |
| 2 | Trivial transformation | Name the tool, end |
| 3 | Generation for the fluent | Thin support at most |
| 4 | Guide-sufficient routine | Consider shipping the guide, not a product |
| 5 | Owned by an excellent vertical | Route, don't wrap |
| 6 | High-stakes professional judgment | Prepare and route; never orchestrate past the gate |
| 7 | Ambient/pushed AI | Pulled, never pushed |
| 8 | Interrogation of the unknowing | Inspect first; clarification defaults to zero |
| 9 | Memory without a named loss | No continuity abstraction without a measured prevented loss |
| 10 | The already-fluent | Don't sell coordination to people who diagnose faster than it |
| 11 | Speed-critical lookups | Never touch |
| 12 | Human-professional-relationship domains | Support the human coordinator; don't impersonate one |
| 13 | Trust-unwilling × high stakes × no gate | Declare the boundary; offer the manual path |

**Strongest single anti-scenario: #1.** It is the only one that both halves of the evidence — outside world (OFF-03, HOME-17, EDU-14) and the owner's own blinded evals (Astra probe, PV-0A thin-support result) — independently and quantitatively confirm, and it defines the bar every candidate scenario must clear: *be measurably more than a direct answer, or do not exist.*
