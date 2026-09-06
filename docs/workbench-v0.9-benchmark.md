# Prompter v0.9.0 — Workbench Benchmark Report

Read-only visual/interaction study of the two mature agent products installed
on this machine, feeding the v0.9.0 Intent Workbench frontend rebuild.
Patterns, not skin — no proprietary assets or pixel layouts were copied.

Subjects:

- **ZCode** (primary) — observed live on this machine: sidebar, session
  timeline with real tool activity (this very session), collapsed/expanded
  tool rows, top context bar, composer, split preview pane.
- **Codex desktop** (secondary) — observed in idle/home state and a
  *historical* session (read-only; **zero model calls were made** — no prompt
  was sent, no task started, no run resumed).

---

## 1. App shell

| Product | Pattern |
| --- | --- |
| ZCode | Full-height 3-pane shell (sidebar / thread / optional right pane). Custom slim header, no OS menu bar. Neutral charcoal dark theme, one accent hue. |
| Codex | Classic OS menu bar + window chrome; sidebar + main. Neutral dark theme, extremely low-chroma accents. |

**ADOPT**: full-height 3-pane shell with the thread as the single column of
truth; restrained neutral surfaces with a disciplined accent budget.
**REJECT**: OS menu bar (Prompter is a focused tool; ZCode shows it is not
needed for calm desktop feel). Prompter keeps the standard Electron titlebar
(no platform hacks) but stops wasting vertical space around it.

## 2. Sidebar / navigation

| Product | Pattern |
| --- | --- |
| ZCode | Brand row + big primary "New task" button; secondary nav items; filter chips (grouped/projects); collapsible project groups; session rows = status dot + single-line ellipsized title + relative time; hover-only destructive actions; bottom-pinned identity + settings. |
| Codex | Brand dropdown; nav items; PINNED section; project groups each with sessions and scheduled-task sub-rows; "show more" expander; hover reveals archive/pin; bottom identity. |

**ADOPT**: calm single-line rows with status dot + relative time; hover-only
row actions; project groups with counts; bottom-pinned Settings; brand +
primary New Idea at top. **ADAPT**: Prompter keeps its existing Grouped /
Projects toggle and pinned-workspace behavior (not broken), but the visual
density is rebuilt: tighter rows, muted meta text, one accent for the active
row only. **REJECT**: extra top-level nav destinations (PR / plugins /
scheduled tasks) that have no Prompter meaning.

## 3. Task/session hierarchy

Both products show a strict two-level hierarchy: project → sessions, with
the active session visually pinned (accent text, no heavy background slab in
ZCode; subtle fill in Codex). Status is a colored dot, never a text pill
wall.

**ADOPT**: status dots (Prompter already has `statusDotOf`) stay the primary
status signal; the "awaiting answer" chip stays because it is the one state
that demands user action.

## 4. Main content width and whitespace

ZCode caps the thread to a comfortable measure (~700–760px) centered in the
remaining space; Codex does the same (~740px). Long lines never span the full
window.

**ADOPT**: centered thread with a max measure. Prompter's current
full-bleed-ish content reads unfinished at 1440px; a max-width container is
the single highest-leverage calmness change.

## 5. Typography

Both: one sans family, strong size contrast (large page/empty-state titles vs
13–14px body), muted secondary text, NO decorative fonts. Meta text is
smaller and lighter but still AA-readable.

**ADOPT**: a defined type scale (12/13/14/16/20/28) with muted meta style;
title case reserved for page headings; sentence case everywhere else.

## 6. Status / progress

| Product | Pattern |
| --- | --- |
| ZCode | While running: a compact live row (spinner + current step) plus a persistent Stop control; finished steps become muted history rows "· done". |
| Codex | Turn boundaries are milestone dividers: "用时 15m 11s" (elapsed) — the run becomes *history that reads as progress*. |

**ADAPT**: Prompter's live phases (analyzing/researching/updating/compiling)
render as ONE live activity row with spinner + phase copy; completed phases
become persistent timeline entries. Compile gets a milestone treatment.

## 7. Thinking / reasoning visibility

