import { truncateToWidth, wrapTextWithAnsi, type Component } from "@earendil-works/pi-tui";
import type { Language } from "../config.ts";
import { t } from "../i18n.ts";
import { theme } from "../theme.ts";
import { apart } from "./format.ts";

export function formatElapsed(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes}m ${rest}s`;
}

export class ErrorCard implements Component {
  private readonly reason: string;
  private readonly detailLines: string[];
  private readonly elapsedSeconds: number;
  private readonly exitCode: number | null;
  private language: Language;

  constructor(
    reason: string,
    detailLines: string[],
    elapsedSeconds: number,
    language: Language,
    exitCode: number | null = null,
  ) {
    this.reason = reason;
    this.detailLines = detailLines;
    this.elapsedSeconds = elapsedSeconds;
    this.language = language;
    this.exitCode = exitCode;
  }

  invalidate(): void {}

  setLanguage(language: Language): void {
    this.language = language;
  }

  render(width: number): string[] {
    const inner = Math.max(1, width - 4);
    const suffix = this.exitCode === null ? "" : `  exit=${this.exitCode}`;
    const lines = [
      apart(theme.error(`✗ ${t(this.language, "errorCard.title")}`),
        theme.muted(formatElapsed(this.elapsedSeconds) + suffix), inner),
      "",
      ...wrapTextWithAnsi(this.reason, inner).map(theme.bold),
      "",
    ];
    const tail = this.detailLines.slice(-8);
    for (const line of tail) {
      lines.push(...wrapTextWithAnsi(line, inner).map(theme.muted));
    }
    if (tail.length === 0) lines.push(theme.muted(t(this.language, "errorCard.noLogs")));
    return lines.map((line) => truncateToWidth("  " + line, width));
  }
}
