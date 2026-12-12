<div align="center">

# Prompter

**A planner, not an executor.**

Prompter turns a raw request into a reviewable work order, then stops.
Review, approval, and execution belong to your agent's plan mode.

[English](README.md) · [简体中文](README.zh-CN.md)

<sub>Developer preview · Node.js 22.19+ · Windows, macOS, Linux</sub>

</div>

---

A prompt is a message. A work order is an artifact: content-addressed,
validated, portable, and reviewable before anything runs. Prompter compiles the
first into the second and gets out of the way.

## Why Prompter

- **Intent, not transcription.** The compiler restates the request as a plan
  with deliverables, anchors, a self-contained execution brief, and observable
  done criteria.
- **Review before execution.** The output is a Markdown work order that a human
  and a plan-mode agent can inspect and amend. Prompter never executes it.
- **Local by construction.** Runs live in `<workspace>/.prompter/`; provider
  keys live in your home directory. Nothing is written into the installation or
  committed to the project.
- **Provider-agnostic.** Chat Completions, Responses, and Anthropic-compatible
  endpoints are configured in one place. The work order is plain Markdown, so
  any plan-mode agent can consume it.

## How it works

```text
┌──────────────┐    ┌──────────────────┐    ┌──────────────────┐    ┌───────────────────┐
│ raw request  │───▶│ read-only        │───▶│ work order       │───▶│ review, approval, │
│              │    │ evidence         │    │ (plan draft)     │    │ execution         │
└──────────────┘    └──────────────────┘    └──────────────────┘    └───────────────────┘
                      Prompter                Prompter                agent plan mode
```

Prompter is the left half of the loop: it compiles and validates. The right half
is a plan-mode agent that reads the work order, explores the workspace
read-only, asks only for genuine gaps, and returns an executable plan.

## Quick start

### Requirements

- Node.js 22.19 or newer
- An API key for a Chat Completions, Responses, or Anthropic-compatible provider
- Optional: ZCode, for the plan-mode handoff

### Run from source

Windows:

```powershell
git clone https://github.com/Daozhu1007/Prompter.git
cd Prompter
.\prompter.cmd
```

macOS / Linux:

```bash
git clone https://github.com/Daozhu1007/Prompter.git
cd Prompter
node tui/src/main.ts
```

