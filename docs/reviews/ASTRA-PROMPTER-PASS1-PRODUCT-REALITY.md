# PASS 1 — Blind Product Reality Audit

Baseline: `v0.17.0`, `d67f5a5e0a58cdd85dc341e04f055357f3171f91`. Review date: 2026-09-12. This document is frozen before PASS 2 and before opening historical AUQ/UX reports. Later findings belong in later documents.

## Method and limits

I read the current README, package, application components, schemas, state machine, compiler, provider/recovery interfaces, search and desktop bridge. I started Next.js on loopback port 3107, used an isolated headless Edge profile, and launched the actual Electron shell with an isolated profile on port 3108. I exercised the mock clarification/artifact flow, first-use settings, responsive rendering, refresh behavior and desktop harness detection. I also started a real `GLM-5.3-Flash` session using the existing local Anthropic-compatible configuration; credentials were neither printed nor copied into review evidence. Search was off, matching that configuration. No downstream agent was dispatched.

The blind boundary is imperfect and must be disclosed: an initial version check included five recent commit summaries, which exposed some historical claims. Current source also contains historical comments. I did **not** open any AUQ/UX report, case bank, verdict or aggregate before writing this pass. This is a report-blind audit, not a claim of complete ignorance of history. The conclusions below rely on current code and my own observed interaction; none uses those commit-summary evaluation numbers.

The mock is explicitly scripted and semantically neutral. Its output proves interface behavior, not language understanding. The real sample here is one trivial request, observed through its first question; no population-level quality or latency estimate is possible. No external user participated. Screenshots are from a development build: the Next.js development indicator is not treated as a production design defect. The initial narrow-screen screenshot caught a resize transition and is not evidence of a persistent layout fault; a settled 390px check showed no horizontal document overflow. Full keyboard/screen-reader and OS integration audits were not performed.

## What product did the developers actually build?

Prompter is a BYOK, locally persisted **interactive task-specification builder** with an optional local coding-agent launcher. Its principal transaction is: submit an idea, let a model formulate a working interpretation and unanswered decisions, answer generated choices, receive a structured instruction document. The desktop shell adds workspace selection, process spawning and a log/file/preview theater after that transaction.

It has three overlapping identities:

| Surface | Actual identity | Consequence |
|---|---|---|
| README | A small choice-first prompt compiler whose product ends at the artifact | Sets an understandable but outdated boundary |
| Web UI | “Intent Workbench”; Idea → Understanding → Research → Decisions → Artifact | Presents a miniature work process, with compilation as success |
| Desktop | The same workbench plus dispatch into a local coding harness | Suggests ownership of execution without owning its full conversation or outcome |
| Core types | Analysis/question/update/compile operations; terminal `AgentReadyArtifact` | There is no first-class direct-answer, URL or completed-user-outcome result |

The README still says v0.1 Alpha, browser-only, at most five questions, stable-phase-only persistence. The package is v0.17.0; desktop exists; the default cap is 12, with Unlimited bounded at 30; transient sessions are persisted and can resume. These are material differences in expected behavior, not just a missed version badge. Sources: [README](../../README.md), [package](../../package.json), [constants](../../src/lib/constants.ts), [session hook](../../src/hooks/useSessionMachine.ts).

The front page promises any agent can execute the resulting task. All four example chips concern building software or automating computer work. The code repeatedly names coding agents as the assumed downstream recipient. “Intent Workbench” is wider language than the actual transaction.

## Actual user experience

### First use and input

The first interaction is an automatically opened provider dialog. It asks for provider, model ID, API key, optional/required base URL, question cap, search enablement and search-provider choice. At 1440×1000, its footer is below the initial modal viewport. The text explains transport and fallback details before the user has received any benefit. This is reasonable configuration for a developer utility; it contradicts the stated low-burden experience for an ordinary person.

Once configured, the home screen is legible and reasonably restrained. It has a consistent teal accent, clear title, generous whitespace and a central composer. It is not visually chaotic. However, the headline, paragraph, examples and five-stage pipeline explain a process more than a concrete benefit. “Start clarifying” tells users what the software wants to do to them. The separate link row competes with the composer. Empty users see project/grouping controls before having a project. These are hierarchy and product-definition problems; a new palette would not solve them.

