# Intent Core vNext — product-quality walkthroughs

These three fixtures are manual product checks, not keyword-driven application logic. They show the qualitative contract expected from the LLM-backed intent pipeline: interpretation is provisional, user-established intent remains authoritative, and execution strategy is explicitly a Prompter recommendation.

## Case A — extremely vague

### Original Input

> I want something that helps me study better.

### Current-style interpretation / expected old behavior

The input becomes a generic “study tool” goal, followed by a tour of missing fields such as platform, persistence, integrations, scope, and acceptance criteria. Those answers may make the form fuller without first establishing which study failure the product should address.

### vNext Working Understanding

The user wants better study outcomes, but “study better” could mean three materially different problems: organizing scattered material, deciding what to do next and staying on track, or understanding and practicing difficult content. Choosing among these changes the product itself; platform and storage can wait.

### vNext clarification question / options

> Which kind of study failure should this solve first?

- **Know what to do next** — Turn goals and deadlines into a focused, adaptive study plan.
- **Understand difficult material** — Explain concepts and create practice that exposes weak spots.
- **Keep materials under control** — Organize notes, files, and course content so they are easy to retrieve.
- **Stay consistent** — Emphasize routines, accountability, and progress feedback.

### Final artifact excerpt

```md
## Working Understanding (Prompter interpretation)

The first release should improve follow-through by helping the learner choose and complete the next useful study action; it is not primarily a file organizer.

## Recommended Execution Strategy (Prompter recommendation)

- Validate the core loop with one real course: capture goals and deadlines, propose today's plan, record completion, then adapt the next plan.
- Test recommendations against missed work, changing deadlines, and limited available time before expanding the feature surface.
- Let the executing agent choose implementation details; stop and ask only if a choice would change the selected planning-and-follow-through outcome.
```

**Gain:** understanding selects the underlying problem before collecting ordinary fields; the question exposes competing product directions; the artifact adds a validation loop and an autonomy boundary.

## Case B — partly explicit, with a latent motivation

### Original Input

> 我爸做会计，经常需要批量重命名文档，但他不会用 AI Agent。我想搞个东西让他这种人也能用 AI 完成这种任务。

### Current-style interpretation / expected old behavior

The likely old path treats this as a batch-renaming utility and asks about operating system, filename patterns, folder structure, or integrations. Those are relevant later, but they miss why the user mentioned AI Agents and a non-technical parent.

### vNext Working Understanding

核心问题可能不是“做一个批量重命名器”，而是降低非技术用户把自然语言意图转换成可检查、可执行的 AI 文件操作的门槛。批量重命名是第一个高频场景，也是验证信任与安全交互的样板任务；这一解释仍是可修正的 Prompter interpretation。

### vNext clarification question / options

> 第一版更应该验证哪条产品方向？

- **面向多种文件任务的引导层** — 重命名是首个模板，但交互从一开始就能扩展到分类、整理等任务。
- **把批量重命名做到极致** — 聚焦会计文档规则、预览、冲突处理和撤销，暂不抽象通用 Agent。
- **受控的自然语言 Agent** — 用户描述目标，系统生成操作计划，必须经人确认后才执行。

### Final artifact excerpt

```md
## Working Understanding (Prompter interpretation)

用批量重命名验证一种让非技术用户安全委托文件操作的交互，而不只是包装命令行能力。

## Recommended Execution Strategy (Prompter recommendation)

- 先观察并记录 3–5 个真实会计文档重命名任务，区分可模板化规则、需要推断的例外和不可逆风险。
- 以“自然语言目标 → 操作预览 → 冲突提示 → 用户确认 → 可撤销执行”为最小闭环；默认不直接改文件。
- 用非技术用户完成任务的成功率、误操作恢复能力和解释可读性验证方案，而不只测试重命名算法。
- Agent 可自行选择内部实现；遇到多义规则、覆盖文件或跨目录大规模操作时必须停下询问。
```

**Gain:** the system identifies accessibility and trust as the motivating problem, asks about the product boundary rather than a missing integration, and gives the downstream agent a concrete research-and-safety method.

## Case C — already detailed and Agent-ready

### Original Input

> Audit the current intent pipeline before editing. Trace the idea through schemas, the reducer, LLM prompts, reconciliation, rendering, persistence, and the inspector. Find where semantic evidence is lost, separate prompt/schema/memory/termination/compiler causes, cite every conclusion to code, and propose the smallest compatible change. Preserve the existing choice UI, providers, streaming, sources, Electron, workspace, and harness behavior. Typecheck, run all tests, and build.

### Current-style interpretation / expected old behavior

The old compiler can map this almost one-for-one into Objective, Requirements, Constraints, Deliverables, and Acceptance Criteria. The result is tidy but offers little advantage over sending the original paragraph directly to an agent; it may still ask for ordinary missing dimensions even though no user decision is needed.

### vNext Working Understanding

This is a diagnostic-first, evidence-bound core refactor. The user is optimizing semantic continuity and downstream execution quality while explicitly minimizing blast radius. The task already fixes scope, method, preservation boundaries, and verification, so no clarification is worth the interruption.

### vNext clarification question / options

No question. `decisionFrontier` is empty, so the state machine compiles immediately even if low-impact implementation details remain unspecified.

### Final artifact excerpt

```md
## Recommended Execution Strategy (Prompter recommendation)

- Reconstruct the real data flow first and identify the exact transition where evidence becomes lossy.
- Classify each observed failure as prompt framing, structured schema, memory wiring, termination policy, compiler behavior, or UI exposure; support every classification with a code path or test.
- Establish regression fixtures before changing behavior, then make the smallest additive state and payload changes that preserve old sessions and peripheral systems.
- Verify separately that understanding can be revised, high-value decisions control termination, and compilation adds methodology without promoting recommendations into user-confirmed requirements.
- Finish with typecheck, the full deterministic suite, a production build, the mock flow, and explicit disclosure of any pre-existing or flaky failure.
```

**Gain:** clarification correctly costs zero turns, while compilation contributes an investigation order, fault taxonomy, minimal-change discipline, and verification matrix that were not mere Markdown rearrangement.

