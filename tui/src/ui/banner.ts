import os from "node:os";
import path from "node:path";
import { truncateToWidth, visibleWidth, type Component } from "@earendil-works/pi-tui";
import type { Language } from "../config.ts";
import { t } from "../i18n.ts";
import { theme } from "../theme.ts";
import { apart, pathTail, rule } from "./format.ts";
import { compactLogo } from "./logo.ts";

export class Banner implements Component {
  private readonly workspace: string;
  private model: string;
  private language: Language;

  constructor(workspace: string, model: string, language: Language) {
    const home = os.homedir();
    this.workspace = workspace === home || workspace.startsWith(home + path.sep)
      ? "~" + workspace.slice(home.length)
      : workspace;
    this.model = model;
    this.language = language;
  }

  set(model: string, language: Language): void {
    this.model = model;
    this.language = language;
  }

  invalidate(): void {}

  context(width: number, brand = false): string {
    const prefix = brand ? compactLogo() + "    " : "";
    const available = width - visibleWidth(prefix);
    if (available < 8) return truncateToWidth(prefix || this.workspace, width);
    const model = this.model || t(this.language, "banner.noModel");
    const modelWidth = Math.max(
      Math.floor(available / 2),
      available - visibleWidth(this.workspace) - 2,
    );
    const right = theme.muted(pathTail(model, modelWidth));
    const workspaceWidth = Math.min(Math.ceil(available * 0.65), available - visibleWidth(right) - 2);
    const left = theme.muted(pathTail(this.workspace, workspaceWidth));
    return apart(prefix + left, right, width);
  }

  render(width: number): string[] {
    return [this.context(width, true), rule(width)];
  }
}
