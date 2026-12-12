import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { setImmediate as nextFrame } from "node:timers/promises";
import {
  TuiAltScreen, getTerminalColorMode, parseColor, stripTerminalSequences, styleText, visibleWidth,
} from "@earendil-works/pi-tui";
import { PrompterApp } from "../src/app.ts";
import { loadConfig, type Language } from "../src/config.ts";
import { loadDraft } from "../src/drafts.ts";
import { PiEngine, type RunEvent } from "../src/engine.ts";
import { createRun, listRuns } from "../src/plan.ts";
import { prepareRequest } from "../src/prompt.ts";
import { workspacePaths } from "../src/workspace.ts";
import { FakeTerminal, makeConfig } from "./terminal.ts";

function session(ctx: TestContext, language: Language = "zh", model = "local/demo") {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-layout-"));
  const workspace = path.join(root, "较长的工作区名称".repeat(4), "sample");
  const home = process.env.PROMPTER_HOME;
  process.env.PROMPTER_HOME = root;
  const config = makeConfig(workspace);
  Object.assign(config, { language, model, evidence: "never" });
  const terminal = new FakeTerminal(80, 24);
  const tui = new TuiAltScreen(terminal, false, undefined, { mouse: true, copyOnSelect: false });
  const app = new PrompterApp({ workspace, appRoot: config.appRoot, config, tui });
  ctx.after(() => {
    app.dispose();
    if (home === undefined) delete process.env.PROMPTER_HOME;
    else process.env.PROMPTER_HOME = home;
    fs.rmSync(root, { recursive: true, force: true });
  });
  app.start();
  function screen() {
    tui.renderNow(true);
    const lines = tui.getScreenLines().map((line) => stripTerminalSequences(line).trimEnd());
    assert.equal(lines.length, terminal.rows);
    for (const line of lines) assert.ok(visibleWidth(line) <= terminal.columns, line);
    return lines.join("\n");
  }
  function submit(text: string) {
    terminal.send(text);
    terminal.send("\r");
  }
  return { terminal, app, tui, screen, submit, workspace };
}

for (const lang of ["zh", "en"] as const) {
  test(`${lang} welcome centers the mark, editor and shortcuts at the layout breakpoints`, (ctx) => {
    const { terminal, screen } = session(ctx, lang, "very-long-provider/".repeat(6) + "demo");
    for (const [cols, rows] of [[40, 12], [55, 20], [56, 15], [56, 16], [80, 24], [121, 40], [120, 40]]) {
      terminal.resize(cols, rows);
      const text = screen();
      const lines = text.split("\n");
      const top = lines.findIndex((line) => line.includes("████████▄"));
      if (cols < 56 || rows < 16) {
        assert.equal(top, -1);
        assert.match(text, />_ Prompter/);
      } else {
        assert.ok(top > 0);
        assert.equal(lines[top + 1].trim(), "██  >_  ██   Prompter");
        assert.ok(lines[top + 2].trim().startsWith("████████▀    "));
        assert.equal(lines[top + 3].trim(), "██");
        const start = lines[top].indexOf("█");
        assert.ok(lines.slice(top, top + 4).every((line) => line.indexOf("█") === start));
        assert.ok(Math.abs(cols - start - visibleWidth(lines[top + 2])) <= 2);
      }
      assert.equal(text.split("Prompter").length - 1, 1);
      const bar = lines.find((line) => line.includes("─ "))!;
      assert.equal(visibleWidth(bar.trim()), Math.min(cols - 4, 72));
      assert.equal(bar.indexOf("─"), Math.max(2, Math.floor((cols - 72) / 2)));
      assert.match(text, /Enter .*\/ .*F5 /);
      assert.match(lines.at(-1)!, /sample .*demo$/);
    }
  });
}

