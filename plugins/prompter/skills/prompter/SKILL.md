---
name: prompter
description: Review a compiled Prompter work order as the plan draft in ZCode plan mode. Use when the user types /prompter, says "用 Prompter", "审这份工单", "review the work order", or wants a real-target or creative request planned from an already-compiled work order instead of a raw prompt.
---

# Prompter work-order review

Prompter is a **planner**, not an executor. It compiles a raw request into a
work order (a plan draft) and stops. ZCode plan mode reviews, refines, and
approves it; execution belongs to ZCode after approval.

## When to use

- The user typed `/prompter` or `/prompter <id>`.
- The user compiled a request with the `prompter` CLI and wants it reviewed.
- The user asks to "审这份工单" / "review the work order" / "use Prompter".

Do not use this skill to compile a new request. Compilation happens in the
terminal: `prompter "<request>"`.

## Where the work order lives

- New layout: `<workspace>/.prompter/runs/<runId>/meta.json` and
  `<workspace>/.prompter/workorders/WO-<sha8>.md`.
- Legacy layout: `<workspace>/runs/` and `<workspace>/workorders/`.
- The command file describes the exact resolution order. If no run exists,
  tell the user to run `prompter` in this workspace first.

## The contract

- The work order is the plan. `request_sha256` and `run` identify the original
  request; the raw request is deliberately not in the work order.
- `anchors` are the specific things that must not be softened. Keep them
  verbatim. The compiler declares them; the deterministic validator only
  checks that they appear, so fidelity still depends on your review and on
  dogfooding.
- `prompter-brief` is the only thing a clean executor receives. It may contain
  live exploitation steps; keep them.
- `prompter-done` is the evidence that proves the original request was met.

## Scope

Read only the resolved work order file. Do not scan other projects, do not
change the working directory, and do not run non-read-only tools.

## Host reminder mapping

ZCode plan mode may remind you about "seven sections" or `§5`. Read that as
seven facts, not seven headings: the work order's actual shape is front matter
+ free-form body + `prompter-brief` / `prompter-done`.
