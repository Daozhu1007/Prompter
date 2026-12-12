import {
  decodePrintableKey,
  matchesKey,
  Key,
  truncateToWidth,
  type Component,
} from "@earendil-works/pi-tui";
import { theme } from "../theme.ts";

/** Masked single-line input; used only for API keys. */
export class SecretInput implements Component {
  focused = false;
  onSubmit?: (value: string) => void;
  onEscape?: () => void;
  private value = "";

  constructor(initial = "") {
    this.value = initial;
  }

  getValue(): string {
    return this.value;
  }

  handleInput(data: string): void {
    if (matchesKey(data, Key.enter)) {
      this.onSubmit?.(this.value);
      return;
    }
    if (matchesKey(data, Key.escape)) {
      this.onEscape?.();
      return;
    }
    if (matchesKey(data, Key.backspace)) {
      this.value = this.value.slice(0, -1);
      return;
    }
    if (matchesKey(data, Key.ctrl("u"))) {
      this.value = "";
      return;
    }
    const printable = decodePrintableKey(data);
    if (printable && !/[\u0000-\u001f]/.test(printable)) {
      this.value += printable;
      return;
    }
    // Bracketed paste arrives as ESC[200~ ... ESC[201~; keep the payload.
    const pasted = data.replace(/\u001b\[20[01]~/g, "");
    if (pasted && !pasted.startsWith("\u001b") && !/[\u0000-\u001f\u007f]/.test(pasted)) {
      this.value += pasted;
    }
  }

  invalidate(): void {}

  render(width: number): string[] {
    const masked = "•".repeat(Math.min(this.value.length, Math.max(0, width - 3)));
    return [truncateToWidth(theme.accent("> ") + masked + (this.focused ? theme.accent("▌") : ""), width)];
  }
}