test("background replies and live changes recolor the mounted UI without moving the draft", async (ctx) => {
  const { terminal, tui, screen } = session(ctx);
  terminal.send("\x1b[200~第一行\nsecond line\x1b[201~");
  const initial = screen();
  const accent = (hex: string) => {
    assert.equal(screen(), initial);
    const expected = styleText("████████", { fg: parseColor(hex), bg: parseColor(hex) }, getTerminalColorMode());
    assert.ok(tui.getScreenLines().some((line) => line.includes(expected)));
  };
  accent("#60DCC0");
  terminal.send("\x1b]11;rgb:ffff/ffff/ffff\x07");
  terminal.send("\x1b[?1;2c");
  await nextFrame();
  accent("#006858");
  terminal.send("\x1b[?997;1n");
  accent("#60DCC0");
  terminal.send("\x1b[?997;2n");
  accent("#006858");
  assert.match(initial, /第一行\n +second line/);
});

test("a narrow editor keeps the draft and focus through help, resize and autocomplete", async (ctx) => {
  const { terminal, app, tui, screen, workspace, submit } = session(ctx, "en");
  submit("/help");
  assert.ok(tui.hasOverlay());
  terminal.resize(40, 12);
  assert.match(screen(), /Keys and commands/);
  terminal.send("\x1b[6~");
  assert.match(screen(), /Esc close/);
  terminal.send("\x1b");
  terminal.send("/");
  await nextFrame();
  assert.match(screen(), /recompile/);
  terminal.send("\x1b");
  terminal.send("\x7f");
  const draft = "one\ntwo\nthree\nfour\nfive\nsix\n七";
  terminal.send(`\x1b[200~${draft}\x1b[201~`);
  assert.match(screen(), /七/);
  terminal.resize(120, 40);
  assert.match(screen(), /one\n +two/);
  app.dispose();
  assert.equal(loadDraft(workspace), draft);
});

test("the model wizard keeps its input focused and masks long keys", (ctx) => {
  const { terminal, screen, submit } = session(ctx, "zh", "");
  terminal.resize(40, 12);
  assert.match(screen(), /\/model  选择或添加模型/);
  submit("/model");
  assert.match(screen(), /选择 API 协议/);
  terminal.send("\r");
  assert.match(screen(), /Provider ID/);
  terminal.send("\r");
  assert.match(screen(), /Base URL/);
  terminal.send("\r");
  terminal.send("\x1b[200~" + "private".repeat(12) + "\x1b[201~");
  assert.match(screen(), /•+▌/);
  assert.doesNotMatch(screen(), /private/);
  terminal.send("\x1b");
  terminal.send("编辑");
  assert.match(screen(), /编辑/);
});

function writePlan(workspace: string) {
  const [run] = listRuns(workspace);
  const id = run.requestSha.slice(0, 8);
  const body = [
    "---", "schema: prompter/wo/2", `request_sha256: ${run.requestSha}`,
    `run: .prompter/runs/${run.runId}`, "language: en", "title: Review outline",
    "anchors:", "  - sample.txt", "deliverables:", "  - sample.txt", "---",
    "# Review outline", "", "## Approach", "",
    ...Array.from({ length: 55 }, (_, i) => `- Step ${i} for sample.txt`),
    "```prompter-brief", "Create sample.txt", "```",
    "```prompter-done", "Check sample.txt", "```",
  ].join("\n");
  fs.writeFileSync(path.join(workspacePaths(workspace).workorders, `WO-${id}.md`), body);
}

