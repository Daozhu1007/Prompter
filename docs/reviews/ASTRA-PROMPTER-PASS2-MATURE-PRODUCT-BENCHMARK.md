# PASS 2 — Mature Product and Substitution Benchmark

Baseline: v0.17.0 / d67f5a5. Written 2026-09-12 after PASS 1 was frozen and before reading historical AUQ/UX reports. PASS 1 SHA-256: `C70776A76F5C4DD12C3BF82F6FF42D921B60AB2915D1089EC8669E4FB1213916`.

## Evidence boundary

Prompter observations come from the actual Web/Desktop walkthrough in [PASS 1](ASTRA-PROMPTER-PASS1-PRODUCT-REALITY.md). Competitor capabilities below were checked against official documentation on 2026-09-12. This is a documented interaction-model comparison, **not** a logged-in usability trial or measured performance ranking of ChatGPT, Claude, Kimi and ZCode. Vendor claims about model superiority are not adopted as evidence. Account-specific availability was not tested. Some older Codex documentation URLs redirect to the current ChatGPT Learn documentation; citations use the resolved pages.

A small additional control sent the raw trivial request to the same locally configured GLM provider. That is a model/API control, not a test of any competitor application or downstream agent execution.

## The relevant competitive standard

The competition is already about maintaining a useful work relationship: obtain the right context, act, expose the result, accept correction, preserve continuity. Merely inserting a natural-language understanding step is insufficient differentiation.

