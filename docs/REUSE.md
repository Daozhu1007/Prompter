# Reusing this setup

Prompter and [ZCode Pandora](https://github.com/Daozhu1007/ZCode-Pandora) are
two independent layers, not one installation package. Chinese version:
[REUSE.zh-CN.md](REUSE.zh-CN.md).

- **Prompter** turns a request into a reviewable work order and stops. It does
  not execute anything.
- **Pandora** patches the ZCode engine behind plan mode. It adds no workflow.

Neither calls the other. They meet in one human step: pasting a work order into
plan mode.

## Three paths

| Path | Install | Gets you | Success |
|---|---|---|---|
| A | Prompter | A work order any agent can receive | `.prompter/requests/request-<sha8>.txt` and a work order exist |
| B | A + ZCode plugin | Plan-mode review of the work order | `/prompter` reports a run id and an absolute path |
| C | B + Pandora | The engine behaviour this setup is tuned for | `verify` reports `OK`, engine `47aca882…` |

Each path is verifiable on its own. Stop at the first failure.

## A — Prompter only

Windows and Node.js 22.19+. The Pi runtime ships as a dependency.

```powershell
irm https://raw.githubusercontent.com/Daozhu1007/Prompter/main/install.ps1 | iex

Set-Location C:\path\to\your-project
prompter
```

Without installing, run it from Git:

```powershell
Set-Location C:\path\to\your-project
npx -y github:Daozhu1007/Prompter
```

From source: clone, then `npm install --prefix .\Prompter` and use `prompter.cmd`.

Run it from the project you want to plan: the startup directory decides where
`.prompter/` lives. Configure the model with `/model` (protocol, base URL, key,
full model ID). Keys land in `~/.prompter/pi/agent/models.json` in plain text.

`prompter "request"` compiles. `F3` opens the work order, `F2` copies the
brief, `F7` copies `/prompter <id>`, `F8` exports a handoff bundle.

Accept when: `prompter --list` shows the run, the front matter has
`schema: prompter/wo/2` and a 64-hex `request_sha256` that matches
`.prompter/requests/request-<sha8>.txt`, and both `prompter-brief` and
`prompter-done` are non-empty. Otherwise the exit code is `2`.

Pi starts with `--approve`, so only run this in projects you trust.

## B — Add ZCode plan mode

1. ZCode → plugin marketplace → add a local marketplace pointing at the cloned
   `Prompter/plugins` directory.
2. Install **prompter** from **dev-prompter**, then open a new task.
3. Compile in the same project. The CLI prints `plan mode  /prompter <id8>`.
4. In that project, switch ZCode to plan mode and run `/prompter <id8>`.
5. Review the plan it returns and approve with `ExitPlanMode`.

The command resolves `.prompter/runs/*/meta.json` from the session's project
root, so the workspace must match the one you compiled in. It reads that one
work order only, keeps every anchor verbatim, and does not fetch the raw
request.

Accept when `/prompter` prints an absolute path that exists, and the returned
plan still carries the brief and done blocks.

## C — Add Pandora

The Pandora release asset is an **engine overlay, not a runnable app**. You need
a ZCode v4.0.0 install whose `resources/glm/zcode.cjs` is
`0de95ddd65d7712a3beeccc8ee6de53ea0ce96338eb427e52b2717ba2f3afe19`
(15,849,173 B). Check that hash first; `apply` does not verify the base it
overwrites. The Pandora README records where the 4.0.0 build is still served and
the installer checksum.

```powershell
git clone https://github.com/Daozhu1007/ZCode-Pandora.git
cd ZCode-Pandora
.\scripts\apply.ps1 -InstallDir "C:\Path\To\ZCode"
```

macOS: `./scripts/apply.sh "/Applications/ZCode.app"`, then re-sign ad hoc —
replacing a sealed resource invalidates the signature.

Accept when `verify` reports `OK` and the installed engine is
`47aca882efe422e7620e32e439058201527b81e886ae9782cbfbfb491e1fbdff`.
Roll back by restoring `zcode.cjs.pre-pandora-<timestamp>`.

## Two credential stores

ZCode authenticates itself. Prompter authenticates `pi` separately through
`~/.prompter/pi/agent/models.json`. A working ZCode session does not imply a
working Prompter session; a 401 in Prompter is expected until `/model` is
configured.

## What is published and what is not

- Published: the Prompter product tree (`tui/`, `agent/`, `plugins/`, `docs/`)
  and the Pandora 2.0.0 snapshot.
- Not published: Prompter's `experiments/`, `patches/`, `run-kean/`,
  `docs/research/` and plan-mode lab notes; Pandora's `r8` builder.
- The public Pandora engine is the 2026-12-06 build. Later local changes
  (plan-related, 2026-12-09) are not in the chain, so a reader following these
  documents reproduces the snapshot, not the author's current machine.

## Checklist

1. `node -v` ≥ 22.19
2. `pi --version` is 1.8.0
3. A compile produced a work order and a canonical request copy
4. `request_sha256` matches the canonical copy
5. `prompter --list` lists the run
6. `/prompter` reports a run id and an absolute path
7. With Pandora: `verify` reports `OK`

## If you are the maintainer

1. Keep both repositories' `LICENSE` in place; the Pandora grant excludes the
   vendor engine bytes.
2. The overlay cannot provide the app; the Pandora README points at the
   versioned CDN path for 4.0.0 and lists the installer checksum.
3. Keep the cross-links current; each repository explains the other in one line.