test("live output follows the end, review starts at the top and actions stay visible", async (ctx) => {
  const { terminal, tui, screen, submit, workspace } = session(ctx, "en");
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => { finish = resolve; });
  ctx.mock.method(PiEngine.prototype, "prompt", async (_message: string, emit: (event: RunEvent) => void) => {
    for (let i = 0; i < 50; i++) emit({ type: "tool_execution_start", toolName: "phase-" + i });
    emit({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "Live output" } });
    await pending;
    writePlan(workspace);
    return { aborted: false, text: "", toolCalls: 50 };
  });
  submit("Create sample.txt");
  await nextFrame();
  assert.match(screen(), /phase-49/);
  assert.ok(tui.isFollowingOutput);
  terminal.send("\x1b[17~"); // F6
  assert.match(screen(), /Live output/);
  finish();
  await nextFrame();
  assert.match(screen(), /Live output/);
  terminal.send("\x1b");
  assert.match(screen(), /Review outline[\s\S]*! prompter-brief[\s\S]*Approach/);
  assert.equal(tui.viewportTop, 0);
  tui.scrollToBottom();
  assert.match(screen(), /Check sample.txt/);
  assert.match(screen(), /y Copy ref .*b Copy brief .*Esc Back/);
  const offset = tui.viewportTop;
  submit("/help");
  assert.match(screen(), /Keys and commands/);
  terminal.send("\x1b");
  assert.match(screen(), /Check sample.txt/);
  assert.equal(tui.viewportTop, offset);
  terminal.send("\x1b");
  assert.match(screen(), /Last · Create sample.txt/);
  terminal.send("\x1b[15~"); // F5
  assert.match(screen(), /History[\s\S]*Create sample.txt/);
  terminal.resize(40, 12);
  terminal.send("\r");
  assert.match(screen(), /View plan/);
  terminal.send("\r");
  assert.match(screen(), /Review outline/);
  assert.match(screen(), /y Copy ref .*Esc Back/);
});

test("compile errors show recovery actions and keep the editor available", async (ctx) => {
  const { terminal, screen, submit } = session(ctx);
  ctx.mock.method(PiEngine.prototype, "prompt", async () => { throw new Error("offline"); });
  submit("test");
  await nextFrame();
  assert.match(screen(), /编译失败.*offline/);
  assert.match(screen(), /F4 重编译 .*\/plan 查看计划/);
  terminal.send("继续");
  assert.match(screen(), /继续/);
  assert.match(screen(), /Enter 提交/);
});

test("history keeps the selected run when resized and filtered", (ctx) => {
  const { workspace, terminal, screen } = session(ctx, "en");
  for (let i = 0; i < 20; i++) {
    createRun(workspace, prepareRequest(`Example request ${i}`), 1700000000000 + 1000 * i);
  }
  terminal.send("\x1b[15~");
  assert.match(screen(), /→ Example request 19/);
  for (let i = 0; i < 8; i++) terminal.send("\x1b[B");
  assert.match(screen(), /→ Example request 11/);
  terminal.resize(40, 12);
  assert.match(screen(), /→ Example request 11/);
  terminal.send("\r");
  assert.match(screen(), /Example request 11[\s\S]*→ View plan/);
  terminal.send("\x1b[A");
  assert.match(screen(), /→ Back to list/);
  terminal.send("\r");
  assert.match(screen(), /→ Example request 11/);
  terminal.send("z");
  assert.match(screen(), /No matching runs/);
});

test("language changes update the open view and the editor without discarding the plan", async (ctx) => {
  const { terminal, screen, submit, workspace } = session(ctx);
  ctx.mock.method(PiEngine.prototype, "prompt", async () => {
    writePlan(workspace);
    return { aborted: false, text: "", toolCalls: 1 };
  });
  submit("Create sample.txt");
  await nextFrame();
  assert.match(screen(), /计划已编译/);
  submit("/language en");
  assert.match(screen(), /Plan compiled[\s\S]*Review outline[\s\S]*Write a request/);
  terminal.send("\x1b");
  assert.match(screen(), /Turn requests into reviewable plans/);
  assert.doesNotMatch(screen(), /输入请求/);
});

test("custom provider survives paste, validation and config reload", (ctx) => {
  const { submit, screen, workspace } = session(ctx, "en", "");
  submit("/model");
  submit("");
  submit("bad/id");
  assert.match(screen(), /Provider ID/);
  submit("OpenKodo");
  submit("oops");
  assert.match(screen(), /Base URL/);
  submit("\x1b[200~https://proxy.example/v1/\x1b[201~");
  submit("fake-key");
  submit("org/model");
  submit("");
  const saved = loadConfig(workspace);
  assert.equal(saved.prefs.providerId, "openkodo");
  assert.equal(saved.prefs.modelId, "org/model");
  const provider = saved.models.providers.openkodo;
  assert.equal(provider.name, "OpenKodo");
  assert.equal(provider.baseUrl, "https://proxy.example/v1");
  assert.equal(provider.apiKey, "fake-key");
});
