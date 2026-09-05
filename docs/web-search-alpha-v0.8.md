# Prompter v0.8.0 — Model-Agnostic Web Search Alpha

Product acceptance report for the v0.8.0 implementation of the "Prompter Web
Search Infrastructure" spec (Phase 2, following completed Phase 1 research).

**Product principle held intact:** Web Search is a Prompter capability, not a
model capability. Nothing in the clarification loop asks the LLM provider
whether it can search; every provider (Anthropic / OpenAI / OpenAI-compatible /
mock) flows through the same Prompter-owned Search Layer. There is no
Prompter-owned metered search credential: for Alpha, search requests go
directly from the user's Prompter client to anonymous hosted MCP search
endpoints (Exa, Parallel) — no API keys, no server-side proxy, no
Brave/Tavily dependency.

---

## 1. Architecture implemented

### 1.1 Prompter Search Layer (`src/lib/search/`, new)

```
WebSearchProvider.search(queries, deps)
  → NormalizedSearchEvidence[]
  → SearchOutcome { status: "ok", provider, evidence } | { status: "failed", reason }
```

- `types.ts` — provider-neutral contracts. `NormalizedSearchEvidence` is the
  ONLY form that leaves the module: `{ title, url, snippet, provider, query }`.
  Exa/Parallel-specific output never reaches Intent Core.
- `mcp.ts` — tolerant stateless transport. Direct client → hosted MCP
  `tools/call` (OpenCode-style single-shot JSON-RPC, no initialize/handshake —
  verified stateless on both endpoints). Accept sends BOTH
  `application/json, text/event-stream`; responses are parsed tolerantly for
  plain JSON, JSON arrays, and SSE `data:` framing (Exa always answers in SSE
  framing even to plain JSON requests — verified live). No forbidden browser
  headers are set. Failures surface as `McpCallError { kind: http|protocol|tool }`.
- `providers.ts` — the two adapters:
  - **Exa** `web_search_exa({ query, numResults: 4 })` — one MCP call per
    query (max 2); parses the `Title:/URL:/Published:/Author:/Highlights:`
    block format; a provider fails only when EVERY call fails (partial merges
    survive).
  - **Parallel** `web_search({ objective, search_queries[], session_id })` —
    all queries in ONE call; parses the JSON `results[]` document; the
    Prompter session id rides along as `session_id` (Parallel's anonymous
    rate-limiting key; a random UUID, no personal data).
  - Parsing is tolerant and never invents content: unmappable blocks, invalid
    URLs, and empty snippets are skipped.
- `index.ts` — orchestration:
  - **Auto selection** is deterministic per Prompter session (FNV-1a of the
    session id → exa | parallel), so a session stays stable while traffic
    distributes across providers.
  - **One fallback attempt at most** in auto mode (primary fails on timeout /
    4xx / 5xx / unusable response → the other provider once). A user-pinned
    provider is honored as-is (no fallback).
  - `runWebSearch` **never throws** — every failure resolves to a `failed`
    outcome. `SEARCH_TIMEOUT_MS = 25_000` per provider call, fully separate
    from the v0.7.2 LLM progress-aware timeout/recovery system.
  - Evidence is deduped by URL and capped (`MAX_EVIDENCE_ITEMS = 6`,
    snippets ≤ 800 chars) so the augmented prompt stays small.

### 1.2 Research decision (§4)

`ResearchNeed { needed, reason, queries[], freshness }` is part of the Intent
Analysis structured output — the LLM decides **semantically** (no keyword
heuristics exist anywhere in the code; the system prompt carries the
decision contract: search for current models/software/products/comparisons/
unfamiliar named entities, skip when material was supplied or external
knowledge would not change the understanding). At most TWO focused queries
per research cycle (schema normalizer clamps to `MAX_SEARCH_QUERIES = 2`).
"Search to understand, not to complete the downstream task" is an explicit
prompt rule.

### 1.3 One research augmentation pass (§5)

```
Original Idea
→ first Intent Analysis (produces ResearchNeed)
→ [needed ∧ Web Search enabled ∧ ≥1 usable query ∧ not yet researched]
    → phase `researching` (Prompter search layer, direct MCP, no LLM)
    → normalized evidence
    → second Intent Analysis (same analyzeIdea operation + webEvidence payload)
→ clarification continues from the SECOND (authoritative) analysis
```

