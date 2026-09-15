# Prompter

## Prompter Next P0

**你告诉我想把什么事情办成。剩下的，我们先把下一步做对。**

独立的本机产品入口：目标输入、材料只读查看、证据与未知、确认后的整理副本、核验收据。

```powershell
npm install
npm run build
npm run next:desktop
```

[十分钟试用](docs/next/P0-OWNER-TEST.md) · [产品约定](docs/next/P0-PRODUCT-CONTRACT.md) · [实现与能力边界](docs/next/P0-IMPLEMENTATION-REPORT.md)

内部名称为 **Prompter Next P0**；没有 v0.18 或新的公开发行。
下面保留 legacy 产品的原始说明，`npm run desktop` 仍打开旧版。

---

## Legacy Prompter

Prompter turns a vague natural-language idea into a structured, **Agent-ready task
artifact** through low-friction, choice-first AI clarification. The product ends at
the artifact — you hand it to Claude Code, Codex, Gemini CLI or any other agent
yourself.

**Status: v0.1 Alpha** — a working vertical slice, not production-ready.

Prompter is the product; the **Intent Compiler** is the core mechanism inside it.
Architecture terms such as `IntentState` and Agent-ready Artifact keep their
original names.

## Core interaction

1. Describe your idea in plain language.
2. Prompter clarifies it choice-first: multiple options per question, a
   recommended one, a first-class "Something else…" path, and `Reshuffle`.
3. Your answers update a structured `IntentState` (at most 5 questions, with an
   explicit `Done` escape hatch).
4. It compiles the intent into an editable Agent-ready artifact you can copy.

## Run

```bash
npm install
npm run dev        # http://localhost:3000
```

On first launch the provider settings open automatically. Pick one:

- **OpenAI** / **Anthropic** — enter model + API key
- **OpenAI-compatible** — any `/v1`-style endpoint (DeepSeek, Ollama, OpenRouter…): model + key + base URL
- **Mock (offline)** — no key needed; simulates the whole loop for testing

Keys are BYOK: stored only in your browser's local storage, sent only to this
app's own `/api/llm` route, never logged, never put in URLs.

## Scripts

```bash
npm run dev         # dev server
npm run build       # production build
npm test            # vitest (engine, schemas, compiler, mock, provider)
npm run typecheck   # tsc --noEmit
```

## Architecture (five layers, no cross-talk)

```
UI (React components)
  → Clarification engine (pure reducer state machine, src/lib/engine)
    → Intent state (structured source of truth, src/lib/schemas)
    → Compiler (LLM compile + deterministic traceability reconcile + renderer, src/lib/compiler)
      → Provider layer (Vercel AI SDK registry: openai / anthropic / openai-compatible / mock, src/lib/llm)
```

- The UI never performs LLM orchestration; the hook maps async phases of the
  reducer to the four LLM operations (analyze / generateQuestion / updateIntent /
  compileArtifact) and dispatches validated results back as events.
- LLM output is schema-validated (zod), normalized, and repaired once on failure;
  invalid output never overwrites session state.
- Compilation is LLM-based but reconciled against the IntentState: anything that
  does not trace back to user-established content is demoted to a clearly-marked
  `Assumptions` section; unresolved questions are always kept visible.
- Session + config persist to browser localStorage; in-flight phases are never
  persisted, so a refresh always lands on a state you can act on.

## Current limitations

- Browser-only: no CLI, no accounts, no sync. Sessions and BYOK config live in a
  single browser's localStorage and are lost if that storage is cleared.
- At most 5 clarification questions per session (hard ceiling).
- Provider output quality varies; LLM output is schema-validated and reconciled,
  but artifacts should still be reviewed before being handed to an agent.
- English-only UI. Idea content and artifacts can be in any language the
  configured provider handles.
