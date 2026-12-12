import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { findRunEntry, listRunEntries } from "../src/history.ts";
import { ensureWorkspace } from "../src/workspace.ts";

function writeRun(root: string, id: string, startedAt: string, state: string, line: string): void {
  const dir = path.join(root, ".prompter", "runs", id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "request.txt"), line + "\n", "utf8");
  fs.writeFileSync(
    path.join(dir, "meta.json"),
    JSON.stringify(
      {
        runId: id,
        state,
        requestSha: id.slice(-8) + "0000",
        requestFirstLine: line,
        startedAt,
        woPath: path.join(root, ".prompter", "workorders", `WO-${id.slice(-8)}.md`),
      },
      null,
      2,
    ),
    "utf8",
  );
}

test("listRunEntries sorts by startedAt and maps status", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-history-"));
  ensureWorkspace(root);
  writeRun(root, "20261210-100000-aaaaaaaa", "2026-12-10T10:00:00.000Z", "PLAN_REVIEW", "first");
  writeRun(root, "20261210-110000-bbbbbbbb", "2026-12-10T11:00:00.000Z", "FAILED", "second");

  const entries = listRunEntries(root);
  assert.equal(entries.length, 2);
  assert.equal(entries[0]!.requestFirstLine, "second");
  assert.equal(entries[0]!.status, "failed");
  assert.equal(entries[1]!.status, "compiled");
});

test("findRunEntry resolves by id prefix and sha prefix", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-history-"));
  ensureWorkspace(root);
  writeRun(root, "20261210-100000-aaaaaaaa", "2026-12-10T10:00:00.000Z", "PLAN_REVIEW", "first");
  assert.equal(findRunEntry(root, "20261210-10")?.requestFirstLine, "first");
  assert.equal(findRunEntry(root, "aaaaaaaa")?.requestFirstLine, "first");
  assert.equal(findRunEntry(root, "nope"), null);
});
