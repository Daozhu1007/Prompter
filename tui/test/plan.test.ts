import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { writeHandoff } from "../src/handoff.ts";
import { createRun, listRuns, readRun, setState, writeMeta } from "../src/plan.ts";
import { prepareRequest } from "../src/prompt.ts";
import { buildPlanView, PlanCard } from "../src/ui/plancard.ts";
import { deterministicChecks, parseJudgeJson } from "../src/verdict.ts";
import {
  parseWorkOrder,
  readStoredRequest,
  sha256Hex,
  validateWorkOrder,
} from "../src/workorders.ts";
import { ensureWorkspace } from "../src/workspace.ts";

function workspace(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-plan-"));
  ensureWorkspace(root);
  return root;
}

function v2WorkOrder(request: string, runId: string): string {
  const sha = sha256Hex(request);
  return [
    "---",
    "schema: prompter/wo/2",
    `request_sha256: ${sha}`,
    `run: .prompter/runs/${runId}`,
    "language: zh",
    "title: hello 文件",
    "anchors:",
    "  - hello.txt",
    "deliverables:",
    "  - hello.txt",
    "---",
    "",
    "# hello 文件",
    "",
    "## 执行简报（§5）",
    "```prompter-brief",
    "在仓库根目录创建 hello.txt，内容为 hello。",
    "验收：文件存在且内容为 hello。",
    "```",
    "",
    "## 完成标准",
    "```prompter-done",
    "- hello.txt 存在且内容为 hello。",
    "```",
  ].join("\n");
}

test("createRun writes into .prompter/runs and records the request first line", () => {
  const root = workspace();
  const prepared = prepareRequest("在仓库根目录创建 hello.txt，内容为 hello");
  const run = createRun(root, prepared);
  assert.ok(run.dir.startsWith(path.join(root, ".prompter", "runs")));
  assert.ok(fs.existsSync(path.join(run.dir, "request.txt")));
  const canonical = path.join(root, ".prompter", "requests", `request-${prepared.id}.txt`);
  assert.ok(fs.existsSync(canonical), "createRun must also write the canonical copy");
  assert.equal(fs.readFileSync(canonical, "utf8"), prepared.raw);
  const meta = listRuns(root)[0];
  assert.ok(meta);
  assert.equal(meta.runId, run.id);
  assert.equal(meta.requestFirstLine, "在仓库根目录创建 hello.txt，内容为 hello");
});

test("readRun prefers the canonical request over a drifted run file", () => {
  const root = workspace();
  const prepared = prepareRequest("在仓库根目录创建 hello.txt，内容为 hello");
  const run = createRun(root, prepared);
  fs.writeFileSync(path.join(run.dir, "request.txt"), `${prepared.raw}\n`, "utf8");

  const loaded = readRun(root, run.id);
  assert.ok(loaded);
  assert.equal(loaded.request.raw, prepared.raw);
  assert.equal(sha256Hex(loaded.request.raw), prepared.sha);
});

test("listRuns reads the per-workspace runs directory", () => {
  const root = workspace();
  // In a temp workspace the legacy directory is not consulted; just assert the
  // new directory is the only source here.
  const prepared = prepareRequest("hello");
  createRun(root, prepared);
  assert.equal(listRuns(root).length, 1);
});

test("buildPlanView and PlanCard render a v2 work order", () => {
  const root = workspace();
  const request = "在仓库根目录创建 hello.txt，内容为 hello";
  const prepared = prepareRequest(request);
  const run = createRun(root, prepared);
  const raw = v2WorkOrder(prepared.raw, run.id);
  const file = path.join(root, ".prompter", "workorders", `WO-${prepared.id}.md`);
  fs.writeFileSync(file, raw, "utf8");
  run.wo = parseWorkOrder(file);
  run.woRaw = raw;
  run.woSha256 = sha256Hex(raw);
  setState(run, "PLAN_REVIEW");
  writeMeta(root, run);

  const validation = validateWorkOrder(raw, prepared.raw, prepared.sha, root);
  assert.equal(validation.ok, true, validation.issues.join("; "));
  const view = buildPlanView(run, validation, 1.2);
  assert.equal(view.anchors, 1);
  assert.ok(view.briefChars > 0);
  const lines = new PlanCard(view).render(100).join("\n");
  assert.match(lines, /hello 文件/);
  assert.match(lines, /1 个锚点/);
  assert.match(lines, /hello\.txt/);
  assert.match(lines, new RegExp(prepared.id));
  assert.equal(lines.split("hello 文件").length - 1, 1, "the first heading does not duplicate the title");
  assert.match(new PlanCard(view, "en").render(100).join("\n"), /Anchors 1/);
});

test("writeHandoff keeps exec.md byte-identical to the brief", () => {
  const root = workspace();
  const request = "在仓库根目录创建 hello.txt，内容为 hello";
  const prepared = prepareRequest(request);
  const run = createRun(root, prepared);
  const raw = v2WorkOrder(prepared.raw, run.id);
  const file = path.join(root, ".prompter", "workorders", `WO-${prepared.id}.md`);
  fs.writeFileSync(file, raw, "utf8");
  run.wo = parseWorkOrder(file);
  run.woRaw = raw;

  const brief = "create hello.txt with the content hello";
  const handoff = writeHandoff(root, run, brief);
  assert.equal(fs.readFileSync(handoff.execFile, "utf8"), brief);
  assert.match(fs.readFileSync(handoff.readmeFile, "utf8"), /\/prompter/);
  assert.equal(handoff.briefBytes, Buffer.byteLength(brief, "utf8"));
});

test("deterministicChecks fails when there is no outcome file", () => {
  const root = workspace();
  const prepared = prepareRequest("hello");
  const run = createRun(root, prepared);
  const { checks } = deterministicChecks(root, run);
  assert.equal(checks.find((check) => check.id === "outcome")?.status, "fail");
});

test("deterministicChecks reports manual items but does not self-grade", () => {
  const root = workspace();
  const request = "在仓库根目录创建 hello.txt，内容为 hello";
  const prepared = prepareRequest(request);
  const run = createRun(root, prepared);
  const raw = [
    v2WorkOrder(prepared.raw, run.id).replace(
      "## 完成标准",
      "## 用户自行执行\n```prompter-manual\n- M1 用户手动确认。\n```\n\n## 完成标准",
    ),
  ].join("");
  const file = path.join(root, ".prompter", "workorders", `WO-${prepared.id}.md`);
  fs.writeFileSync(file, raw, "utf8");
  run.wo = parseWorkOrder(file);
  run.woRaw = raw;
  fs.writeFileSync(path.join(run.dir, "RESULT.md"), "done\n", "utf8");
  const { checks } = deterministicChecks(root, run);
  assert.equal(checks.find((check) => check.id === "manual")?.status, "pass");
  assert.equal(checks.find((check) => check.id === "self_grade")?.status, "pass");
});

test("parseJudgeJson tolerates prose around the object", () => {
  assert.equal(parseJudgeJson('x {"meta_verdict":"PARTIAL"} y')?.meta_verdict, "PARTIAL");
  assert.equal(parseJudgeJson("no json"), null);
});

test("readStoredRequest reads the per-workspace request file", () => {
  const root = workspace();
  const prepared = prepareRequest("hello");
  const run = createRun(root, prepared);
  fs.mkdirSync(path.join(root, ".prompter", "requests"), { recursive: true });
  fs.writeFileSync(path.join(root, ".prompter", "requests", `request-${prepared.id}.txt`), prepared.raw);
  assert.equal(readStoredRequest(root, prepared.id), prepared.raw);
  assert.ok(run.dir.length > 0);
});
