import { truncateToWidth, type Component } from "@earendil-works/pi-tui";
import type { Language } from "../config.ts";
import { t } from "../i18n.ts";
import { theme } from "../theme.ts";
import { rule, shortcuts, type Shortcut } from "./format.ts";

type ToastColor = "success" | "error" | "warning" | "muted";

export function actions(
  width: number,
  lang: Language,
  state: "plan" | "running" | "error" | "editing",
  short: boolean,
): string[] {
  let keys: Shortcut[];
  switch (state) {
    case "plan": {
      const back: Shortcut = ["Esc", t(lang, "key.back")];
      keys = [
        ["y", t(lang, "key.ref")],
        ["b", t(lang, "plan.copyBrief")],
        ["o", t(lang, "plan.open")],
        ["r", t(lang, "plan.recompile")],
        ["F8", t(lang, "key.export")],
      ];
      if (width < 68) keys.splice(2, 0, back);
      else keys.push(back);
      break;
    }
    case "running":
      keys = [["Esc", t(lang, "key.stop")], ["F6", t(lang, "key.output")]];
      break;
    case "error":
      keys = [["F4", t(lang, "plan.recompile")], ["/plan", t(lang, "key.plan")], ["/help", t(lang, "key.help")]];
      break;
    case "editing":
      keys = [["Enter", t(lang, "key.submit")], ["Ctrl+J", t(lang, "key.newline")], ["/", t(lang, "key.commands")]];
      break;
  }
  const line = "  " + shortcuts(keys, Math.max(1, width - 2));
  return short ? [line] : [rule(width), line];
}

export class StatusBar implements Component {
  private toastState: { text: string; color: ToastColor } | null = null;
  private timer: NodeJS.Timeout | null = null;
  private readonly requestRender: () => void;
  private readonly base: (width: number) => string[];

  constructor(requestRender: () => void, base: (width: number) => string[]) {
    this.requestRender = requestRender;
    this.base = base;
  }

  toast(text: string, color: ToastColor = "success", ttlMs = 4000): void {
    this.toastState = { text, color };
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.toastState = null;
      this.timer = null;
      this.requestRender();
    }, ttlMs);
    this.requestRender();
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  invalidate(): void {}

  render(width: number): string[] {
    const lines = this.base(width);
    if (this.toastState) {
      const { color, text } = this.toastState;
      const message = theme[color](truncateToWidth(text.replace(/[\r\n]+/g, " "), width));
      if (lines.length === 2) lines[0] = message;
      else lines.unshift(message);
    }
    return lines.map((line) => truncateToWidth(line, width));
  }
}
