import { truncateToWidth, visibleWidth, type Component } from "@earendil-works/pi-tui";
import { theme } from "../theme.ts";

interface Toast {
  text: string;
  color: "success" | "error" | "warning" | "muted";
  until: number;
}

const COLORS = {
  success: theme.success,
  error: theme.error,
  warning: theme.warning,
  muted: theme.muted,
};

export class StatusBar implements Component {
  private info = "";
  private hint = "";
  private toastState: Toast | null = null;
  private timer: NodeJS.Timeout | null = null;
  private readonly requestRender: () => void;

  constructor(requestRender: () => void) {
    this.requestRender = requestRender;
  }

  setInfo(text: string): void {
    this.info = text;
    this.requestRender();
  }

  setHint(text: string): void {
    this.hint = text;
    this.requestRender();
  }

  toast(text: string, color: Toast["color"] = "success", ttlMs = 4000): void {
    this.toastState = { text, color, until: Date.now() + ttlMs };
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
    const left = this.toastState ? COLORS[this.toastState.color](this.toastState.text) : theme.dim(this.hint);
    const right = theme.dim(this.info);
    const pad = Math.max(1, width - visibleWidth(left) - visibleWidth(right));
    return [truncateToWidth(left + " ".repeat(pad) + right, width)];
  }
}
