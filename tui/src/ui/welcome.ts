import { truncateToWidth, type Component } from "@earendil-works/pi-tui";
import { t } from "../i18n.ts";
import type { Language } from "../config.ts";
import type { RunEntry } from "../history.ts";
import { theme } from "../theme.ts";

export class Welcome implements Component {
  private last: RunEntry | null;
  private language: Language;
  private configured: boolean;

  constructor(last: RunEntry | null, language: Language, configured: boolean) {
    this.last = last;
    this.language = language;
    this.configured = configured;
  }

  set(last: RunEntry | null, language: Language, configured: boolean): void {
    this.last = last;
    this.language = language;
    this.configured = configured;
  }

  invalidate(): void {}

  render(width: number): string[] {
    const lang = this.language;
    const lines: string[] = [
      theme.bold(t(lang, "welcome.headline")),
      theme.dim(t(lang, "welcome.hint")),
    ];
    if (!this.configured) {
      lines.push("", theme.warning(t(lang, "welcome.unconfigured")));
    }
    if (this.last) {
      const when = new Date(this.last.startedAt).toLocaleString(lang === "zh" ? "zh-CN" : "en-US", {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      lines.push(
        "",
        theme.dim(
          t(lang, "welcome.last", {
            title: truncateToWidth(this.last.requestFirstLine || this.last.runId, Math.max(12, width - 30)),
            id: this.last.requestSha.slice(0, 8) || this.last.runId.slice(-8),
            time: when,
          }),
        ),
      );
    }
    return lines.map((line) => truncateToWidth(line, width));
  }
}