| Officially documented capability | What it changes about the comparison |
|---|---|
| ChatGPT/Codex projects associate chats with shared sources or local folders; self-contained tasks can start without a project. [Projects](https://learn.chatgpt.com/docs/projects) | Context can precede the user's next instruction. A workspace label without context access is much weaker. |
| Ongoing ChatGPT/Codex work can be steered in the same conversation; the goal can be changed while work continues. [Long-running work](https://learn.chatgpt.com/docs/long-running-work) | Understanding is revisable during work, rather than completed once before an execution handoff. |
| The app's review pane exposes actual Git changes and line-specific feedback. [Code review](https://learn.chatgpt.com/docs/code-review?surface=app) | Trust is supported by inspecting consequences, not only by inspecting a preparatory specification. |
| ChatGPT can preview generated office files alongside the conversation. [Work with files](https://learn.chatgpt.com/docs/artifacts-viewer) | A user's requested deliverable can become the central object, instead of another instruction to obtain it. |
| Claude artifacts support conversational revision, versions and contextual error repair; the documentation also notes limitations of edits and memory. [Artifacts](https://support.claude.com/en/articles/9487310-what-are-artifacts-and-how-do-i-use-them) | Separate result presentation can coexist with continued conversation. This does not prove perfect intent synchronization. |
| Claude projects provide reusable files/instructions across related chats, with explicit context-sharing boundaries. [Projects](https://support.claude.com/en/articles/9519177-how-can-i-create-and-manage-projects) | Reusable context is an existing substitute, not automatically a Prompter moat. |
| Kimi documents autonomous tool use, progress and direct office/web/research deliverables. [Agent overview](https://www.kimi.com/en/help/agent/agent-overview) | Supporting non-code outcomes would bring Prompter into an established competitive arena. |
| Kimi projects combine related chats with files read on demand and project instructions. [Projects](https://www.kimi.com/en/help/features/project) | Cross-task continuity must beat ordinary project context, not a blank chat. |
| ZCode describes an integrated task, context, permissions, terminal and review workflow. [ZCode Agent](https://zcode.z.ai/en/docs/agent-framework) | A launcher and stdout theater are not equivalent to a full execution relationship. |

None of these facts proves that an incumbent always understands a vague request. They establish the appropriate alternative against which Prompter must earn its extra interaction.

## Why coherent products feel coherent

The following are reviewer design judgments, inferred from those interaction models and the Prompter walkthrough—not claims of measured user preference.

**One enduring object.** A user can recognize the task or deliverable while the system moves through research, editing and verification. Prompter has an enduring *session*, but success changes meaning: first it is a decision interview, then a specification, then a process run. The same objective is not evaluated across those transitions.

**Progressive disclosure follows the user's decision.** A source list matters when a claim needs checking; a diff matters when accepting a change; a permission boundary matters before action. Prompter correctly collapses reasoning and research details, but exposes provider and cap policy before delivering value, and an authority protocol before every output. The information is not always wrong; its timing is.

**The command remains available.** A good work surface lets users add missing context and redirect the task without translating themselves into the current stage. Prompter's strongest interaction is choosing an answer, so correction outside that slot is awkward. “Something else” is necessary but does not replace a continuing conversation.

**Waiting is connected to a useful outcome.** Long work can be credible when intermediate findings reduce uncertainty or a partial result is inspectable. Stage labels alone do not establish progress. Showing raw model reasoning is not a substitute for an honest description of what was learned, what remains and whether user input is needed.

**Trust includes recovery and consequences.** Prompter preserves state and exposes provenance categories. Those are useful. But the ability to correct a resulting file, understand a failed execution and carry that correction forward is missing from its main transaction. An impeccably labeled wrong task remains wrong.

### Craft comparison by layer

| Layer | Prompter finding | Strategic implication |
|---|---|---|
| Cosmetic | Readable, consistent colors and borders; excessive cards/labels, duplicate result headings, mixed language in Desktop | A focused editorial/design pass can improve this after choosing the product |
| Information hierarchy | Technical onboarding, empty project controls, multiple explanations of pipeline stages, authority prose preceding the useful result | Remove decisions that do not belong to the first-use task |
| Interaction | Choice panel is strong; persistent correction and post-result iteration are weak | Changing spacing alone will not make the product feel more intelligent |
| State communication | Stage labels, source receipts, Retry and history are real strengths; recovery detail hides in reasoning | Preserve operational honesty; report user-relevant progress |
| Keyboard and navigation | Ctrl/Cmd+Enter for initial submission; source implements sidebar shortcut and Back; no complete keyboard audit | Do not claim accessibility parity based on click tests |
| Architectural UX | Universal artifact endpoint; Markdown edits detached from intent; no execution-feedback loop | This is the principal coherence deficit |
| Restraint | One useful question can justify a panel; a URL request should not need the entire workbench | The product must be capable of declining to add a layer |

Released beside mature AI products today, Prompter would be credible as an experimental developer utility. It would not be credible as a broadly superior way for ordinary people to get things done. That is a scope judgment, not a prediction that nobody would like its UI.

## Substitution analysis

The comparison is **raw user request → capable system** versus **raw user request → Prompter → the same capable system**. The downstream system must receive the same permissible files, tools and user decisions. Giving Prompter hidden intent or richer context would make the comparison invalid.

| Task | Direct route, conceptually | What Prompter could add | Current judgment |
|---|---|---|---|
| Official website | Retrieve/return the link | At most reliable verification | Additional clarification and compilation are negative value |
| Rename photos by date | Inspect available files/metadata; show preview; execute with an undo map | Preserve a consequential naming preference across a handoff | Weak unless transfer measurably avoids rework; current Web cannot inspect the folder |
| School appointment idea | Clarify the booking resource/users and costly policy choices; show a small proposal | Help a nontechnical owner discover a decision they did not know mattered | Plausible value; must beat a competent conversation with the same model |
| Intermittent login 401 | Inspect repository, logs and reproduction; diagnose before prescribing a fix | Preserve business constraints and accepted behavior | A preparatory model with less context may actively reduce value |
| Noisy arcade recording research | Examine a recording, clarify the research target, review evidence and design a discriminating experiment | Keep objectives and evidence boundaries stable across research/execution | Potential on sustained work; one search augmentation and a prompt do not establish it |
| Starting a paper | Obtain assignment constraints/materials, narrow the question, begin an outline | Reduce the intimidating first decision | Potential for some novices; no basis for assuming more structure helps |
| Monthly invoice work | Inspect anonymized samples and actual destination; identify recurring exceptions | Preserve month-to-month decisions and verify accepted outputs | Strong candidate to test recurrent value; no current proof of demand or savings |
| Already clear instruction | Execute it | Usually nothing; perhaps preserve constraints at transfer | Prompter should bypass rather than manufacture added prose |

### Same-model negative control

Raw `DeepSeek 官网`, same provider/model, no search or tools, `maxOutputTokens: 8192`, one SDK request, no Prompter system prompt: returned the website address without a question in **17.634 seconds**, 17 input tokens and 760 output tokens. [Raw evidence](evidence/pass2-raw-trivial.json).

The response is still too long and contains unverified/outdated-looking product descriptions. It is not a gold answer. However, it satisfies the obvious request before adding that material. In Prompter, the first analysis alone took about 106.7 seconds and was followed by a question, visible by 134.5 seconds. The comparison supports a narrow conclusion: **the extra product framing can make the same model less useful on a trivial task**. It does not establish a general speed ratio; request timing, nonstreaming versus streaming, output form and server conditions differ. Neither path verified the current official site during generation.

## What would count as added value?

“The artifact is more sophisticated than the input” is the wrong baseline. A raw request is not supposed to contain all the intelligence that an agent will later contribute. Comparing an intelligent artifact to a human's terse input assigns the model's ordinary competence to Prompter.

The useful comparison is the **incremental probability of an accepted outcome**, after paying for extra user work, waiting, reading, setup and handoff. Measure separately:

- Critical misunderstandings corrected before they cause rework.
- User-authored constraints preserved in the actual result.
- Active user minutes, total elapsed time and repeated explanations.
- Task completion and recovery after new evidence or a changed preference.
- Voluntary return when the user has a real next task and their normal AI remains available.

Do not combine those immediately into a weighted quality score that hides tradeoffs. A serious authority violation cannot be compensated by nicer formatting.

At minimum, compare three approaches: ordinary raw-request conversation; the same strong model with a short, well-written clarification/assumption instruction; full Prompter. Let each use normal follow-up interaction, and run the actual downstream task. A separate strong-model Prompter arm distinguishes product architecture from GLM-specific behavior. Blind the result review where possible, while collecting unblinded user effort and preference honestly.

## Competitive verdict before historical evidence

The broad additional layer is **not justified by current evidence**. There is a credible narrower hypothesis: users with consequential, evolving work may benefit when their priorities and decisions survive the journey through different AI tools and returned results. That hypothesis is about continuity and avoided rework; good prompt generation would be one implementation detail.

The harder strategic question is distribution. The user who most needs low-burden help is least likely to configure BYOK and multiple CLI tools. The person willing to do that setup already has capable alternatives. Prompter must select a reachable initial user group and prove recurring benefit within their existing workflow. An app, a plugin, or even a lightweight export/import routine should be chosen by that evidence—not by the existence of the Electron code.
