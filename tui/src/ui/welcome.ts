import {
  HStack, Spacer, VStack, truncateToWidth, visibleWidth, type Terminal,
} from "@earendil-works/pi-tui";
import type { Language } from "../config.ts";
import type { RunEntry } from "../history.ts";
import { t } from "../i18n.ts";
import { theme } from "../theme.ts";
import type { PrompterEditor } from "./editor.ts";
import { center, shortcuts, type Shortcut } from "./format.ts";
import { logo } from "./logo.ts";

function recent(last: RunEntry, lang: Language, width: number): string {
  const date = new Date(last.startedAt);
  const time = Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString(lang === "zh" ? "zh-CN" : "en-US", {
    month: "2-digit", day: "2-digit",
  });
  const template = t(lang, "welcome.last", { title: "", time });
  const room = Math.max(1, Math.min(32, width - visibleWidth(template)));
  const title = truncateToWidth(last.requestFirstLine || last.runId, room, "…");
  return center(theme.muted(t(lang, "welcome.last", { title, time })), width);
}

/** Keep the real editor mounted in the layout so IME and pointer coordinates follow the column. */
export class Welcome extends HStack {
  constructor(
    terminal: Terminal,
    editor: PrompterEditor,
    last: RunEntry | null,
    lang: Language,
    configured: boolean,
  ) {
    const compact = () =>
      terminal.columns < 56 || terminal.rows < 16 || (terminal.rows < 20 && editor.capturesViewportInput);
    const brand = {
      invalidate() {},
      render(width: number) {
        if (editor.capturesViewportInput && terminal.rows < 16) return [];
        const lines = logo(width, t(lang, "welcome.headline"), compact());
        return compact() ? lines : [...lines, ""];
      },
    };
    const details = {
      invalidate() {},
      render(width: number) {
        if (editor.capturesViewportInput) return [];
        const keys: Shortcut[] = [
          ["Enter", t(lang, "key.compile")],
          ["Ctrl+J", t(lang, "key.newline")],
          ["/", t(lang, "key.commands")],
          ["F5", t(lang, "plan.history")],
        ];
        if (width < 48 || (lang === "en" && width < 53)) keys.splice(1, 1);
        const lines = [center(shortcuts(keys, width), width)];
        if (!configured) {
          lines.push(center(theme.warning(t(lang, "welcome.unconfigured")), width));
        }
        if (last && (!compact() || terminal.rows >= 14)) {
          if (!compact()) lines.push("");
          lines.push(recent(last, lang, width));
        }
        return lines;
      },
    };
    const column = new VStack([
      { component: brand, shrink: 0 },
      { component: editor, shrink: 0, minSize: 3 },
      { component: details, shrink: 1 },
    ]);
    const maxWidth = 72;
    // Measure the leading margin in cells so odd widths give the spare cell to the right.
    const gutter = {
      invalidate() {},
      render: (width: number) => [" ".repeat(Math.max(2, Math.floor((width - maxWidth) / 2)))],
    };
    super([
      { component: gutter, basis: "auto", shrink: 0 },
      { component: column, basis: maxWidth, shrink: 1 },
      { component: new Spacer(0), basis: 2, grow: 1, shrink: 0 },
    ], { align: "center" });
  }
}
