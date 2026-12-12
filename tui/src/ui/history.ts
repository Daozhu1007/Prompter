import {
  SelectList,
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
import { selectListTheme, theme } from "../theme.ts";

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
  private list: SelectList | null = null;
  private actions: SelectList | null = null;
  private readonly entries: RunEntry[];
  private readonly rows: number;
  private readonly language: Language;
  private readonly onClose: () => void;
  private readonly callbacks: HistoryCallbacks;
  private readonly requestRender: () => void;

  constructor(
    entries: RunEntry[],
    rows: number,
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
      label:
        `${formatTime(entry, this.language)}  ${statusLabel(entry, this.language).padEnd(4)}  ` +
        `${entry.requestSha.slice(0, 8) || entry.runId.slice(-8)}`,
      description: entry.requestFirstLine || entry.woPath || entry.runId,
    }));
    const max = Math.max(5, Math.min(Math.max(items.length, 1), this.rows - 8));
    this.list = new SelectList(items, max, selectListTheme);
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
    const max = Math.max(6, Math.min(items.length, this.rows - 10));
    this.actions = new SelectList(items, max, selectListTheme);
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
          this.mode = "list";
          this.actions = null;
          this.selected = null;
          this.rebuildList();
          this.requestRender();
          break;
      }
    };
    this.actions.onCancel = () => {
      this.mode = "list";
      this.actions = null;
      this.selected = null;
      this.rebuildList();
      this.requestRender();
    };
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
      this.filter = this.filter.slice(0, -1);
      this.rebuildList();
      this.requestRender();
      return;
    }
    if (matchesKey(data, Key.enter) || matchesKey(data, Key.up) || matchesKey(data, Key.down)) {
      this.list?.handleInput(data);
      this.requestRender();
      return;
    }
    const printable = decodePrintableKey(data);
    if (printable && !/[\u0000-\u001f]/.test(printable)) {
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
    const lines: string[] = [theme.accentBold(t(lang, "history.title")), theme.dim("─".repeat(width))];
    if (this.mode === "list") {
      lines.push(theme.dim(t(lang, "history.search") + (this.filter ? `  [${this.filter}]` : "")));
      const rendered = this.list?.render(width) ?? [];
      if (rendered.length === 0) lines.push(theme.dim(t(lang, "history.empty")));
      lines.push(...rendered);
    } else if (this.selected) {
      lines.push(theme.bold(truncateToWidth(this.selected.requestFirstLine || this.selected.runId, width)));
      lines.push(
        theme.muted(
          `${this.selected.requestSha.slice(0, 8)} · ${formatTime(this.selected, lang)} · ${statusLabel(this.selected, lang)}`,
        ),
      );
      lines.push(theme.dim(truncateToWidth(this.selected.woPath ?? this.selected.runId, width)), "");
      lines.push(...(this.actions?.render(width) ?? []));
    }
    lines.push(theme.dim("─".repeat(width)));
    lines.push(theme.dim(t(lang, "hint.history")));
    return lines.map((line) => truncateToWidth(line, width));
  }
}
