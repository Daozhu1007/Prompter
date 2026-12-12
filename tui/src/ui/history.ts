import {
  type TuiMouseEvent,
  decodePrintableKey,
  matchesKey,
  Key,
  truncateToWidth,
  type Component,
  type SelectItem,
} from "@earendil-works/pi-tui";
import type { Language } from "../config.ts";
import type { RunEntry } from "../history.ts";
import { t } from "../i18n.ts";
import { theme } from "../theme.ts";
import { panelHeader, panelFooter, panelRows, pathTail, type Height } from "./format.ts";
import { PanelList } from "./panel-list.ts";

export interface HistoryCallbacks {
  onView(entry: RunEntry): void;
  onCopyRef(entry: RunEntry): void;
  onCopyBrief(entry: RunEntry): void;
  onOpen(entry: RunEntry): void;
  onRetry(entry: RunEntry): void;
}

function formatTime(entry: RunEntry, lang: Language): string {
  const date = new Date(entry.startedAt);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleString(lang === "zh" ? "zh-CN" : "en-US", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function statusLabel(entry: RunEntry, lang: Language): string {
  return t(lang, `history.status.${entry.status}` as
    | "history.status.compiled"
    | "history.status.failed"
    | "history.status.compiling"
    | "history.status.unknown");
}

export class HistoryOverlay implements Component {
  private mode: "list" | "detail" = "list";
  private filter = "";
  private selected: RunEntry | null = null;
  private list: PanelList | null = null;
  private actions: PanelList | null = null;
  private readonly entries: RunEntry[];
  private readonly rows: Height;
  private readonly language: Language;
  private readonly onClose: () => void;
  private readonly callbacks: HistoryCallbacks;
  private readonly requestRender: () => void;

  constructor(
    entries: RunEntry[],
    rows: Height,
    language: Language,
    onClose: () => void,
    callbacks: HistoryCallbacks,
    requestRender: () => void,
  ) {
    this.entries = entries;
    this.rows = rows;
    this.language = language;
    this.onClose = onClose;
    this.callbacks = callbacks;
    this.requestRender = requestRender;
    this.rebuildList();
  }

  private visibleEntries(): RunEntry[] {
    const needle = this.filter.trim().toLowerCase();
    if (!needle) return this.entries;
    return this.entries.filter(
      (entry) =>
        entry.runId.toLowerCase().includes(needle) ||
        entry.requestSha.toLowerCase().includes(needle) ||
        entry.requestFirstLine.toLowerCase().includes(needle),
    );
  }

  private rebuildList(): void {
    const visible = this.visibleEntries();
    const items: SelectItem[] = visible.map((entry) => ({
      value: entry.runId,
      label: entry.requestFirstLine || entry.woPath || entry.runId,
      description: [
        formatTime(entry, this.language),
        statusLabel(entry, this.language),
        entry.requestSha.slice(0, 8) || entry.runId.slice(-8),
      ].join(" · "),
    }));
    if (!items.length) {
      this.list = null;
      return;
    }
    this.list = new PanelList(items);
    this.list.onSelect = (item) => {
      const entry = visible.find((candidate) => candidate.runId === item.value);
      if (!entry) return;
      this.selected = entry;
      this.mode = "detail";
      this.buildActions();
      this.requestRender();
    };
    this.list.onCancel = () => {
      if (this.mode === "list") this.onClose();
    };
  }

  private buildActions(): void {
    if (!this.selected) return;
    const lang = this.language;
    const items: SelectItem[] = [
      { value: "view", label: t(lang, "history.view") },
      { value: "ref", label: t(lang, "history.copyRef") },
      { value: "brief", label: t(lang, "history.copyBrief") },
      { value: "open", label: t(lang, "history.open") },
      { value: "retry", label: t(lang, "history.retry") },
      { value: "back", label: t(lang, "history.back") },
    ];
    this.actions = new PanelList(items);
    this.actions.onSelect = (item) => {
      const entry = this.selected;
      if (!entry) return;
      switch (item.value) {
        case "view":
          this.onClose();
          this.callbacks.onView(entry);
          break;
        case "ref":
          this.callbacks.onCopyRef(entry);
          break;
        case "brief":
          this.callbacks.onCopyBrief(entry);
          break;
        case "open":
          this.callbacks.onOpen(entry);
          break;
        case "retry":
          this.onClose();
          this.callbacks.onRetry(entry);
          break;
        case "back":
          this.backToList();
          break;
      }
    };
    this.actions.onCancel = () => this.backToList();
  }

  private backToList(): void {
    this.mode = "list";
    this.actions = null;
    this.selected = null;
    this.requestRender();
  }

  handleMouse(event: TuiMouseEvent) {
    return (this.actions ?? this.list)?.handleMouse(event);
  }

  handleInput(data: string): void {
    if (matchesKey(data, Key.escape)) {
      this.onClose();
      return;
    }
    if (this.mode === "detail") {
      this.actions?.handleInput(data);
      this.requestRender();
      return;
    }

    if (matchesKey(data, Key.backspace)) {
      this.filter = Array.from(this.filter).slice(0, -1).join("");
      this.rebuildList();
      this.requestRender();
      return;
    }
    if ([Key.enter, Key.up, Key.down, Key.pageUp, Key.pageDown].some((key) => matchesKey(data, key))) {
      this.list?.handleInput(data);
      this.requestRender();
      return;
    }
    // pi-tui decodes enhanced keyboard sequences only. Ordinary IME text arrives as-is.
    const printable = decodePrintableKey(data) ?? data.replace(/^\x1b\[200~(.*)\x1b\[201~$/s, "$1");
    if (printable && !/[\u0000-\u001f\u007f-\u009f]/.test(printable)) {
      this.filter += printable;
      this.rebuildList();
      this.requestRender();
    }
  }

  invalidate(): void {
    this.list?.invalidate();
    this.actions?.invalidate();
  }

  render(width: number): string[] {
    const lang = this.language;
    const rows = panelRows(this.rows);
    const lines = panelHeader(t(lang, "history.title"), width);
    if (this.mode === "list") {
      lines.push(theme.accent("/ ") + (this.filter || theme.muted(t(lang, "history.search"))));
      if (this.list) lines.push(...this.list.render(width, rows - 1, lines.length));
      else lines.push(theme.muted(t(lang, this.filter ? "history.noMatch" : "history.empty")));
    } else if (this.selected) {
      const entry = this.selected;
      lines.push(theme.bold(entry.requestFirstLine || entry.runId));
      if (rows >= 6) {
        lines.push(theme.muted([entry.requestSha.slice(0, 8), formatTime(entry, lang), statusLabel(entry, lang)].join(" · ")));
      }
      if (rows >= 10) lines.push(theme.muted(pathTail(entry.woPath ?? entry.runId, width)), "");
      lines.push(...(this.actions?.render(width, rows - (lines.length - 2), lines.length) ?? []));
    }
    lines.push(...panelFooter(t(lang, this.mode === "list" ? "hint.history" : "hint.list"), width));
    return lines.map((line) => truncateToWidth(line, width));
  }
}
