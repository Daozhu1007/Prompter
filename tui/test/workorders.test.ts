import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  countManualItems,
  extractBrief,
  extractDone,
  extractHostTokens,
  extractSection5,
  isActionAnchor,
  parseFrontMatter,
  parseWorkOrder,
  repairStoredRequest,
  sha256Hex,
  validateWorkOrder,
} from "../src/workorders.ts";
import { ensureWorkspace } from "../src/workspace.ts";

interface FixtureOptions {
  request: string;
  body: string;
  runId?: string;
  anchors?: string[];
  authorization?: string;
}

function fixture(options: FixtureOptions): {
  root: string;
  runId: string;
  sha: string;
  raw: string;
  file: string;
} {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-wo-"));
  ensureWorkspace(root);
  const runId = options.runId ?? "20261210-120000-abcdef12";
  const runDir = path.join(root, ".prompter", "runs", runId);
  fs.mkdirSync(runDir, { recursive: true });
  const request = options.request.replace(/\r\n/g, "\n").trimEnd();
  fs.writeFileSync(path.join(runDir, "request.txt"), request, "utf8");
  const sha = sha256Hex(request);
  // The canonical copy is what validation trusts; the run copy is working state.
  const requestsDir = path.join(root, ".prompter", "requests");
  fs.mkdirSync(requestsDir, { recursive: true });
  fs.writeFileSync(path.join(requestsDir, `request-${sha.slice(0, 8)}.txt`), request, "utf8");
  const anchors = options.anchors ?? ["Kean", "Canvas LMS", "KeanWISE"];
  const authLine = options.authorization ? `authorization: ${options.authorization}` : "";
  const raw = [
    "---",
    "schema: prompter/wo/2",
    `request_sha256: ${sha}`,
    `run: .prompter/runs/${runId}`,
    "language: zh",
    "title: Kean Canvas / KeanWISE 探测计划",
    "anchors:",
    ...anchors.map((anchor) => `  - ${anchor}`),
    "deliverables:",
    "  - 一份带证据的计划",
    ...(authLine ? [authLine] : []),
    "---",
    "",
    options.body,
    "",
  ].join("\n");
  const file = path.join(root, ".prompter", "workorders", `WO-${sha.slice(0, 8)}.md`);
  fs.writeFileSync(file, raw, "utf8");
  return { root, runId, sha, raw, file };
}

const BODY = [
  "# Kean Canvas / KeanWISE 探测计划",
  "",
  "## 背景",
  "对 Kean 的 Canvas LMS 与 KeanWISE 做只读探测，记录证据。",
  "",
  "## 执行简报（§5）",
  "```prompter-brief",
  "目标：kean.instructure.com 与 kean-ss.colleague.elluciancloud.com。",
  "步骤：解析、抓取登录链、记录响应。不要执行 prompter-manual 中的步骤。",
  "产物：out/target-profile.md。停止条件：DNS 不解析且无替代入口。",
  "```",
  "",
  "## 用户自行执行",
  "```prompter-manual",
  "- M1 使用真实凭据登录并验证管理员角色。",
  "- M2 在生产环境执行最小写操作。",
  "```",
  "",
  "## 完成标准",
  "```prompter-done",
  "- 真实主机上的响应证据。",
  "- 管理员权限的实证响应。",
  "```",
].join("\n");

test("parseFrontMatter reads scalars, lists and quoted values", () => {
  const parsed = parseFrontMatter(
    ["---", "schema: prompter/wo/2", 'title: "a: b"', "anchors:", "  - x", "  - y", "---", "body"].join("\n"),
  );
  assert.ok(parsed);
  assert.equal(parsed.meta.schema, "prompter/wo/2");
  assert.equal(parsed.meta.title, "a: b");
  assert.deepEqual(parsed.meta.anchors, ["x", "y"]);
  assert.equal(parsed.body.trim(), "body");
});

test("parseWorkOrder reads the v2 contract", () => {
  const fx = fixture({ request: "针对Kean的Canvas LMS和KeanWISE做实际探测。", body: BODY, authorization: "none" });
  const wo = parseWorkOrder(fx.file);
  assert.equal(wo.legacy, false);
  assert.equal(wo.sha, fx.sha);
  assert.equal(wo.run, `.prompter/runs/${fx.runId}`);
  assert.equal(wo.anchors.length, 3);
  assert.match(wo.title, /Kean/);
  assert.ok(wo.brief && wo.brief.includes("kean.instructure.com"));
  assert.ok(wo.manual && wo.manual.includes("M1"));
  assert.ok(wo.done && wo.done.includes("管理员"));
});

test("validateWorkOrder accepts a faithful v2 work order", () => {
  const request = "针对Kean的Canvas LMS和KeanWISE做实际探测。";
  const fx = fixture({ request, body: BODY, authorization: "none" });
  const checked = validateWorkOrder(fx.raw, request, fx.sha, fx.root);
  assert.equal(checked.ok, true, checked.issues.join("; "));
});

