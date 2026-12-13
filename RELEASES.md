# Release notes

## v2.1.0 · 2026-12-14

### Install from npm

`npm install -g prompter-tui` is now the primary install. The Pi runtime ships as
a dependency, so `pi` no longer has to be installed globally.

- `npx prompter-tui` for a one-off run without installing.
- `install.ps1` still provides a self-contained install under
  `%LOCALAPPDATA%\Prompter`.
- `prompter --doctor` prints the runtime, the bundled Pi path and the workspace
  paths.
- The package builds `tui/dist` before publishing; the launcher prefers it and
  falls back to the TypeScript sources in a checkout.

### Upgrading

`npm install -g prompter-tui@latest`. An existing global `pi` install keeps
working as a fallback when the bundled copy is missing.

## [v2.0.1](https://github.com/Daozhu1007/Prompter/releases/tag/v2.0.1) · 2026-12-13

### Configure a custom provider

Open `/model`, choose the API protocol and enter a Provider ID such as `openkodo`. Paste your API root into the empty Base URL field. The ID stays the same even when your gateway uses a different hostname.

- Leave Provider ID blank for automatic detection. Press Enter on an empty URL field to accept the displayed default, if present.
- Reuse an ID to add a model to the same endpoint. A blank key keeps the saved credential. A different URL or protocol requires a separate ID.
- Invalid IDs and URLs can be corrected before entering a key. Existing configurations need no migration.

### Terminal interface

- The welcome screen, editor and plan card adapt to smaller terminals. The footer shows shortcuts for the current task.
- History and settings lists retain the selected item on resize. Help and output viewers share scrolling controls.
- On a plan card, use `o` to open the work order, `r` to revise, `b` to copy the brief or `y` to copy the ZCode command.

## [v2.0.0](https://github.com/Daozhu1007/Prompter/releases/tag/v2.0.0) · 2026-12-12

Prompter 2 introduces a terminal workflow for turning requests into reviewable Markdown work orders. Run it from the project you want to plan.

### First run

Use Windows, Git and Node.js 22.19+. With the v2.0.0 source checked out, run these commands from the repository root in PowerShell.

~~~powershell
npm install -g @earendil-works/pi-coding-agent@1.8.0
npm ci --prefix tui
$prompter = (Resolve-Path .\prompter.cmd).Path
Set-Location C:\path\to\your-project
& $prompter
~~~

Choose a trusted project. Pi runs with `--approve`. Use `/model` to set the protocol, endpoint, key and model. This version infers the provider ID from the endpoint.

### What changed

- **Review before execution.** Open the work order with F3, revise with F4 and revisit earlier runs with F5. The provisional [v2 format](https://github.com/Daozhu1007/Prompter/blob/v2.0.0/docs/WORK-ORDER-V2.md) includes an execution brief, acceptance criteria and a hash of the original request.
- **Choose your handoff.** F2 copies the brief, F7 copies the ZCode plan-mode command and F8 exports a bundle. The experimental `--run` flag executes without an approval step.
- **Terminal controls.** English and Chinese interfaces, draft recovery, draggable scrollbars and explicit Ctrl+C copying for selected text.

### Upgrading from v1

- New runs live under `<project>/.prompter/`. Earlier runs in the installation directory remain read-only.
- Preferences moved to `~/.prompter/`. Legacy provider settings can migrate from `agent/models.json`. Protect `~/.prompter/pi/agent/models.json`, which contains plain-text API keys.
- For ZCode, reinstall **prompter** from the [local marketplace](https://github.com/Daozhu1007/Prompter/tree/v2.0.0/plugins) to pick up the v2 command and skill.

The release passed 51 tests and TypeScript checks. Model-backed testing is opt-in.
