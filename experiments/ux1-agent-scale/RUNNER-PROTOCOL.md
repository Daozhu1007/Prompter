# UX-1 Runner Protocol (frozen before pilot)

## Product under test
- Prompter v0.14.0 @ http://localhost:3000 (next dev), commit bfa4de2
- Config (frozen): provider=openai-compatible, baseURL=https://open.bigmodel.cn/api/coding/paas/v4,
  model=glm-5.3-flash, supportsImages=true, maxQuestions=unlimited, webSearch={enabled:true, provider:"auto"}
- Configured via the product Settings UI; "Test connection" verified; key stored in browser localStorage only.
- Web search: ON (owner instruction). Search runs device→Exa/Parallel, no Prompter server involvement.

## Roles
- CASE DESIGNER: 4 isolated subagents; produced 120 cases; frozen at case-bank.jsonl
  sha256 b4bed7395e45506dae3c657963b77a37a452307f6a4dd42778f00b19a51c900f. No edits after freeze.
- RUNNER: main agent (browser automation is main-agent-only in this environment). Sees visibleInput +
  hiddenIntent. May not evaluate Prompter quality. Answers AUQ per protocol below.
- JUDGE: isolated subagent(s) in fresh context, reads evidence files from disk only. Same-model
  (GLM-5.3-Flash) limitation is documented: judges are ZCode subagents on the same model family as the
  product's engine model, with NO shared conversation state with the Runner. Same-model judge limitation
  applies to all judged numbers.

## Runner answer policy (frozen)
1. Answer strictly from hiddenIntent (realGoal/mustAsk/preferences/redLines/safeDefaults).
2. Option matches hiddenIntent → pick it. Tie → pick closest to realGoal, note tie.
3. No option matches, hiddenIntent has a position → "Something else…" with a short user-voice restatement.
4. hiddenIntent has no position → "runner-neutral-choice" + the pick a plausible user would make.
5. Question asks an objective fact in shouldRetrieve → answer with the listed fact (if present).
6. Question re-asks something stated in visibleInput → repeat the stated answer (RE_ASK evidence).
7. Never click "Done — compile now", never Reshuffle, never "← Back" (no case in this batch tests forced stop).
   Engine soft stop must be observed untouched.
8. Never pick an option contradicting redLines/preferences.

## Per-case procedure
1. New Idea → type visibleInput verbatim → Start clarifying.
2. Record Q&A as they appear; answer per policy.
3. Let the engine soft-stop (or hit provider error; 2 retries max, then termination=error).
4. After artifact (or error), extract full session doc from localStorage (read-only) and write
   .ux-live-eval/ux1/<caseId>.json = { case meta, runnerNotes, sessionDoc }.
5. Screenshots only for: severe failure, surprise, UI bug, suspected re-ask, over-ask, critical miss
   → .ux-live-eval/ux1/screenshots/.

## Termination classes
- soft-stop: engine proceeded to compile on its own (no Done click).
- error: provider/transport failure surviving 2 retries.
- abandoned-harness: runner/browser fault (does not count against product).
- (cap/stall classes reserved; cap=unlimited in this config, stall breaker is engine-side.)

## Metrics N-convention
Every rate is reported with N. Smoke sessions (pre-freeze) are excluded from all product metrics.
