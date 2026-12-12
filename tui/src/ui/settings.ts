import { SelectList, truncateToWidth, type Component, type SelectItem } from "@earendil-works/pi-tui";
import type { Language, LanguagePref } from "../config.ts";
import type { ModelEntry } from "../providers.ts";
import { t } from "../i18n.ts";
import { selectListTheme, theme } from "../theme.ts";
import { PROTOCOLS } from "../providers.ts";

function listOverlay(
  title: string,
  items: SelectItem[],
  rows: number,
  language: Language,
  onSelect: (value: string) => void,
  onCancel: () => void,
  requestRender: () => void,
): Component {
  const height = Math.max(4, Math.min(Math.max(items.length, 1), rows - 6));
  const list = new SelectList(items, height, selectListTheme);
  list.onSelect = (item) => onSelect(item.value);
  list.onCancel = onCancel;
  return {
    handleInput(data: string) {
      list.handleInput(data);
      requestRender();
    },
    invalidate() {
      list.invalidate();
    },
    render(width: number) {
      return [
        theme.accentBold(truncateToWidth(title, width)),
        theme.dim("─".repeat(width)),
        ...list.render(width),
        "",
        theme.dim(t(language, "hint.list")),
      ].map((line) => truncateToWidth(line, width));
    },
  };
}

export function protocolOverlay(
  language: Language,
  rows: number,
  onSelect: (protocol: string) => void,
  onCancel: () => void,
  requestRender: () => void,
): Component {
  const items: SelectItem[] = PROTOCOLS.map((protocol) => ({
    value: protocol.value,
    label: protocol.label,
    description: protocol.hint,
  }));
  return listOverlay(t(language, "wizard.protocol"), items, rows, language, onSelect, onCancel, requestRender);
}

export function languageOverlay(
  language: Language,
  rows: number,
  onSelect: (value: LanguagePref) => void,
  onCancel: () => void,
  requestRender: () => void,
): Component {
  const items: SelectItem[] = [
    { value: "auto", label: t(language, "lang.auto") },
    { value: "zh", label: t(language, "lang.zh") },
    { value: "en", label: t(language, "lang.en") },
  ];
  return listOverlay(t(language, "lang.title"), items, rows, language, (value) => onSelect(value as LanguagePref), onCancel, requestRender);
}

export function modelOverlay(
  language: Language,
  rows: number,
  models: ModelEntry[],
  current: string,
  onSelect: (key: string) => void,
  onAdd: () => void,
  onCancel: () => void,
  requestRender: () => void,
): Component {
  const items: SelectItem[] = models.map((entry) => ({
    value: entry.key,
    label: `${entry.providerName} · ${entry.model.name ?? entry.model.id}`,
    description: entry.key === current ? `${entry.key} · ${t(language, "model.current", { model: current })}` : entry.key,
  }));
  items.push({ value: "__add__", label: t(language, "model.add") });
  return listOverlay(t(language, "model.title"), items, rows, language, (value) => {
    if (value === "__add__") onAdd();
    else onSelect(value);
  }, onCancel, requestRender);
}
