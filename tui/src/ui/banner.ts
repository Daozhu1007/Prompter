import { truncateToWidth, visibleWidth, type Component } from "@earendil-works/pi-tui";
import type { Language } from "../config.ts";
import { t } from "../i18n.ts";
import { theme } from "../theme.ts";

/** Header: product · workspace on the left, model on the right. */
export class Banner implements Component {
  private workspace: string;
  private model: string;
  private language: Language;

  constructor(workspace: string, model: string, language: Language = "zh") {
    this.workspace = workspace;
    this.model = model;
    this.language = language;
  }

  set(workspace: string, model: string, language: Language = this.language): void {
    this.workspace = workspace;
    this.model = model;
    this.language = language;
  }

  setModel(model: string): void {
    this.model = model;
  }

  invalidate(): void {}

  render(width: number): string[] {
    const left =
      theme.accentBold("Prompter") +
      theme.dim("  ·  " + truncateToWidth(this.workspace, Math.max(8, width - 30)));
    const right = theme.dim(this.model || t(this.language, "banner.noModel"));
    const pad = Math.max(1, width - visibleWidth(left) - visibleWidth(right));
    return [truncateToWidth(left + " ".repeat(pad) + right, width), theme.dim("─".repeat(width))];
  }
}
