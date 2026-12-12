import { Key, matchesKey } from "@earendil-works/pi-tui";
import type { Language } from "../config.ts";
import { t } from "../i18n.ts";
import type { Height } from "./format.ts";
import { TextViewer } from "./viewer.ts";

/** Use the same wrapping, scrolling and mouse behavior as the output viewer. */
export class HelpOverlay extends TextViewer {
  constructor(rows: Height, language: Language, onClose: () => void) {
    super(t(language, "help.title"), t(language, "help.lines"), rows, language, onClose);
  }

  override handleInput(data: string): void {
    if (matchesKey(data, Key.enter)) this.onClose();
    else super.handleInput(data);
  }
}
