<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/prompter-dark.svg">
  <img src="docs/assets/prompter-light.svg" width="90" height="80" alt="Prompter">
</picture>

# Prompter

**Turn requests into reviewable plans.**

Prompter writes a Markdown work order in your terminal. Check the requirements, revise the approach, and hand the plan to your coding agent.

[English](README.md) · [简体中文](README.zh-CN.md) · [Release notes](RELEASES.md)

<sub>Developer preview · Windows · Node.js 22.19+ · MIT</sub>

</div>

---

## How it works

```text
┌──────────────┐    ┌──────────────────┐    ┌──────────────────┐    ┌───────────────────┐
│ raw request  │───▶│ read-only        │───▶│ work order       │───▶│ review, approval, │
│              │    │ evidence         │    │ (plan draft)     │    │ execution         │
└──────────────┘    └──────────────────┘    └──────────────────┘    └───────────────────┘
                      Prompter                Prompter                agent plan mode
```

Prompter keeps the original request, workspace evidence and work order in the project's `.prompter/` directory. Each order includes an execution brief and acceptance criteria. Press `F2` to copy the brief or use the [ZCode plugin](#zcode-plugin) to open the full order.

## Quick start

### Run from source

You'll need Windows, Git and Node.js 22.19+. Prompter runs [Pi](https://pi.dev) as a subprocess. In PowerShell, replace the project path below with your own.

```powershell
npm install -g @earendil-works/pi-coding-agent@1.8.0
git clone https://github.com/Daozhu1007/Prompter.git
npm ci --prefix .\Prompter\tui
$prompter = (Resolve-Path .\Prompter\prompter.cmd).Path

Set-Location C:\path\to\your-project
& $prompter
```

Your working directory determines where history and work orders are saved. Use trusted projects only. Pi starts with `--approve`. Add the cloned directory to PATH to use the `prompter` commands below.

### Configure a model

Type `/model`. If you already have a model, choose **Add model**. Select Chat Completions, Responses or Anthropic Messages according to your provider's documentation.

For OpenKodo, enter `openkodo` as the Provider ID. Paste the API root into Base URL, then enter your key and the full model ID. The display name is optional. The model will appear under OpenKodo even if you use a proxy.

Leave the provider ID blank for automatic detection. A blank key keeps the existing credential. Use a separate ID for each URL and protocol combination.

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

Here is an excerpt from the health check example. Compare the endpoint, service name and acceptance criteria with the original request.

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

The validator can check that `/healthz` appears in the work order. A reviewer still needs to check whether the proposed handler would touch the database. See the [work order specification](docs/WORK-ORDER-V2.md).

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

API keys are stored in plain text. Keep `models.json` private. Requests and relevant context go to the selected model.

## ZCode plugin

Add the cloned [plugins/](plugins/) directory as a local marketplace in ZCode. Install **prompter** from **dev-prompter**, then run `/prompter <id>` in plan mode to load a work order. The plugin runs only when invoked.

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

The default workflow ends at handoff. The experimental `--run` option executes work and runs a judge without an approval step.

## Architecture

| Path | Responsibility |
| --- | --- |
| `tui/src/` | Terminal app, run state machine, plan store, handoff export |
| `tui/src/workorders.ts` | Work-order parsing, canonical request checks, validation |
| `tui/src/engine.ts` | Pi subprocess transport (JSON events, cancellation) |
| `agent/` | Model-facing prompts: compiler, explorer, executor, judge |
| `plugins/prompter/` | ZCode command and skill |
| `docs/` | Work order specification and logo |

The TUI shell is built on [`@earendil-works/pi-tui`](https://www.npmjs.com/package/@earendil-works/pi-tui)
1.8.0. Pi runs as a child process agent runtime; Prompter owns the state machine,
storage, validation, and interface.

## Development

```bash
cd tui
npm ci
npm test
npm run typecheck

# Model-backed end-to-end; spends tokens and is opt-in.
PROMPTER_E2E=1 node test/e2e-plan.ts
```

On PowerShell, set the variable first:
`$env:PROMPTER_E2E=1; node test/e2e-plan.ts`.

## Acknowledgements

Prompter uses [Pi](https://pi.dev) and `pi-tui` for the terminal runtime and supports ZCode plan mode for work order review.

## License

MIT © 2026 Limitime. See [LICENSE](LICENSE).
