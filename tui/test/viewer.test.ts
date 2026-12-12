import assert from "node:assert/strict";
import test from "node:test";

import { stripTerminalSequences, visibleWidth, type TuiMouseEvent } from "@earendil-works/pi-tui";

import { TextViewer } from "../src/ui/viewer.ts";

const ROWS = 24;
const WIDTH = 60;

function viewer(lines: number): TextViewer {
  const text = Array.from({ length: lines }, (_, index) => `第 ${index} 行 content`).join("\n");
  return new TextViewer("brief", text, ROWS, "zh", () => {}, () => {});
}

function plain(frame: readonly string[]): string[] {
  return frame.map((line) => stripTerminalSequences(line));
}

function mouse(partial: Partial<TuiMouseEvent> & Pick<TuiMouseEvent, "type" | "y">): TuiMouseEvent {
  return {
    button: "left",
    x: WIDTH - 1,
    screenX: WIDTH - 1,
    screenY: partial.y,
    width: WIDTH,
    height: ROWS,
    shift: false,
    alt: false,
    ctrl: false,
    ...partial,
  };
}

test("the viewer paints a scrollbar and keeps the frame at the requested width", () => {
  const frame = viewer(200).render(WIDTH);
  assert.equal(frame.length, 18 + 4, "viewport rows plus title, rules and footer");
  for (const line of frame.slice(2, 20)) {
    assert.equal(visibleWidth(line), WIDTH);
  }
  const rows = plain(frame).slice(2, 20);
  assert.ok(
    rows.slice(0, 2).every((row) => row.endsWith("█")),
    "the thumb sits at the top at offset 0",
  );
  assert.ok(rows.slice(2).every((row) => row.endsWith("│")), "the rest of the track is drawn");
  assert.match(plain(frame).at(-1) ?? "", /1-18 \/ 200/);
});

test("short text shows no scrollbar and reports the full position", () => {
  const frame = viewer(5).render(WIDTH);
  const rows = plain(frame).slice(2, 20);
  assert.ok(rows.every((row) => !row.endsWith("█") && !row.endsWith("│")));
  assert.match(plain(frame).at(-1) ?? "", /全部/);
});

test("wheel and scrollbar drag move the viewport", () => {
  const view = viewer(200);
  view.render(WIDTH);

  view.handleMouse(mouse({ type: "wheel", y: 8, wheelDelta: 50 }));
  assert.match(plain(view.render(WIDTH)).at(-1) ?? "", /51-68 \/ 200/);

  view.handleMouse(mouse({ type: "press", y: 8 }));
  view.handleMouse(mouse({ type: "drag", y: 19 }));
  view.handleMouse(mouse({ type: "release", y: 19 }));
  const rows = plain(view.render(WIDTH)).slice(2, 20);
  assert.match(plain(view.render(WIDTH)).at(-1) ?? "", /183-200 \/ 200/);
  assert.equal(rows.at(-1)?.slice(-1), "█", "the thumb reaches the bottom");
});
