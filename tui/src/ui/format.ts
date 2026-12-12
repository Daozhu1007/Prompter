import { sliceByColumn, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { theme } from "../theme.ts";

export function center(line: string, width: number): string {
  const text = truncateToWidth(line, width);
  return " ".repeat(Math.max(0, Math.floor((width - visibleWidth(text)) / 2))) + text;
}

/** Reserve the right column before clipping the more variable left column. */
export function apart(left: string, right: string, width: number): string {
  if (!right || visibleWidth(right) + 2 >= width) return truncateToWidth(left, width);
  const room = width - visibleWidth(right);
  const text = truncateToWidth(left, room - 1);
  return text + " ".repeat(room - visibleWidth(text)) + right;
}

export function pathTail(text: string, width: number): string {
  const length = visibleWidth(text);
  if (length <= width) return text;
  if (width < 2) return truncateToWidth(text, width);
  const tail = sliceByColumn(text, length - width + 1, width - 1, true);
  const separator = tail.search(/[\\/]/);
  return "…" + (separator < 0 ? tail : tail.slice(separator));
}

export function rule(width: number): string {
  return theme.border("─".repeat(Math.max(0, width)));
}

export function panelHeader(title: string, width: number): string[] {
  return [truncateToWidth(theme.accentBold(">_ ") + theme.bold(title), width), rule(width)];
}

export function panelFooter(hint: string, width: number, position = ""): string[] {
  return [rule(width), apart(theme.muted(hint), position && theme.accent(position), width)];
}

export type Shortcut = [key: string, label: string];

/** Keep key labels together, tightening the gaps before omitting lower-priority actions. */
export function shortcuts(items: Shortcut[], width: number): string {
  const labels = items.map(([key, label]) => theme.accentBold(key) + " " + theme.muted(label));
  for (const gap of ["    ", "  ", " "]) {
    const full = labels.join(gap);
    if (visibleWidth(full) <= width) return full;
  }
  let line = "";
  for (const label of labels) {
    const next = line ? line + "  " + label : label;
    if (visibleWidth(next) <= width) line = next;
  }
  return line || truncateToWidth(labels[0] ?? "", width);
}

export type Height = number | { readonly rows: number };

export function panelRows(height: Height): number {
  // One row of outer margin on each side, plus header and footer (two rows each).
  return Math.max(1, (typeof height === "number" ? height : height.rows) - 6);
}
