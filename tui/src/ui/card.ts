import { truncateToWidth, visibleWidth, type Component } from "@earendil-works/pi-tui";
import type { Language } from "../config.ts";
import { t } from "../i18n.ts";
import { theme } from "../theme.ts";

export function padTo(line: string, width: number): string {
  const truncated = truncateToWidth(line, width);
  const pad = Math.max(0, width - visibleWidth(truncated));
  return truncated + " ".repeat(pad);
}

export function formatElapsed(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes}m ${rest}s`;
}

export function sectionRule(width: number, title = ""): string {
  if (!title) return theme.dim("─".repeat(Math.max(0, width)));
  const label = ` ${title} `;
  return theme.dim(label + "─".repeat(Math.max(0, width - label.length)));
}

export class ErrorCard implements Component {
  private readonly reason: string;
  private readonly detailLines: string[];
  private readonly elapsedSeconds: number;
  private readonly exitCode: number | null;
  private readonly language: Language;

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

  render(width: number): string[] {
    const suffix = this.exitCode === null ? "" : `  exit=${this.exitCode}`;
    const lines: string[] = [
      theme.error(`✗ ${t(this.language, "errorCard.title")}`) +
        theme.dim(`  ${formatElapsed(this.elapsedSeconds)}${suffix}`),
      theme.error(truncateToWidth(this.reason, width)),
      "",
    ];
    const tail = this.detailLines.slice(-8);
    for (const line of tail) {
      lines.push(theme.dim(truncateToWidth("  " + line, width)));
    }
    if (tail.length === 0) lines.push(theme.dim(t(this.language, "errorCard.noLogs")));
    lines.push("", theme.dim(t(this.language, "errorCard.hint")));
    return lines.map((line) => truncateToWidth(line, width));
  }
}