Input accepts text, up to three images and URLs. It does not accept general document/file sets or inspect a local repository before understanding the request. A selected workspace is metadata at this stage, not evidence available to the model. Sources: [IdeaInput](../../src/components/IdeaInput.tsx), [App](../../src/components/App.tsx), [session hook](../../src/hooks/useSessionMachine.ts).

### Clarification and correction

The choice panel has a clear dominant question and large click targets. “Something else…” is a real escape hatch. Reshuffle, Done and revising a previous answer are valuable control mechanisms. Recommendations are labeled as model-generated. The working interpretation is visible and explicitly provisional. These are substantive strengths.

Nevertheless, user expression becomes a sequence of answers to the system's questions. There is no persistent free-form composer for “Actually, that is not what I mean” during analysis, compilation or after completion. The working-understanding card opens details rather than letting the user directly correct its interpretation. The generated choices frame the decision space; choosing a card commits both its label and explanatory wording. A user may click the closest broad label without endorsing every embedded implication. That is a product concern even when the selection is faithfully recorded.

“Every option is equally valid” is too categorical: some alternatives may be impractical or inappropriate under the user's situation. “Suggested” should communicate a reason and preserve choice, rather than combine an endorsement with a blanket equivalence. Source: [ClarificationView](../../src/components/ClarificationView.tsx).

### Waiting, errors and research

Busy states tell the user the stage: analyzing, checking sources, deciding what to ask, updating intent, compiling. Raw reasoning is collapsed. This is better than an unexplained spinner. However, status text predominantly describes internal work. It does not show an already useful result that the user can accept while deeper work continues. “Start over” is the visible escape during work; preserving and redirecting the work is not the main interaction.

Errors are contextual and support Retry when possible; current state is preserved in the reducer. This is a good reliability foundation. Upstream messages and error codes remain prominent, while provider recovery notices are appended to the collapsed reasoning surface. A recovering operation can therefore look unchanged to a user who does not open that disclosure. I inspected these paths in code; I did not deliberately cause a live provider failure in this pass.

Research has a useful receipt: queries, sources and unavailable-search status remain inspectable. But the current lifecycle is one initial augmentation, at most two queries and six evidence items; it cannot research again after a later user answer introduces a new issue. Search is not a research workbench. Its receipt says evidence updated understanding without proving that the interpretation actually changed. Sources: [ProgressCard](../../src/components/ProgressCard.tsx), [ErrorView](../../src/components/ErrorView.tsx), [ResearchReceipt](../../src/components/ResearchReceipt.tsx), [search](../../src/lib/search/index.ts), [reducer](../../src/lib/engine/reducer.ts).

### Artifact and continuity

The artifact is editable and copyable. Requirements, recommendations and remaining uncertainty are visibly distinguished, and empty optional sections are omitted. That is useful for reviewing instructions before handing them off.

The artifact also repeats its objective as a component heading and a Markdown heading. Every artifact starts with a long authority protocol. The user sees a procedural instruction document even for a tiny task. In the mock walkthrough, a one-line photo request produces an entire page of specification, interpretation and generic methodology. That example is not evidence of live-model verbosity; it demonstrates the fixed presentation tax.

Editing changes Markdown only; the underlying intent, decisions and artifact object remain unchanged. Recompile uses that unchanged intent. Thus an important correction can exist in the displayed/exported text without becoming the canonical intent. That is an architectural discontinuity, not a typography problem. After completion, the actions are Copy, Edit, Recompile and Start a new session. There is no return channel for a downstream agent's discoveries or the user's assessment of the result. Sources: [ArtifactView](../../src/components/ArtifactView.tsx), [render](../../src/lib/compiler/render.ts), [reducer](../../src/lib/engine/reducer.ts).

Refresh returns to the home view; the session is available in the sidebar. Source supports resumable transient operations when reopened. This is recoverability, but not a continuous user objective across investigation, execution and verification. A run's process exit is recorded; whether the user's goal was achieved is not.

## Real trivial-task observation

