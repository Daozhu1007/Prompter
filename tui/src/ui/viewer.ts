import {
  Key,
  matchesKey,
  truncateToWidth,
  visibleWidth,
  wrapTextWithAnsi,
  type Component,
  type TuiMouseEvent,
  type TuiMouseEventResult,
} from "@earendil-works/pi-tui";
import type { Language } from "../config.ts";
import { t } from "../i18n.ts";
import { theme } from "../theme.ts";

/** Rows above the text: title + rule. */
const CONTENT_TOP = 2;

/** Scrollable plain-text viewer (brief / raw model output). */
export class TextViewer implements Component {
  private lines: string[] = [];
  private offset = 0;
  private viewportRows = 18;
  private width = 80;
  private readonly title: string;
  private readonly text: string;
  private readonly rows: number;
  private readonly language: Language;
  private readonly onClose: () => void;
  private readonly onCopy: (text: string) => void;
  private draggingBar = false;
  private dragGrab = 0;

  constructor(
    title: string,
    text: string,
    rows: number,
    language: Language,
    onClose: () => void,
    onCopy: (text: string) => void,
  ) {
    this.title = title;
    this.text = text;
    this.rows = rows;
    this.language = language;
    this.onClose = onClose;
    this.onCopy = onCopy;
  }

  private layout(width: number): void {
    if (width === this.width && this.lines.length > 0) return;
    this.width = width;
    // One column on the right belongs to the scrollbar.
    const inner = Math.max(10, width - 3);
    const wrapped: string[] = [];
    for (const line of this.text.split(/\r?\n/)) {
      if (line.trim() === "") {
        wrapped.push("");
        continue;
      }
      wrapped.push(...wrapTextWithAnsi(line, inner));
    }
    this.lines = wrapped;
    this.viewportRows = Math.max(6, this.rows - 6);
    this.offset = Math.max(0, Math.min(this.offset, this.lines.length - this.viewportRows));
  }

  private clamp(): void {
    const max = Math.max(0, this.lines.length - this.viewportRows);
    this.offset = Math.max(0, Math.min(this.offset, max));
  }

  private get scrollable(): boolean {
    return this.lines.length > this.viewportRows;
  }

  private thumb(): { top: number; height: number } {
    const total = this.lines.length;
    const viewport = this.viewportRows;
    const height = Math.max(1, Math.round((viewport * viewport) / Math.max(1, total)));
    const maxOffset = Math.max(1, total - viewport);
    const travel = Math.max(0, viewport - height);
    const top = Math.round((travel * this.offset) / maxOffset);
    return { top, height };
  }

  private scrollbarCells(): string[] {
    if (!this.scrollable) return [];
    const { top, height } = this.thumb();
    const track = theme.border("│");
    const thumb = theme.muted("█");
    const cells: string[] = [];
    for (let row = 0; row < this.viewportRows; row++) {
      cells.push(row >= top && row < top + height ? thumb : track);
    }
    return cells;
  }

  private withScrollbar(text: string, width: number, cell: string): string {
    if (width < 6) return truncateToWidth(text, width);
    const textWidth = width - 2;
    const clipped = truncateToWidth(text, textWidth);
    const pad = Math.max(0, textWidth - visibleWidth(clipped));
    return `${clipped}${" ".repeat(pad)} ${cell}`;
  }

  /** Map a pointer row to a scroll offset, keeping the grabbed part of the thumb under it. */
  private scrollToPointer(localRow: number): void {
    const viewport = this.viewportRows;
    const total = this.lines.length;
    const { height } = this.thumb();
    const travel = Math.max(1, viewport - height);
    const maxOffset = Math.max(1, total - viewport);
    const targetTop = Math.max(0, Math.min(travel, localRow - this.dragGrab));
    this.offset = Math.round((targetTop * maxOffset) / travel);
    this.clamp();
  }

  handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
    if (event.type === "wheel") {
      const delta = event.wheelDelta ?? 0;
      if (delta === 0) return undefined;
      this.offset += delta;
      this.clamp();
      return { handled: true, render: true };
    }
    if (!this.scrollable) return undefined;
    const onBar = event.width > 1 && event.x >= event.width - 1;
    if (event.type === "press" && onBar) {
      const row = Math.max(0, Math.min(this.viewportRows - 1, event.y - CONTENT_TOP));
      const { top, height } = this.thumb();
      this.draggingBar = true;
      this.dragGrab = row >= top && row < top + height ? row - top : Math.floor(height / 2);
      this.scrollToPointer(row);
      return { capture: true, render: true };
    }
    if ((event.type === "drag" || event.type === "move") && this.draggingBar) {
      const row = Math.max(0, Math.min(this.viewportRows - 1, event.y - CONTENT_TOP));
      this.scrollToPointer(row);
      return { handled: true, render: true };
    }
    if (event.type === "release" && this.draggingBar) {
      this.draggingBar = false;
      return { handled: true };
    }
    return undefined;
  }

  handleInput(data: string): void {
    if (matchesKey(data, Key.escape) || matchesKey(data, Key.ctrl("c"))) {
      this.onClose();
      return;
    }
    if (matchesKey(data, "c")) {
      this.onCopy(this.text);
      return;
    }
    if (matchesKey(data, Key.up)) {
      this.offset--;
      this.clamp();
      return;
    }
    if (matchesKey(data, Key.down)) {
      this.offset++;
      this.clamp();
      return;
    }
    if (matchesKey(data, Key.pageUp)) {
      this.offset -= this.viewportRows;
      this.clamp();
      return;
    }
    if (matchesKey(data, Key.pageDown)) {
      this.offset += this.viewportRows;
      this.clamp();
      return;
    }
    if (matchesKey(data, Key.home)) {
      this.offset = 0;
      return;
    }
    if (matchesKey(data, Key.end)) {
      this.offset = Math.max(0, this.lines.length - this.viewportRows);
      return;
    }
  }

  invalidate(): void {
    this.lines = [];
    this.width = 0;
  }

  render(width: number): string[] {
    this.layout(width);
    const title = truncateToWidth(`${this.title}  (${this.text.length.toLocaleString("en-US")} 字)`, width);
    const lines: string[] = [theme.accentBold(title), theme.dim("─".repeat(width))];
    const cells = this.scrollbarCells();
    const visible = this.lines.slice(this.offset, this.offset + this.viewportRows);
    for (let row = 0; row < this.viewportRows; row++) {
      lines.push(this.withScrollbar(visible[row] ?? "", width, cells[row] ?? " "));
    }
    while (lines.length < this.viewportRows + 2) lines.push("");
    const position = !this.scrollable
      ? t(this.language, "viewer.all")
      : `${this.offset + 1}-${Math.min(this.offset + this.viewportRows, this.lines.length)} / ${this.lines.length}`;
    lines.push(theme.dim("─".repeat(width)));
    // Keep the position visible on narrow terminals: trim the hint, not the counter.
    const hintWidth = Math.max(0, width - visibleWidth(position) - 2);
    const hint = truncateToWidth(t(this.language, "hint.viewer"), hintWidth);
    const gap = Math.max(1, width - visibleWidth(hint) - visibleWidth(position));
    lines.push(theme.dim(`${hint}${" ".repeat(gap)}${position}`));
    return lines.map((line) => truncateToWidth(line, width));
  }
}