ZCode: reasoning is a collapsed single-line row — "思考过程 · 持续了 4 秒"
(thinking · took 4s) — clickable to expand; it never dominates. Prompter's
current always-open gray raw-reasoning box is the exact anti-pattern.

**ADOPT**: collapsed-by-default reasoning disclosure with a one-line
summary (and live streaming into the expanded view for power users). The
default experience stays calm; transparency is preserved (the disclosure is
still one click away, auto-opened while streaming and auto-collapsed on
completion would be too clever — stay explicitly user-controlled after
first open).

## 8. Tool call visibility

ZCode: tool rows = icon + verb + short summary + status, single line,
clickable to expand details (e.g. "7 events, 2 messages"). Long output is
collapsed; errors are inline and contextual.

**ADAPT**: Prompter's harness Theater events become the same row grammar
(status/thinking/text/tool/file/url), with tool rows carrying state
(running ✓/spinner) and collapsible detail. Research cards adopt the same
expandable-card grammar.

## 9. Research / source visibility

Codex shows a "Sources" block: a compact chip row + expandable list. File
changes show a summary card ("Edited 6 files") with per-item rows (path +
"+N −M") and a "show N more" expander — provenance as a first-class card,
not buried in a log.

**ADAPT**: the Web research receipt is exactly this pattern: collapsed
summary line ("2 searches · 5 sources · Exa") expanding to query + source
rows (title, domain, snippet). Failed research shows a muted non-fatal
receipt ("Web research unavailable — continued with the initial
understanding"). Research evidence is never rendered as user content.

## 10. User-decision moments

Both products make the *ask* the visually dominant element when input is
needed: ZCode centers attention with a highlighted composer; Codex asks
inline in the flow. Neither buries the question under history.

**ADOPT (decision-first)**: when `waitingForUser`, the Decision panel is the
largest, highest-contrast object on the workbench: step number, question,
radio-style option list with keyboard focus rings, suggested badge, footer
actions. History turns compress so the decision owns the screen.

## 11. Error / retry

ZCode/Codex: errors are inline, contextual, with one clear retry action —
never a full-page crash state.

**ADOPT**: Prompter's ErrorView keeps Retry/Start-over but loses the
oversized panel look; recovery notices (structured-output repair, restored
interrupted run) ride the timeline as info rows.

## 12. Desktop integration

Codex: workspace/env/branch context chips live *above the composer* —
ambient context, always visible, one click to change. ZCode: task title +
workspace + branch chips in the header.

**ADAPT**: Prompter's header becomes a context bar: session title + phase
pill + (model · web-search state) chips; the desktop build gets correct
window sizing, theme-matched background, overscroll/scrollbar and density
fixes so it stops feeling like a webpage in a frame.

## 13. Small details that make the UI feel mature

- Consistent 4/8px spacing rhythm; hairline (1px) borders only.
- Relative timestamps ("13h ago") muted; absolute on hover (title attr).
- Smooth but ≤200ms transitions; state animation only (spinner, caret
  rotate), no decoration.
- Focus-visible rings everywhere; aria labels on icon buttons (both do this).
- Empty states teach (one line + one action), never block.
- Scrollbars styled to the theme; scroll pinned to the newest content during
  live runs but released when the user scrolls up (ZCode behavior).

---

## Prompter mapping summary

| Benchmark pattern | Prompter v0.9 surface |
| --- | --- |
| Activity timeline rows (ZCode) | `ActivityTimeline` — persistent, derived from real state; live phase = one live row |
| Collapsed reasoning (ZCode) | `ThinkingPanel` → collapsed disclosure inside the live row, streaming when open |
| Provenance cards (Codex) | Research receipt card; sources stay cited-background |
| Milestone dividers (Codex) | Idea block header, Understanding card, compile milestone, artifact |
| Decision-first ask (both) | `ClarificationView` → Decision panel; history compresses into a decision log |
| Context chips (Codex/ZCode) | Header context bar (phase, model, web search state) |
| Centered measure | Max-width thread column |
| Desktop quality | Electron window/theme/scroll fixes, shared design system |
