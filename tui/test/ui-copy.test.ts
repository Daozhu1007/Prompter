/**
 * Fullscreen selection/copy behaviour, driven through a fake terminal.
 *
 * The regression: selection copied on mouse release, so Ctrl+C fell through
 * to "empty editor means quit" and closed the app.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { TuiAltScreen, stripTerminalSequences } from "@earendil-works/pi-tui";

import { PrompterApp } from "../src/app.ts";
import { FakeTerminal, makeConfig } from "./terminal.ts";

// SGR mouse: 1-based column;row, M = press/motion, m = release.
const press = (x: number, y: number) => `\x1b[<0;${x};${y}M`;
const motion = (x: number, y: number) => `\x1b[<32;${x};${y}M`;
const release = (x: number, y: number) => `\x1b[<0;${x};${y}m`;

test("selection stays inert until Ctrl+C, and Ctrl+C copies it instead of quitting", async () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-ui-copy-"));
  const terminal = new FakeTerminal();
  const copied: string[] = [];
  const tui = new TuiAltScreen(terminal, false, undefined, {
    mouse: true,
    copyOnSelect: false,
    copySelection: async (text) => {
      copied.push(text);
      return true;
    },
  });
  const app = new PrompterApp({ workspace, appRoot: makeConfig(workspace).appRoot, config: makeConfig(workspace), tui });
  try {
    app.start();
    (app as unknown as { openHelp: () => void }).openHelp();
    tui.renderNow(true);

    // Drag across a line of the centered help overlay that actually has text.
    const screen = tui.getScreenLines().map((line) => stripTerminalSequences(line));
    const row = screen.findIndex((line) => line.includes("Keys and commands"));
    assert.ok(row >= 0, "the overlay rendered text");
    const y = row + 1; // SGR rows are 1-based
    terminal.send(press(2, y));
    terminal.send(motion(40, y));
    terminal.send(release(40, y));

    assert.equal(tui.hasActiveSelection(), true, "a mouse drag leaves a selection");
    assert.deepEqual(copied, [], "releasing the mouse must not copy");
    assert.equal(tui.hasOverlay(), true, "the help overlay is open");

    terminal.send("\x03");

    assert.equal(copied.length, 1, "Ctrl+C copies the selection");
    assert.match(copied[0] ?? "", /\S/, "the copied text is not empty");
    assert.equal(tui.hasOverlay(), true, "Ctrl+C with a selection must not close the overlay");
  } finally {
    app.dispose();
    fs.rmSync(workspace, { recursive: true, force: true });
  }
});