The second-pass prompt states the evidence may refine, revise, contradict, or
overturn the first working theory, and that research is already done.
**Loop guard:** research fires exactly once per session, at the first
`analysisOk`. A second-pass analysis that still returns
`researchNeed.needed = true` is recorded but never re-searched — the
`researchStatus !== "none"` gate makes every later path (second pass, retry,
Back/revision, reloaded session) inert. No search → analyze → search loops.

### 1.4 Provenance (§7)

Web evidence keeps web-search provenance and is a **separate session field**
(`researchEvidence`), never merged into the user's `sources` (which render
under the first user message) and never promoted into IntentState by any code
path. The evidence carries `provider`/`query`/`title`/`url` metadata. The
analysis prompt's existing hard rules (external/cited material informs
workingTheory/decisionFrontier but must never become requirements,
constraints, decisions, or acceptance criteria) extend to web evidence with
an explicit never-promote instruction. All v0.7 provenance guarantees are
untouched; old persisted sources default to user origin unchanged (the
`SourceRef` type was not modified at all).

**Design note (deliberate deviation from the spec's sketch):** the spec
suggested an `origin: "user" | "web-search"` field on the source types "if
necessary". It was not necessary — merging web results into the user-source
list would place Prompter-fetched material inside the user's message
attachments, which weakens provenance. Web evidence instead lives in its own
typed, persisted field with richer metadata (provider + query), which is the
same guarantee with a stronger separation.

### 1.5 Session state (§6)

Additive fields on `sessionSchema` (all defaulted, so pre-v0.8 sessions load
unchanged):

| field | purpose |
| --- | --- |
| `researchNeed: ResearchNeed \| null` | latest semantic decision; its queries arm/restore the research pass |
| `researchStatus: "none" \| "ok" \| "failed"` | the deterministic research lifecycle (the running state is the phase itself) |
| `researchEvidence: SearchEvidence[]` | normalized web evidence, persisted for reload/inspection |

- Back/revision never re-triggers research (checkpoints don't touch research
  fields; `researchStatus` stays whatever it is).
- Reloading a researched session never auto-searches again.
- A session persisted mid-`researching` self-heals: restore bumps `attempt`
  (researching is in `ASYNC_PHASES`) and the hook re-dispatches the search.
- Failed research never loops (status `failed` is terminal for the cycle).
- Start Over / new session gets a fresh lifecycle (`emptySession()`).

### 1.6 Settings / consent (§8)

`webSearch: { enabled, provider }` is stored leniently inside the existing
config document (`z.unknown().optional()` + `resolveWebSearch()`, the
established pattern). **Migration default is conservative: disabled with
provider "auto"** — every config persisted before v0.8 keeps exactly the data
flows it opted into, because enabling search means sending queries directly
from the device to third-party providers, and that requires explicit consent.
The Settings dialog gains a minimal "Web Search" section (enable toggle,
Provider Auto/Exa/Parallel) with the required disclosure: *"Search queries
are sent directly from your device to third-party search providers such as
Exa or Parallel…"* plus the never-promote statement. **No API-key fields in
v0.8.0** (no search BYOK). Settings were not redesigned.

### 1.7 UX (§9)

No frontend redesign. A `researching` phase renders a ProgressCard ("Checking
current web sources…") with small status transitions in the thinking panel
("Deciding whether current information is needed — yes: … / Checking current
web sources… / Found N usable result(s) via exa — updating understanding…").
StatusPill shows "Searching…". No raw MCP JSON, no rich source cards; the
clarification UI remains Choice-first.

### 1.8 Failure behavior (§10)

Search is augmentation, not a dependency. When both providers fail (or the
research succeeds but yields zero usable evidence), `researchOk` continues
from the first-pass Understanding with a small non-fatal session notice
("Web search was unavailable — continuing with the initial understanding."),
and clarification proceeds normally. The session never enters the fatal error
state because of search; search errors never touch structured-output repair,
LLM timeout recovery, or compiler error recovery. Belt-and-braces in the
hook: even an unexpected throw during the research pass resolves through
`researchOk(status: "failed")`.

---

## 2. Files changed

**New**
- `src/lib/search/types.ts`, `src/lib/search/mcp.ts`, `src/lib/search/providers.ts`, `src/lib/search/index.ts`
- `tests/web-search-layer.test.ts`, `tests/web-research-flow.test.ts`, `tests/web-research-settings-prompts.test.ts`
- `tests/web-search-live-smoke.test.ts` (manual-only, `LIVE_SMOKE=1`)
- `tests/web-research-live-acceptance.test.ts` (manual-only, `LIVE_ACCEPTANCE=1`)
- `docs/web-search-alpha-v0.8.md` (this report)

**Modified (all additive)**
- `src/lib/schemas.ts` — `searchEvidenceSchema`, `researchNeedSchema` +
  wire schema + normalizer; `wireAnalysisResultSchema.researchNeed` (nullish);
  `sessionSchema` research fields; `phaseSchema` + `researching`;
  `analyzeIdeaPayloadSchema.webEvidence`; `llmConfigSchema.webSearch`.
- `src/lib/types.ts` — re-exports + `emptySession()` research defaults +
  `OperationResultMap.analyzeIdea.researchNeed`.
- `src/lib/constants.ts` — `MAX_SEARCH_QUERIES`, `WEB_SEARCH_FAILED_NOTICE`.
- `src/lib/config.ts` — `resolveWebSearch()` (conservative migration default).
- `src/lib/llm/prompts/intent-analysis.ts` — researchNeed contract in the
  system prompt; web-evidence section in the second-pass prompt.
- `src/lib/engine/reducer.ts` — `researching` async phase; `analysisOk`
  one-shot research gate (+ `researchNeed`, `webSearchEnabled`);
  new `researchOk` action (second-pass re-entry / non-fatal continue).
- `src/hooks/useSessionMachine.ts` — `researching` effect (client → MCP
  direct via `runWebSearch`, never fatal); `webEvidence` payload on the
  second analysis; `researchNeed`/`webSearchEnabled` at decision time.
- `src/lib/llm/operations.ts` — `finalizeOperationResult(analyzeIdea)` passes
  the normalized `researchNeed` through the envelope.
- `src/lib/llm/mock.ts` — mock analysis returns `researchNeed.needed = false`
  (the offline mock never attempts network search).
- `src/components/SettingsDialog.tsx` — Web Search section + disclosure;
  saves `webSearch` in both save branches.
- `src/components/ProgressCard.tsx`, `StatusPill.tsx`, `ThreadView.tsx` —
  `researching` phase rendering.
- `tests/sidebar-grouping.test.ts` — builds its session fixture via
  `emptySession()` (mechanical: new state fields).
- `package.json` — version 0.8.0.

**Untouched (per §11):** Intent Core vNext semantics, UnderstandingState,
Decision Frontier, v0.7.2 progress-aware timeout/recovery, v0.7.3
checkpoints/Back/revision, v0.7.5 pending-turn rendering, compiler
semantics + reconcile/render, harness/Ignite execution flow, existing URL
fetch behavior (`src/lib/sources/*` unchanged), Electron shell. No
ZCode/OpenCode/Claude Code spawning for search.

---

## 3. State-machine changes

```
idle → analyzing ──(researchNeed.needed ∧ enabled ∧ ≥1 query ∧ status="none")──→ researching
        │  (otherwise: unchanged decision)                                            │
        │                                                                 researchOk(ok, evidence>0)
        │◀────────────────────────────── analyzing (2nd, authoritative) ◄──────────────┘
        │                                            │
        └──(researchOk failed/empty: non-fatal)──→ questionGenerating/compiling (1st-pass state)
```

- `researching` added to `phaseSchema` and `ASYNC_PHASES` (restore self-healing).
- The `analysisOk` research gate is the loop guard (see 1.3).
- `researchOk` is terminal-only: it never produces `error`, and `retry` cannot
  target a failed search (there is no `llmFailed` from research).

---

## 4. Provider / fallback behavior

- Auto: deterministic per-session primary (`selectAutoProviders`), exactly one
  fallback to the other provider on failure; pinned providers get no fallback
  (explicit choice — documented decision).
- Per-call timeout 25 s; total attempts per research cycle ≤ 2 provider calls
  (Exa = 1 MCP call per query ≤ 2; Parallel = 1 MCP call total).
- Verified live: Exa answers in SSE framing, Parallel in plain JSON; both
  anonymous, both `access-control-allow-origin: *` (browser-direct works).

---

## 5. Migration behavior

- Old sessions: three additive defaulted fields — pre-v0.8 sessions parse
  with `researchNeed: null`, `researchStatus: "none"`, `researchEvidence: []`
  (covered by tests K1).
- Old configs: `resolveWebSearch()` maps missing/garbage to
  `{ enabled: false, provider: "auto" }` (covered by tests). Documented
  choice: **search stays OFF for existing users until they enable it**.
- Old analysis outputs (models without `researchNeed`): normalize to `null`,
  which disables research — behavior identical to v0.7.5.

---

## 6. Automated tests

**395 tests / 27 files, all green** (353 pre-existing + 42 new). CI uses
mocked fetch only — no live endpoint dependency.

- `tests/web-search-layer.test.ts` (21): envelope extraction (JSON/SSE/mixed),
  Exa + Parallel normalization, query caps, deterministic auto selection,
  one-fallback (429 / 5xx / unusable body / hanging timeout), pinned
  no-fallback, complete-failure reasons, JSON-RPC error + isError handling,
  dedupe cap, no-request-when-no-queries.
- `tests/web-research-flow.test.ts` (11): reducer-driven full flows with
  scripted analyses + the REAL search layer (mocked fetch) —
  **B** no research → zero requests; **C** search occurs, evidence enters the
  second analysis, clarification waits; **D** theory A → B (evidence
  overturns); **E** loop guard (second pass still `needed=true` → exactly one
  cycle); **I** complete failure non-fatal (first understanding continues,
  notice set, never the error phase); **J** provenance (evidence stays in its
  own class; intent/sources untouched); **K1/K2/K3** old sessions load,
  round-trip persistence, Back never re-researches; **A** identical search
  behavior for Anthropic/OpenAI/OpenAI-compatible configs; disabled/no-query
  gates stay shut.
- `tests/web-research-settings-prompts.test.ts` (10): conservative migration
  default (null/missing/garbage), provider normalization, config round-trip
  preserving unrelated keys, Settings disclosure + no search API-key fields,
  system-prompt research contract, second-pass evidence + never-promote
  language, `researchNeed` normalization clamps (≤2 queries, empties dropped).
- **L regression:** the full pre-existing suite (Back, retry, pending-turn
  rendering, Decision Frontier, timeout/recovery, schemas, sessions, sources,
  compiler) remains green.

---

## 7. Manual live smoke test (§13)

Through the REAL Search Layer (not raw curl), one tiny request per endpoint,
2026-09-05:

| provider | latency | result | normalized shape |
| --- | --- | --- | --- |
| Exa (`mcp.exa.ai/mcp`) | 2415 ms | ok | 4→6 items, title/url/snippet/query |
| Parallel (`search.parallel.ai/mcp`) | 2561 ms | ok | 6 items (invalid-URL rows dropped) |

Discovery probes (same session) also verified: stateless `tools/list` +
`tools/call` (no handshake), `web_search_exa` / `web_search` tool names and
argument schemas, and `access-control-allow-origin: *` on both endpoints.
No load testing, no rate-limit probing. CI does not depend on this.

---

## 8. Product acceptance walkthroughs (§14)

Real end-to-end runs through the REAL reducer + REAL LLM operations (BYOK
provider: OpenAI-compatible `omen-alpha` via the user's own configured
endpoint — the model Prompter itself is used with) + REAL search layer.
Recorded by `tests/web-research-live-acceptance.test.ts` (`LIVE_ACCEPTANCE=1`).

### Case 1 — Current AI-model request ✅ (the headline result)

- **Idea:** "I want to know the details of GPT-6 Astra and create an AI
  capability ranking."
- **First Working Understanding:** generic — "interested in evaluating or
  comparing AI models… the ranking likely needs defined criteria and a
  comparison set" with four generic frontier decisions (scope, criteria,
  form, detail level).
- **ResearchNeed:** `needed=true`, freshness `current` — "Understanding the
  current state of GPT-6 Astra… requires fresh, accurate information that I
  cannot reliably know from training data."
- **Queries (2):** official details/capabilities of GPT-6 Astra; Astra vs
  leading models on standard benchmarks.
- **Search:** ok, ~2.0 s via Parallel, 6 evidence items (OpenAI API docs,
  Bloomberg launch coverage, Vellum/Artificial Analysis/DataCamp benchmark
  write-ups, Wikipedia).
- **Revised Working Understanding (authoritative):** the theory now states
  GPT-6 Astra is *confirmed shipped (Sep 3, 2026)* with concrete specs
  (model id `gpt-6-astra`, ~1.05M-token context, reasoning-effort tiers,
  gated cyber capabilities behind a trusted-access program) — and explicitly:
  *"the fetched evidence overturns any 'rumored/upcoming model' framing"*
  and *"the 'details' half is largely answerable from current sources,
  concentrating the real uncertainty in the ranking half."* The frontier
  changed from generic scope questions to genuinely open decisions (which
  model set, what 'capability' means, evidence basis, how to treat gated
  capabilities, deliverable form) — several options name real competitor
  models from the evidence.
- **First clarification question:** "Which set of models should the capability
  ranking cover?" (OpenAI lineup only / cross-vendor frontier / whole-market).
- **Verdict:** Web Search materially improved BOTH the understanding (it
  resolved the model's factual existence/specs and re-pointed the frontier at
  the real open decisions) and the next question (it now targets the actual
  uncertainty instead of re-asking what research already answered).

### Case 2 — Current software/API request ✅

- **Idea:** daily Linear → Slack standup digest integration.
- **Run A (omen-alpha):** ResearchNeed `needed=false` — the integration
  *concept* is stable knowledge; the understanding and frontier (team
  definition, deployment target, message format, schedule) were already
  well-formed, and the first question ("what exactly counts as the team's
  assigned tasks") targets a user judgment web data cannot answer. Zero
  search requests; mechanism stayed consistent.
- **Run B (DeepSeek, earlier session):** ResearchNeed `needed=true` (freshness
  `recent`) → searched ("Linear API documentation…", "Slack API … block
  kit…") → evidence (Linear GraphQL API docs, Slack Block Kit docs) grounded
  the second theory in feasible implementation paths and surfaced
  GraphQL/Block-Kit specifics in the frontier.
- **Verdict:** the semantic gate behaves correctly on both sides — search
  fires when the model judges current API state material to understanding,
  and stays silent when it would only serve downstream implementation.
  Either way, clarification proceeds and questions target user decisions.

### Case 3 — Stable non-search task ✅

- **Idea:** "Rewrite my product landing page copy to be shorter and more
  benefit-focused. Here is the current copy: …"
- **First Working Understanding:** precise and provisional — a self-contained
  copy-editing task with all source material supplied.
- **ResearchNeed:** `needed=false`, `queries: []` → **zero search requests**.
- **Clarification:** decision frontier empty (all material user-supplied;
  remaining latitude is wording-level) → **compiled straight away with zero
  interruption** — the v0.7 execution-ready semantics hold; v0.8 adds no
  overhead to tasks that do not need research.
- **Verdict:** no links added, no questions manufactured — exactly the
  desired behavior for a stable supplied-material task.

**Key acceptance question:** *"Did Web Search materially improve Prompter's
understanding or the next question?"* — **Yes, for Case 1** (the flagship
current-facts case): the understanding went from "possibly a recent or future
model" to evidenced, current, specific — and the first question moved from
generic scoping to the genuinely-open ranking decisions. Case 3 proves the
feature stays out of the way when it should.

---

## 9. Known limitations / production blockers

1. **Anonymous-endpoint fragility (production blocker for scale, not for
   alpha):** the free anonymous MCP endpoints are rate-limited and can change
   or disappear without notice. The swappable `SearchProvider` interface is
   the designed answer (BYOK/OAuth/provider-native search later), but Alpha
   has no SLA. Fallback + non-fatal semantics contain the blast radius.
2. **CORS/network dependence of the direct-client path:** verified live today
   (`access-control-allow-origin: *` on both endpoints), but if either
   provider tightens CORS, browser-direct search breaks silently — the
   non-fatal notice keeps the loop alive. (Corporate proxies that block
   these domains fail the same way.)
3. **Explicit provider ≠ fallback:** a pinned provider gets no automatic
   fallback (respecting explicit choice); Auto is therefore the recommended
   default. Documented in Settings copy.
4. **Evidence freshness fields unused in transport:** `ResearchNeed.freshness`
   is recorded but Alpha does not translate it into provider-side date
   filters (Exa/Parallel MCP schemas here expose none); recency is conveyed
   by the query wording itself.
5. **No per-source rendering:** evidence is visible only as the count in the
   research status line and via session persistence; rich source cards were
   explicitly out of scope for v0.8.
6. **Second-pass quality depends on the model honestly re-deciding:** the
   engine enforces the loop guard unconditionally, but a model could still
   emit `needed=false` on the first pass for a topic it should have searched
   (semantic gate, no heuristic backstop — by design, per spec §4).
7. **Parallel `session_id` privacy note:** the Prompter session UUID is sent
   as Parallel's anonymous rate-limit/correlation key. It is a random UUID
   with no personal data, but it does make a session's search calls
   correlatable at that provider.

---

## 10. Verification (§15)

- `npm run typecheck` — clean.
- `npm test` (vitest) — 395 passed / 27 files.
- `npm run build` (Next.js production) — success.
- `npm run build:electron` — success.
- Version bumped to **0.8.0**.