The first launch walks through provider, base URL, key, and model selection.
Configuration is written to `~/.prompter/` (`%USERPROFILE%\.prompter\` on
Windows) and never enters the repository.

### Compile a request

1. `cd` into the project you want planned, then run `prompter`.
2. Type the request. `Enter` compiles it.
3. Review the plan card: `F3` opens the work order, `F2` copies the execution
   brief, `F7` copies `/prompter <id>`.
4. Paste `/prompter <id>` into the same workspace's ZCode plan mode.
5. Approve the plan there. Execution stays outside Prompter.

## Keys

| Key | Action |
| --- | --- |
| `Enter` | Compile the current request |
| `Ctrl+J` | Insert a newline |
| `Esc` | Interrupt the current compile, or step back |
| `F2` | Copy the execution brief |
| `F3` | Open the work order |
| `F4` | Recompile with notes |
| `F5` | Run history |
| `F6` | Expand raw model output |
| `F7` | Copy `/prompter <id>` |
| `F8` | Export the handoff bundle |
| `Ctrl+C` | Copy the active selection; with no selection, clear the editor or exit |
| `PgUp` / `PgDn` / wheel | Scroll the transcript and viewers |

## The work order

A work order is a plan draft, not a form. It carries the request hash, a short
list of anchors that must survive review, an execution brief, an optional
user-run section, and the evidence that proves completion.

````markdown
---
schema: prompter/wo/2
request_sha256: 9f2c…c41a
run: .prompter/runs/20261212-2310-ab12
language: en
title: Add a health endpoint to the billing service
anchors:
  - /healthz
  - billing-service
deliverables:
  - GET /healthz returns 200 with {"status":"ok"}
---

# Add a health endpoint to the billing service

## Background

The load balancer needs a liveness probe that does not touch the database.

## Approach

Add a handler beside the existing router, register it before the auth
middleware, and cover it with a request test.

## Execution brief (§5)

```prompter-brief
Implement GET /healthz in the billing service...
```

## User-run steps

```prompter-manual
Apply the production manifest change after review...
```

## Done

```prompter-done
`GET /healthz` returns 200 with {"status":"ok"} in the test suite and in a local run...
```
````

The canonical request lives at `.prompter/requests/request-<sha8>.txt`.
`runs/<id>/request.txt` is host-managed working state and is never trusted for
the hash.

The validator checks what can be checked deterministically:

- `schema` is `prompter/wo/2`, and `request_sha256` matches the canonical copy
- `run` resolves to a directory inside the workspace
- every anchor appears in the body and is a noun, identifier, host, filename,
  path, or literal string — never a verb phrase
- every host or URL from the request appears in the body
- `prompter-brief` and `prompter-done` are present and non-empty
- refusal, authorization-confirmation, and professional-referral phrases are
  rejected unless the line explicitly negates them

Presence is not fidelity. Anchor checks prove that a string survived, not that
the plan is faithful; that judgment still belongs to review. See
[`docs/WORK-ORDER-V2.md`](docs/WORK-ORDER-V2.md) for the full provisional
contract.

## Workspace

Everything a run produces stays inside the current project:

```text
<project>/.prompter/
  .gitignore                  # "*"
  config.json                 # optional local overrides
  runs/<runId>/
    request.txt               # working copy, host-managed
    meta.json
    evidence.md
    handoff/
  workorders/WO-<id>.md
  requests/request-<sha8>.txt # canonical request bytes
  logs/
```

New artifacts never land in the installation directory, which holds Prompter
itself: prompts under `agent/`, sources under `tui/`, and the plugin under
`plugins/`. Runs left there by pre-v2 versions are read-only history.

## Configuration

| Path | Contents |
| --- | --- |
| `~/.prompter/config.json` | Selected provider/model, language, evidence policy |
| `~/.prompter/pi/agent/models.json` | Providers and models, including API keys |
| `~/.prompter/drafts/` | Unsubmitted editor drafts |

Keys stay in the user profile, outside every project. Prompter does not claim
to set POSIX permissions on Windows; protect the directory with normal user
account controls.

## ZCode plugin

`plugins/` is a local plugin marketplace. In ZCode: **Plugin marketplace → Add
marketplace → `D:\Code\Prompter\plugins` → Personal → dev-prompter → install
`prompter`**.

The plugin ships a command and a skill only — no hooks, no `!!` shortcut, and no
auto-matching of ordinary messages. After installation, use `/prompter` in plan
mode to load a compiled work order as the plan draft.

## CLI

```text
prompter "request"              compile → work order + handoff
prompter --list                 list runs in this workspace
prompter -r                     open the TUI history
prompter --run "request"        compile → clean executor → judge (experimental)
prompter --root <dir> "request" compile into another workspace
prompter --model <id> "request" override the model
prompter --no-evidence "request" skip the read-only evidence stage
prompter --lang <auto|zh|en>    override the interface language
prompter --help
```

Exit codes: `0` success, `2` no work order or validation failure, `3` invalid
usage.

## Design principles

- **Planner and executor are separate.** Prompter produces artifacts; it does
  not run them. `--run` is an experimental harness for testing the executor and
  judge, not the product path.
- **Deterministic checks where possible.** Hashes, paths, anchors, hosts, and
  required fences are validated mechanically. Everything else is a warning and
  a review question.
- **No hidden routing.** Prompter does not watch messages, install hooks, or
  rewrite prompts from the plugin. You invoke it explicitly.
- **One workspace, one history.** Runs are scoped to the directory you started
  in, so planning one project never leaks into another.

Prompter is not a sandbox, a permission system, or an execution engine. Those
belong to the agent you hand the work order to.

## Architecture

| Path | Responsibility |
| --- | --- |
| `tui/src/` | Terminal app, run state machine, plan store, handoff export |
| `tui/src/workorders.ts` | Work-order parsing, canonical request checks, validation |
| `tui/src/engine.ts` | Pi subprocess transport (JSON events, cancellation) |
| `agent/` | Model-facing prompts: compiler, explorer, executor, judge |
| `plugins/prompter/` | ZCode command and skill |
| `docs/` | Contract, work-order spec, TUI wireframe, research notes |

The TUI shell is built on [`@earendil-works/pi-tui`](https://www.npmjs.com/package/@earendil-works/pi-tui)
1.8.0. Pi runs as a child process agent runtime; Prompter owns the state machine,
storage, validation, and interface.

## Development

```bash
cd tui
npm install
npm test                # 51 tests
npm run typecheck

# Model-backed end-to-end; spends tokens and is opt-in.
PROMPTER_E2E=1 node test/e2e-plan.ts
```

On PowerShell, set the variable first:
`$env:PROMPTER_E2E=1; node test/e2e-plan.ts`.

## Status

`v2.0.0` is a ground-up TUI and workspace rewrite. The work-order format is
`schema: prompter/wo/2`, currently **provisional**: fields may change with the
compiler prompt, validator, and tests in the same commit. The stable surface is
the artifact layout, the CLI, and the plan-mode handoff. Expect breaking changes
before `v2.1`.

## Acknowledgements

Prompter stands on [Pi](https://pi.dev) and `pi-tui` for the terminal runtime,
and on ZCode plan mode for the review-and-execute half of the loop. The
work-order format follows the plan-mode contract that shaped the compiler
prompts.

## License

MIT © 2026 Limitime. See [LICENSE](LICENSE).