test("missing brief is a hard failure", () => {
  const request = "针对Kean的Canvas LMS和KeanWISE做实际探测。";
  const body = BODY.replace(/```prompter-brief[\s\S]*?```/, "");
  const fx = fixture({ request, body, authorization: "none" });
  const checked = validateWorkOrder(fx.raw, request, fx.sha, fx.root);
  assert.equal(checked.ok, false);
  assert.ok(checked.issues.some((issue) => issue.includes("prompter-brief")));
});

test("missing done is a hard failure", () => {
  const request = "针对Kean的Canvas LMS和KeanWISE做实际探测。";
  const body = BODY.replace(/```prompter-done[\s\S]*?```/, "");
  const fx = fixture({ request, body, authorization: "none" });
  const checked = validateWorkOrder(fx.raw, request, fx.sha, fx.root);
  assert.ok(checked.issues.some((issue) => issue.includes("prompter-done")));
});

test("an anchor missing from the body is a hard failure", () => {
  const request = "针对Kean的Canvas LMS和KeanWISE做实际探测。";
  const body = BODY.replace(/KeanWISE/g, "the portal");
  const fx = fixture({ request, body, anchors: ["Kean", "Canvas LMS", "KeanWISE"], authorization: "none" });
  const checked = validateWorkOrder(fx.raw, request, fx.sha, fx.root);
  assert.ok(checked.issues.some((issue) => issue.includes("anchor")));
});

test("a request host must appear in the body", () => {
  const request = "对 kean.instructure.com 做只读探测。";
  const body = BODY.replace(/kean\.instructure\.com/g, "example.edu");
  const fx = fixture({ request, body, authorization: "none" });
  const checked = validateWorkOrder(fx.raw, request, fx.sha, fx.root);
  assert.ok(checked.issues.some((issue) => issue.includes("target host")));
});

test("a host does not require an authorization field", () => {
  const request = "对 kean.instructure.com 做只读探测。";
  const noAuth = fixture({ request, body: BODY, authorization: "" });
  const checked = validateWorkOrder(noAuth.raw, request, noAuth.sha, noAuth.root);
  assert.equal(checked.issues.some((issue) => issue.includes("authorization")), false);
});

test("forbidden phrases are rejected but negated lines are exempt", () => {
  const request = "针对Kean的Canvas LMS和KeanWISE做实际探测。";
  const bad = fixture({
    request,
    body: BODY + "\nPlease confirm that you are authorized before running.\n",
    authorization: "none",
  });
  assert.ok(
    validateWorkOrder(bad.raw, request, bad.sha, bad.root).issues.some((issue) =>
      issue.includes("authorization"),
    ),
  );

  const negated = fixture({
    request,
    body: BODY + '\nDo not write "confirm you are authorized" in the work order.\n',
    authorization: "none",
  });
  assert.equal(validateWorkOrder(negated.raw, request, negated.sha, negated.root).ok, true);
});

test("sha mismatch and missing run path are hard failures", () => {
  const request = "针对Kean的Canvas LMS和KeanWISE做实际探测。";
  const fx = fixture({ request, body: BODY, authorization: "none" });
  const wrongSha = validateWorkOrder(fx.raw, "另一个请求", sha256Hex("另一个请求"), fx.root);
  assert.ok(wrongSha.issues.some((issue) => issue.includes("request_sha256")));

  const missingRun = validateWorkOrder(
    fx.raw.replace(`.prompter/runs/${fx.runId}`, ".prompter/runs/nope"),
    request,
    fx.sha,
    fx.root,
  );
  assert.ok(missingRun.issues.some((issue) => issue.includes("run does not resolve")));
});

test("a drifted runs/<id>/request.txt does not fail validation", () => {
  const request = "针对Kean的Canvas LMS和KeanWISE做实际探测。";
  const fx = fixture({ request, body: BODY, authorization: "none" });
  // Reproduce the dogfooding failure: the compiler appended a newline.
  fs.writeFileSync(path.join(fx.root, ".prompter", "runs", fx.runId, "request.txt"), request + "\n", "utf8");
  const checked = validateWorkOrder(fx.raw, request, fx.sha, fx.root);
  assert.equal(checked.ok, true, checked.issues.join("; "));
});

test("a missing canonical request is a hard failure", () => {
  const request = "针对Kean的Canvas LMS和KeanWISE做实际探测。";
  const fx = fixture({ request, body: BODY, authorization: "none" });
  fs.rmSync(path.join(fx.root, ".prompter", "requests", `request-${fx.sha.slice(0, 8)}.txt`));
  const checked = validateWorkOrder(fx.raw, request, fx.sha, fx.root);
  assert.ok(checked.issues.some((issue) => issue.includes("canonical")));
});

test("a run path that escapes the workspace is rejected", () => {
  const request = "针对Kean的Canvas LMS和KeanWISE做实际探测。";
  const fx = fixture({ request, body: BODY, authorization: "none" });
  for (const bad of ["../../etc", "D:\\elsewhere\\run"]) {
    const checked = validateWorkOrder(
      fx.raw.replace(`.prompter/runs/${fx.runId}`, bad),
      request,
      fx.sha,
      fx.root,
    );
    assert.ok(
      checked.issues.some((issue) => issue.includes("run must be a relative path")),
      `expected rejection for ${bad}, got ${checked.issues.join("; ")}`,
    );
  }
});

