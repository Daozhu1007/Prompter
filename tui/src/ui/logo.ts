import { visibleWidth } from "@earendil-works/pi-tui";
import { theme } from "../theme.ts";
import { center } from "./format.ts";

export function compactLogo(): string {
  return theme.accentBold(">_") + " " + theme.bold("Prompter");
}

/** The four rows share one origin. The cavity holds a literal prompt, never a live cursor. */
export function logo(width: number, tagline: string, compact = false): string[] {
  if (compact) return [center(compactLogo(), width)];
  const stem = theme.solid("██");
  const bar = theme.solid("████████");
  const rows = [
    bar + theme.accent("▄"),
    stem + "  " + theme.bold(">_") + "  " + stem + "   " + theme.bold("Prompter"),
    bar + theme.accent("▀") + "    " + theme.muted(tagline),
    stem,
  ];
  const size = Math.max(...rows.map((line) => visibleWidth(line)));
  if (width < size) return [center(compactLogo(), width)];
  const pad = " ".repeat(Math.floor((width - size) / 2));
  return rows.map((line) => pad + line);
}
