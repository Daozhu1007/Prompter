import { matchesKey, Key, truncateToWidth, visibleWidth, type Component } from "@earendil-works/pi-tui";
import type { Language } from "../config.ts";
import { t } from "../i18n.ts";
import { theme } from "../theme.ts";

export class HelpOverlay implements Component {
  private readonly rows: number;
  private readonly language: Language;
  private readonly onClose: () => void;

  constructor(rows: number, language: Language, onClose: () => void) {
    this.rows = rows;
    this.language = language;
    this.onClose = onClose;
  }

  handleInput(data: string): void {
    if (matchesKey(data, Key.escape) || matchesKey(data, Key.enter) || matchesKey(data, Key.ctrl("c"))) {
      this.onClose();
    }
  }

  invalidate(): void {}

  render(width: number): string[] {
    const lang = this.language;
    const lines: string[] = [theme.accentBold(t(lang, "help.title")), theme.dim("─".repeat(width)), ""];
    for (const line of t(lang, "help.lines").split("\n")) {
      lines.push(truncateToWidth(line, width));
    }
    lines.push("", theme.dim("Esc"));
    return lines.slice(0, Math.max(8, this.rows - 2)).map((line) => truncateToWidth(line, width));
  }
}
