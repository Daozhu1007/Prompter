# PI — WORKER RUNTIME CANDIDATE (NOTE ONLY, NOT INTEGRATED)

GS-0 §25 record. Pi is a serious future candidate for the Worker Runtime layer —
the component currently filled by OpenCode 1.18.11 behind `DelegationManager`
(`src/next/delegation/worker.ts`). This note exists so the later bakeoff does
not have to rediscover the rationale.

## Status

- **Not integrated.** GS-0 deliberately did not touch the worker backend.
- **Not benchmarked for coding quality.** The largest bottleneck proven by
  ED-0/ED-1/GS-0 is goal stewardship (wrong questions, premature stops,
  evidence dumps, asking humans for discoverable world facts). Switching the
  worker runtime cannot fix any of those.
- Backend change stays isolated from brain change.

## Why Pi deserves a bakeoff

- Minimal coding-agent core: a small embeddable agent, not a CLI product to
  be subprocess-driven.
- Direct Node/TypeScript SDK — Prompter's main process could host the worker
  in-process instead of spawning `opencode run` and parsing JSONL on stdout.
- AgentSession lifecycle with first-class events (progress, tool use,
  completion) — would replace the current spawn/parse/watchdog glue in
  `worker.ts`, and could remove the Windows-specific integration defects
  ED-0 had to fix (piped stdin blocking the run; PWD env re-scoping; `--dir`
  bootstrap hang).
- Built-in prompt / followUp / steer / abort — maps directly onto the ED-1
  redelegation flow (currently a second `opencode run` against the same
  session id) and onto the visible Stop requirement (§16).
- Custom-provider support — compatible with the P0.6.1 rule that only the
  Owner's explicit in-app connection may be used, and with the per-run scoped
  config / `{env:PROMPTER_WORKER_KEY}` key channel.
- Open-source licensing; potentially much less subprocess/CLI glue than
  OpenCode.

## What a later Worker Runtime Bakeoff must compare

Embedding quality in the product's boundaries, not coding skill:

1. Read-only enforcement: can the runtime be locked to the closed read-only
   tool allowlist with edit/webfetch denied and bash fail-closed?
2. Identity verification: can the product read back, from the runtime's own
   record, which provider/model actually answered (ED-1 §3 hard gate)?
3. Session continuity: followUp/steer against an existing session for the
   one allowed redelegation.
4. Lifecycle safety: hard kill on Stop and on app quit; watchdog timeout.
5. Windows behavior: spawn/env/pwd semantics without shell wrappers.
6. Provenance: full-fidelity tool-event streams the product can persist.

Decision deferred; no code, no dependency, no config surface in GS-0.
