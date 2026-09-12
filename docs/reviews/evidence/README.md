# Review Evidence and Reproduction Boundaries

Review baseline: `d67f5a5e0a58cdd85dc341e04f055357f3171f91` (v0.17.0). Date: 2026-09-12. All new evidence was collected without changing production code, prompts or version. Historical evidence was inspected only after the first three passes were saved.

## Frozen pass boundaries

| Document | Saved boundary (Asia/Shanghai) | SHA-256 |
|---|---|---|
| PASS 1 | 06:10, before PASS 2; never revised | `C70776A76F5C4DD12C3BF82F6FF42D921B60AB2915D1089EC8669E4FB1213916` |
| PASS 2 | 06:13, before PASS 3 closure | `8250D148FA7020BB90C96A63C47802FF494C4C52959C82D59AC5CABB1FEB9F36` |
| PASS 3 | 10:19, before historical reports were opened | `62870511AAE813794C6ACBB5688FB35858B74DAAB890E78A5904ACB259491DA7` |

An account usage-limit interruption occurred during this review. Live probe timers ended on the observed question/artifact/error; they do not include the time before the review resumed. PASS 1 discloses the initial accidental exposure to commit summaries. “Report-blind” is the correct description, not perfectly blind.

## Walkthroughs

Next.js development server on loopback port 3107; headless Edge through a temporary Playwright installation outside the repository. Fresh browser contexts isolated each live task. Actual Electron shell launched with an independent temporary user-data directory on port 3108. Electron compilation succeeded; the shell exercised mock artifact and harness detection only. No downstream Agent was dispatched and no task files were renamed or otherwise executed. Owned browser and server processes were closed after the review.

Screenshots prefixed `pass1-` show first use, home, mock question/artifact, actual desktop shell, and the live trivial question. Mock state is explicitly synthetic and cannot establish semantic quality. `pass3-live-timeout.png` shows the actual recoverable error state. Screenshots are development-build observations, not production visual-performance benchmarks.

## Fresh live probes

- Provider: existing local **Anthropic-compatible** configuration, model **GLM-5.3-Flash**; web search disabled. Credentials are excluded from review files.
- Trivial input: `DeepSeek 官网`. One completed ordinary clarification/compile trajectory, recorded in `pass1-live-trivial.json`, `pass3-trivial-completed.json` and `pass3-trivial-timing.json`. Reviewer chose the literal website-entry option.
- Direct control: same provider/model, raw prompt, no tools/search, `generateText`, explicit 8192 output budget, no SDK retries; result in `pass2-raw-trivial.json`. This is a raw API control, not a logged-in competitor-app trial.
- Six additional native first-turn tests are named `pass3-P01-photo-initial.json` through `pass3-P06-invoice-initial.json`. At most two simultaneous cases; no reviewer answers/retries. Five timed out; debugging produced a first question. Do not score absent artifacts as semantic failures.
- Server cleanup output confirmed two or three physical requests inside each failed analysis operation. The saved browser operation list counts logical requests, not those internal attempts. Exact retry contribution to the completed trivial trajectory was not isolated.

Search was separately exercised through the unchanged search module in Node. `pass3-search-transport.json` establishes retrieval transport only; it is not a browser CORS test or a scientific literature assessment.

## Deterministic probes

`pass3-deterministic-probes.json` records prompt sizes and production reconciliation results on synthetic contradiction/paraphrase inputs. `pass3-nonanswer-commit.json` invokes the production reducer with a custom request for explanation and an unchanged frontier. These are counterexamples to broad guarantees, not prevalence estimates and not new production tests.

TypeScript functions were loaded using a temporary in-memory transpilation hook. No source instrumentation was persisted. The full existing test suite was run once: **676 passed, seven skipped, zero failed** (683 tests). The seven skipped tests require live-test gates; a green deterministic suite is not semantic or product validation. `npm run build:electron` also passed.

## Historical cross-check

`pass4-historical-crosscheck.json` extracts selected current/historical state and AUQ-3.4 run counts from local original evidence. The main historical sources remain the repository's AUQ/UX reports, frozen case bank, protocol and aggregates. Raw historical evidence under `.auq-live-eval/` and `.ux-live-eval/` is ignored by Git and was not bulk-copied into this review.

PASS 4 records corrections rather than editing those reports: UX-4 has two completed holdout sessions; partial question/commit counts differ; AUQ-3.4's confirmation repeat explains a denominator mismatch. The extracted state also permits inspection of C117's chosen translation, C010's remaining latency fork, C007's empty frontier and C036's partial result.

## Delivery checks

All six required documents exist. The strategic review includes sections 1–21, three bets, the earlier-unasked questions and explicit answers 1–26. Relative local document links were resolved against the filesystem. The first three hashes were rechecked unchanged. Review files were checked against the configured credential value with no matches. Production files and package version are unchanged.