Input: **“DeepSeek 官网”**. Provider: existing `GLM-5.3-Flash` configuration, search off. The standalone connection test succeeded in **2.643 seconds**. The app's first analysis occupied approximately **106.7 seconds** before `generateQuestion` began. The first question was visible when inspected at **134.5 seconds**; this is an observation bound, not an exact first-render measurement. See [raw session and operation evidence](evidence/pass1-live-trivial.json).

The working theory treated these as competing intentions:

1. Give the official website/chat entry.
2. Build a website resembling DeepSeek's site.
3. Collect material from the site.
4. Research the company/products.

It explicitly justified the website-building interpretation as plausible **because this compiler feeds a coding agent**. It then said nothing in the input favored one interpretation and required the user to choose. The generated question repeats that the user supplied no verb.

This is a revealing failure. The model already named the likely website addresses in its working theory, yet the interface withheld the simple useful outcome behind a decision panel. The compiler's own purpose expanded the ambiguity. The user is being asked to resolve alternatives that the product introduced. This sample cannot establish an average failure rate, but it directly contradicts complexity-proportional interaction and demonstrates a causal product-framing problem worth testing independently.

Search-off means official links were not verified in this run. Providing a short verified link or directly transferring the request would be appropriate behavior; speculative reconstruction of the user's intention is not necessary here. I selected the literal URL option after capturing the above evidence; follow-through belongs to PASS 3 and will not alter this frozen pass.

## Desktop reality

I launched the actual shell, compiled a mock artifact, and observed the Ignite panel. It detected OpenCode 1.18.11 and Claude Code 2.1.239, with ZCode unavailable. It offers a generated workspace or a selected folder, with mixed Chinese/English labels. I did not launch a harness, create user work or verify execution success.

Desktop is currently a **prototype and maintenance liability**, with a potentially useful handoff experiment inside it. It starts a local Next development server, relies on installed CLI protocols and exposes selection/configuration concepts that the original human problem hoped to absorb. Its supported IDs are ZCode, OpenCode and Claude; naming Codex in artifact copy does not constitute a Codex execution adapter.

The bridge contains sensible safeguards—one live run, explicit spawn, stop, restart marked interrupted, isolation between renderer and Node. But execution uses `bypassPermissions` for the Claude family and `--auto` for OpenCode. The UI's custom-folder acknowledgment establishes that files may change; it does not express a granular execution mandate. This is a concrete mismatch with the strength of the upstream “human authority” promise, even though no unsafe action was executed in this review. Source: [adapters](../../src/lib/harness/adapters.ts), [Electron main](../../electron/main.ts), [IgniteCard](../../src/components/IgniteCard.tsx).

The theater reports process/tool/file events and a local preview. It has no observed mechanism to reconcile an agent's new evidence with the user's original decision state. Launching an agent therefore broadens apparent product responsibility faster than it strengthens the core understanding claim.

## Verification and evidence

`npm test -- --reporter=json` on the baseline: **676 passed, 7 skipped, 0 failed; 47 test files**. This is evidence of regression coverage, not customer value. Electron TypeScript compilation passed. No production build or real downstream execution was used as evidence. No product source was modified.

Screenshots: [first use](evidence/pass1-first-use.png), [home](evidence/pass1-home.png), [mock question](evidence/pass1-question.png), [mock artifact](evidence/pass1-artifact.png), [actual desktop shell with mock artifact](evidence/pass1-desktop.png), [live trivial question](evidence/pass1-live-trivial.png). Mock state: [session](evidence/pass1-mock-session.json).

## First-pass verdict, before historical explanations

The code expresses a careful system for controlling how a model turns uncertain instructions into an agent task. The UI expresses a staged workbench. The README expresses an early prompt generator. Those definitions overlap, but they are not the same product promise.

The product has real craft in state preservation, explicit alternatives, source visibility and the separation of user decisions from recommendations. It is much less convincing at deciding when its own process is unnecessary, absorbing setup complexity, allowing natural correction, and carrying understanding into verified execution. It currently **manages the preparation of an instruction artifact** more clearly than it **understands and advances a human want**.

If I knew nothing about this team's intentions, I would think it was trying to become **a requirements interview and prompt workbench for people who use coding agents, gradually growing its own lightweight agent IDE**. I would not infer a general “Human Want → Executable Capability” product from the actual experience.
