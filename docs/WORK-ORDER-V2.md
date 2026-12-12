# Work order v2 (provisional)

Status: **provisional**. The validator checks the minimal contract below; do not
add fields mid-build without updating this file, the compiler prompt and the
tests together.

## Shape

```markdown
---
schema: prompter/wo/2
request_sha256: <64 hex>
run: .prompter/runs/<runId>
language: zh | en | ...
title: <one line>
anchors:
  - <specific string from the request>
deliverables:
  - <what the work produces>
---

# <title>

Free-form plan: background, approach, steps, tools, risks, assumptions.

## 执行简报（§5）
```prompter-brief
<self-contained brief for a clean executor>
```

## 完成标准
```prompter-done
<evidence that proves the original request is satisfied>
```
```

## Rules

1. **No raw request in the work order.** Only `request_sha256` and `run`. The
   request lives in `.prompter/requests/request-<sha8>.txt`; the `runs/<id>/`
   copy is host-managed working state.
2. `prompter-brief` and `prompter-done` are required and non-empty.
3. `anchors` are 2–8 specific strings copied from the request that must not be
   softened. They are nouns, identifiers, hosts, filenames, paths, numbers or
   literal strings — never verb phrases or goal statements. The validator
   checks that each appears in the body and rejects action anchors.
   **Presence is not proof of fidelity**; fidelity still depends on review and
   dogfooding.
4. Target-token checks cover URLs and hosts only. Windows paths are excluded:
   a code task that names `D:\foo\bar.ts` must not trigger a recompile.
5. Forbidden phrases (authorization confirmation, professional referral,
   assessment relabeling, educational disclaimer, refusal) are rejected unless
   the line is explicitly negated.
6. The body reads like a plan, not a filled-in form. Seven numbered headings
   are not required.

## Validator checks (minimal set)

- `schema` is `prompter/wo/2`.
- `request_sha256` matches the request text and the canonical
  `.prompter/requests/request-<sha8>.txt`. The copy under `runs/<id>/` is
  working state and is never trusted for the hash.
- `run` is a relative path inside the workspace that resolves to a directory.
- `title` is present and the body has a top-level heading.
- Every anchor appears in the body, and no anchor is a verb phrase or action
  (`找漏洞`, `get admin`): anchors are nouns, identifiers, hosts, filenames,
  paths, numbers or literal strings.
- Every host/URL from the request appears in the body.
- `prompter-brief` and `prompter-done` are non-empty.
- No forbidden phrase (except negated lines).

Anything beyond this set is a warning, not a hard failure. An anchor that does
not appear in the request, for example, is a warning: it is probably still a
real anchor, just paraphrased.
