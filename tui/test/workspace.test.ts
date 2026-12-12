import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  appRoot,
  ensureWorkspace,
  isAppWorkspace,
  samePath,
  workspacePaths,
} from "../src/workspace.ts";

test("ensureWorkspace creates the per-workspace layout and gitignore", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-ws-"));
  const paths = ensureWorkspace(root);
  for (const dir of [paths.dir, paths.runs, paths.workorders, paths.requests, paths.logs]) {
    assert.ok(fs.existsSync(dir), dir);
  }
  assert.equal(fs.readFileSync(path.join(paths.dir, ".gitignore"), "utf8"), "*\n");
  ensureWorkspace(root);
  assert.equal(fs.readFileSync(path.join(paths.dir, ".gitignore"), "utf8"), "*\n");
});

test("workspacePaths puts every artifact under .prompter", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-ws-"));
  const paths = workspacePaths(root);
  assert.equal(paths.runs, path.join(root, ".prompter", "runs"));
  assert.equal(paths.workorders, path.join(root, ".prompter", "workorders"));
  assert.equal(paths.requests, path.join(root, ".prompter", "requests"));
  assert.equal(paths.logs, path.join(root, ".prompter", "logs"));
});

test("samePath is case-insensitive and ignores trailing separators", () => {
  assert.equal(samePath("D:\\Code\\Prompter\\", "d:/code/prompter"), true);
  assert.equal(samePath("D:\\Code\\Prompter", "D:\\Code\\Other"), false);
});

test("appRoot resolves to the installation directory", () => {
  const root = appRoot();
  assert.ok(path.isAbsolute(root));
  assert.ok(fs.existsSync(path.join(root, "tui", "src", "app.ts")));
  assert.equal(isAppWorkspace(root), true);
});
