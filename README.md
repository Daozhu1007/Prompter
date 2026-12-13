<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/prompter-dark.svg">
  <img src="docs/assets/prompter-light.svg" width="90" height="80" alt="Prompter">
</picture>

# Prompter

**A planner, not an executor — turn requests into reviewable plans, then stop.**

[English](README.md) · [简体中文](README.zh-CN.md)

[![ci](https://github.com/Daozhu1007/Prompter/actions/workflows/ci.yml/badge.svg)](https://github.com/Daozhu1007/Prompter/actions/workflows/ci.yml)

<sub>Developer preview · Windows · Node.js 22.19+ · MIT</sub>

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

## Terminal interface

The welcome screen, plan card, history, and viewers share one layout: a logo,
one focus, and a footer with the keys for the current screen. A text render:

```text
        ████████▄
        ██  >_  ██   Prompter
        ████████▀     A planner, not an executor
        ██

   ─ Request ─────────────────────────────────────────
   Enter compile   Ctrl+J newline   / commands   F5 history
```

## Quick start

### Prerequisites

- Windows and Node.js 22.19 or newer
- An API key for a Chat Completions, Responses, or Anthropic-compatible provider
- Optional: ZCode, for the plan-mode handoff

The Pi runtime ships as a dependency, so there is no separate install step.

### Install

Pick one.

**npm:**

```powershell
npm install -g prompter-tui
```

**Try it without installing:**

```powershell
npx prompter-tui
```

**Installer** — self-contained under `%LOCALAPPDATA%\Prompter`, adds it to your PATH:

```powershell
irm https://raw.githubusercontent.com/Daozhu1007/Prompter/main/install.ps1 | iex
```

Set `PROMPTER_REF` to a tag to pin a version. Re-running the command upgrades in place; your history and keys live in the project and in `~/.prompter`, not in the install directory.

**From source:**

```powershell
git clone https://github.com/Daozhu1007/Prompter.git
npm install --prefix .\Prompter
```

### Run from your project

```powershell
# installed
prompter

# from a checkout
$prompter = (Resolve-Path .\Prompter\prompter.cmd).Path
Set-Location C:\path\to\your-project
& $prompter
```

Your working directory determines where history and work orders are saved. Pi
starts with `--approve`, so use trusted projects only. `prompter --doctor` prints
the runtime, the bundled Pi path and the workspace paths when something looks
wrong.

### Configure a model

Type `/model`. If you already have a model, choose **Add model**. Select Chat
Completions, Responses, or Anthropic Messages according to your provider's
documentation, then enter the API root, key, and full model ID.

The provider ID is optional: leave it blank for automatic detection. Reuse an ID
to add a model to the same endpoint; a blank key keeps the saved credential. Use
a separate ID for each URL and protocol combination.

> **Provider note.** OpenKodo uses `openkodo` as its provider ID; paste its API
> root into Base URL. Other gateways follow the same pattern: a stable ID, the
> API root, and a model ID.

### Compile a request

1. Type “Add a `/healthz` endpoint to billing-service that works without a database connection” and press `Enter`.
2. Press `F3` to read the [work order](#the-work-order). Use `F4` to add notes and compile again.
3. Press `F2` to copy the brief. For ZCode, press `F7` and paste `/prompter <id>` into plan mode in the same project.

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

Here is a complete example adapted from the health check walkthrough. Compare
the endpoint, service name, and acceptance criteria with the original request.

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
the hash. The `prompter-manual` block is optional and holds steps the executor
must not run.

Anchors are the strings a cautious rewrite tends to soften: targets,
identifiers, hosts, filenames, paths, numbers, and literal parameters. The
validator checks that each anchor survives in the body:

- `schema` is `prompter/wo/2`, and `request_sha256` matches the canonical copy
- `run` resolves to a directory inside the workspace
- every anchor appears in the body and is a noun, identifier, host, filename,
  path, or literal string — never a verb phrase
- every host or URL from the request appears in the body
- `prompter-brief` and `prompter-done` are present and non-empty
- refusal, authorization-confirmation, and professional-referral phrases are
  rejected unless the line explicitly negates them

Presence is not fidelity: the validator can check that `/healthz` appears in the
work order, but a reviewer still needs to check whether the proposed handler
would touch the database. See the [work order specification](docs/WORK-ORDER-V2.md).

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

API keys are stored in plain text. Keep `models.json` private. Requests and
relevant context go to the selected model.

## ZCode plugin

Add the cloned [plugins/](plugins/) directory as a local marketplace in ZCode.
Install **prompter** from **dev-prompter**, then run `/prompter <id>` in plan
mode to load a work order. The plugin runs only when invoked.

## Reusing the setup

Prompter is the planning layer. For the ZCode engine behaviour this workflow is
tuned for, [ZCode Pandora](https://github.com/Daozhu1007/ZCode-Pandora) patches
the engine behind plan mode. It is optional and independent: neither project
requires the other.

The three install paths, their acceptance checks and the known gaps are in the
[reuse guide](docs/REUSE.md).

## CLI

```text
prompter "request"              compile → work order + handoff
prompter --list                 list runs in this workspace
prompter -r                     open the TUI history
prompter --doctor               print runtime, bundled Pi and workspace paths
prompter --run "request"        compile → clean executor → judge (experimental)
prompter --root <dir> "request" compile into another workspace
prompter --model <id> "request" override the model
prompter --no-evidence "request" skip the read-only evidence stage
prompter --lang <auto|zh|en>    override the interface language
prompter --help
```

Exit codes: `0` success, `2` no work order or validation failure, `3` invalid
usage.

The default workflow ends at handoff. The experimental `--run` option executes
work and runs a judge without an approval step.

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
| `docs/` | Work-order specification and brand assets |

The TUI shell is built on [`@earendil-works/pi-tui`](https://www.npmjs.com/package/@earendil-works/pi-tui)
1.8.0. Pi runs as a child process agent runtime; Prompter owns the state machine,
storage, validation, and interface.

## Development

```bash
npm install          # runtime dependencies, then builds tui/dist
cd tui
npm ci
npm test
npm run typecheck

# Model-backed end-to-end; spends tokens and is opt-in.
PROMPTER_E2E=1 node test/e2e-plan.ts
```

On PowerShell, set the variable first:
`$env:PROMPTER_E2E=1; node test/e2e-plan.ts`.

## Status

`v2.0.1` is the current release. The work-order format is
`schema: prompter/wo/2`, currently **provisional**: fields may change with the
compiler prompt, validator, and tests in the same commit. The stable surface is
the artifact layout, the CLI, and the plan-mode handoff. Expect breaking changes
before `v2.1`.

## Acknowledgements

Prompter uses [Pi](https://pi.dev) and `pi-tui` for the terminal runtime and
supports ZCode plan mode for work-order review.

## License

MIT © 2026 Limitime. See [LICENSE](LICENSE).
