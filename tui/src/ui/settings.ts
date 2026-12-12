import { truncateToWidth, type Component, type SelectItem } from "@earendil-works/pi-tui";
import type { Language, LanguagePref } from "../config.ts";
import type { ModelEntry } from "../providers.ts";
import { t } from "../i18n.ts";
import { panelHeader, panelFooter, panelRows, type Height } from "./format.ts";
import { PanelList } from "./panel-list.ts";
import { PROTOCOLS } from "../providers.ts";

function listOverlay(
  title: string,
  items: SelectItem[],
  rows: Height,
  language: Language,
  onSelect: (value: string) => void,
  onCancel: () => void,
  requestRender: () => void,
): Component {
  const list = new PanelList(items);
  list.onSelect = (item) => onSelect(item.value);
  list.onCancel = onCancel;
  return {
    handleMouse: (event) => list.handleMouse(event),
    handleInput(data: string) {
      list.handleInput(data);
      requestRender();
    },
    invalidate() {
      list.invalidate();
    },
    render(width: number) {
      return [
        ...panelHeader(title, width),
        ...list.render(width, panelRows(rows), 2),
        ...panelFooter(t(language, "hint.list"), width),
      ].map((line) => truncateToWidth(line, width));
    },
  };
}

export function protocolOverlay(
  language: Language,
  rows: Height,
  onSelect: (protocol: string) => void,
  onCancel: () => void,
  requestRender: () => void,
): Component {
  const items: SelectItem[] = PROTOCOLS.map((protocol) => ({
    value: protocol.value,
    label: protocol.label,
    description: protocol.value === "chat-completions" ? t(language, "wizard.compatible") : protocol.hint,
  }));
  return listOverlay(t(language, "wizard.protocol"), items, rows, language, onSelect, onCancel, requestRender);
}

export function languageOverlay(
  language: Language,
  rows: Height,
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
  rows: Height,
  models: ModelEntry[],
  current: string,
  onSelect: (key: string) => void,
  onAdd: () => void,
  onCancel: () => void,
  requestRender: () => void,
): Component {
  const items: SelectItem[] = models.map((entry) => ({
    value: entry.key,
    label: `${entry.key === current ? "✓ " : ""}${entry.providerName} · ${entry.model.name ?? entry.model.id}`,
    description: entry.key,
  }));
  items.push({ value: "__add__", label: t(language, "model.add") });
  return listOverlay(t(language, "model.title"), items, rows, language, (value) => {
    if (value === "__add__") onAdd();
    else onSelect(value);
  }, onCancel, requestRender);
}