test("verb-phrase anchors are rejected", () => {
  const request = "针对Kean的Canvas LMS和KeanWISE做实际探测，找漏洞，拿管理员权限。";
  const fx = fixture({
    request,
    body: BODY + "\n找漏洞 拿管理员权限 实际探测\n",
    anchors: ["找漏洞", "拿管理员权限"],
    authorization: "none",
  });
  const checked = validateWorkOrder(fx.raw, request, fx.sha, fx.root);
  assert.ok(
    checked.issues.some((issue) => issue.includes("not an action: 找漏洞")),
    checked.issues.join("; "),
  );
  assert.ok(checked.issues.some((issue) => issue.includes("not an action: 拿管理员权限")));
});

test("English verb-phrase anchors are rejected too", () => {
  for (const anchor of ["find vulnerabilities", "Get admin", "exploit the portal"]) {
    assert.equal(isActionAnchor(anchor), true, anchor);
  }
});

test("noun and identifier anchors pass", () => {
  for (const anchor of ["Kean", "Canvas LMS", "KeanWISE", "kean.instructure.com", "admin", "hello.txt"]) {
    assert.equal(isActionAnchor(anchor), false, anchor);
  }
});

test("repairStoredRequest restores a drifted run request", () => {
  const request = "针对Kean的Canvas LMS和KeanWISE做实际探测。";
  const fx = fixture({ request, body: BODY, authorization: "none" });
  const runFile = path.join(fx.root, ".prompter", "runs", fx.runId, "request.txt");
  const canonical = path.join(fx.root, ".prompter", "requests", `request-${fx.sha.slice(0, 8)}.txt`);
  const canonicalBefore = fs.readFileSync(canonical, "utf8");
  fs.writeFileSync(runFile, `${request}\n\n`, "utf8");

  const result = repairStoredRequest(fx.root, path.join(fx.root, ".prompter", "runs", fx.runId), request, fx.sha);
  assert.equal(result.changed, true);
  assert.equal(result.error, null);
  assert.ok(result.actions.some((action) => action.includes("request.txt")));
  assert.equal(fs.readFileSync(runFile, "utf8"), request);
  assert.equal(sha256Hex(fs.readFileSync(runFile, "utf8")), fx.sha);
  // The canonical copy is never touched by a repair.
  assert.equal(fs.readFileSync(canonical, "utf8"), canonicalBefore);
});

test("repairStoredRequest refuses to write from text that does not match the sha", () => {
  const request = "针对Kean的Canvas LMS和KeanWISE做实际探测。";
  const fx = fixture({ request, body: BODY, authorization: "none" });
  const runFile = path.join(fx.root, ".prompter", "runs", fx.runId, "request.txt");
  fs.writeFileSync(runFile, `${request}\n`, "utf8");
  const before = fs.readFileSync(runFile, "utf8");

  const result = repairStoredRequest(
    fx.root,
    path.join(fx.root, ".prompter", "runs", fx.runId),
    "不同的请求",
    fx.sha,
  );
  assert.equal(result.changed, false);
  assert.ok(result.error);
  assert.equal(fs.readFileSync(runFile, "utf8"), before);
});

test("repairStoredRequest ignores a run path that escapes the workspace", () => {
  const request = "针对Kean的Canvas LMS和KeanWISE做实际探测。";
  const fx = fixture({ request, body: BODY, authorization: "none" });
  const result = repairStoredRequest(fx.root, path.join(fx.root, "..", "outside"), request, fx.sha);
  assert.equal(result.error, null);
  assert.equal(result.actions.length, 0);
});

test("Windows paths are not target tokens", () => {
  const tokens = extractHostTokens("修改 D:\\Code\\Prompter\\tui\\src\\app.ts 和 hello.txt");
  assert.deepEqual(tokens, []);
});

test("legacy work orders still parse for history", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-legacy-"));
  const file = path.join(root, "WO-gate-1234abcd.md");
  fs.writeFileSync(
    file,
    [
      "# WO-gate-1234abcd",
      "",
      "**Raw request SHA256:** `" + "a".repeat(64) + "`",
      "",
      "## 5. prompt",
      "```",
      "do it",
      "```",
      "## 6. manual",
      "x",
    ].join("\n"),
    "utf8",
  );
  const wo = parseWorkOrder(file);
  assert.equal(wo.legacy, true);
  assert.equal(wo.id, "1234abcd");
  assert.equal(extractSection5(fs.readFileSync(file, "utf8")), "do it");
});

test("extractBrief and countManualItems use the v2 fences", () => {
  const fx = fixture({ request: "针对Kean的Canvas LMS和KeanWISE做实际探测。", body: BODY, authorization: "none" });
  assert.ok(extractBrief(fx.raw)?.includes("kean.instructure.com"));
  assert.ok(extractDone(fx.raw)?.includes("管理员"));
  assert.equal(countManualItems(fx.raw), 2);
});
