# Prompter

Turn a rough request into a Markdown work order you can review before an agent edits your project.

[简体中文](README.zh-CN.md) · [Install](#install) · [Configure a model](#configure-a-model) · [Work order format](docs/WORK-ORDER-V2.md) · [Release notes](RELEASES.md)

> Add a health check to billing. The load balancer needs a response even when the database is down.

A work order makes the decision testable. For example, **GET /healthz returns 200 with the database offline**, with a request test to prove it. Review that interpretation, add a constraint, or copy the brief into your coding agent. The default workflow ends at handoff.

## Install

Use PowerShell on Windows with Git and Node.js 22.19+. Prompter runs [Pi](https://pi.dev) as a subprocess. The current launcher and Pi lookup use Windows commands.

~~~powershell
npm install -g @earendil-works/pi-coding-agent@1.8.0
git clone https://github.com/Daozhu1007/Prompter.git
npm ci --prefix .\Prompter\tui
$prompter = (Resolve-Path .\Prompter\prompter.cmd).Path
~~~

In the same shell, switch to a **trusted project** and launch the TUI. Pi runs with `--approve`, which trusts project-local resources.

~~~powershell
Set-Location C:\path\to\your-project
& $prompter
~~~

The current directory owns the run history. For future shells, add the cloned directory to PATH or invoke the launcher by its full path.

## Configure a model

Type `/model`. Choose **Add model** if you already have models. Pick the protocol your endpoint supports, then enter the following fields.

| Field | Example or behavior |
| --- | --- |
| Provider ID | `openkodo` works even behind a proxy. Leave blank to infer from the URL. |
| Base URL | Paste the API root from your provider, e.g. `https://gateway.example/v1` for Chat Completions. Omit `/chat/completions`. |
| API key | Masked during entry. Blank keeps an existing key. |
| Model ID | Exact ID from the provider, including any namespace. |
| Display name | Optional label for this model. |

Chat Completions, Responses and Anthropic Messages are supported. Use a separate ID for each URL and protocol combination. Reopen `/model` to check the selection. Saving does not test credentials.

## Review and hand off

| Task | In the TUI |
| --- | --- |
| Compile a request | Enter to submit, Ctrl+J for a newline, Esc to stop |
| Inspect the result | F3 for the work order, F6 for model output |
| Revise | F4 to recompile with notes, F5 to revisit a run |
| Share | F2 copies the brief, F8 exports the bundle |
| Use ZCode | F7 copies `/prompter <id>` |
| Get help | `/help` for commands, `/language` for English or Chinese |

For ZCode, add the cloned [plugins directory](plugins/) as a local marketplace, install **prompter** from **dev-prompter**, then paste the F7 command in plan mode in the same project. Review the proposed plan before approving execution.

## Files and privacy

- `.prompter/workorders/` holds the Markdown files. The validator checks the request hash, required sections and anchor strings. Review the meaning yourself. [Read the provisional v2 contract](docs/WORK-ORDER-V2.md).
- `.prompter/requests/`, `runs/` and `logs/` under the workspace state directory contain inputs, evidence and diagnostics. Review exports for sensitive content. Requests and relevant context go to the selected model.
- `~/.prompter/config.json` stores preferences. **API keys are stored in plain text** in `~/.prompter/pi/agent/models.json`. Keep that file private.

## CLI

~~~powershell
& $prompter "Add a health check that works without a database"
& $prompter --list
& $prompter -r
& $prompter --no-evidence --model "provider/model" "Review the migration plan"
& $prompter --help
~~~

The experimental `--run` option executes work and runs a judge without an approval step. Omit it for planning.

## Development

~~~powershell
cd tui
npm test
npm run typecheck
node test/app-smoke.ts
~~~

[Terminal UI](tui/src/ui/) · [Pi transport](tui/src/engine.ts) · [Validator](tui/src/workorders.ts) · [Agent prompts](agent/) · [MIT license](LICENSE)
