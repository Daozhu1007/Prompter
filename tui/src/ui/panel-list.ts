import { SelectList, type SelectItem, type TuiMouseEvent } from "@earendil-works/pi-tui";
import { selectListTheme } from "../theme.ts";

/** A SelectList's height is fixed at construction. Retain the selection on resize. */
export class PanelList {
  private readonly items: SelectItem[];
  private list: SelectList;
  private height = 1;
  private top = 0;
  onSelect?: (item: SelectItem) => void;
  onCancel?: () => void;

  constructor(items: SelectItem[]) {
    this.items = items;
    this.list = this.createList(1);
  }

  private createList(height: number): SelectList {
    const list = new SelectList(this.items, height, selectListTheme, {
      minPrimaryColumnWidth: 16,
      maxPrimaryColumnWidth: 36,
    });
    list.onSelect = (item) => this.onSelect?.(item);
    list.onCancel = () => this.onCancel?.();
    return list;
  }

  handleInput(data: string): void {
    this.list.handleInput(data);
  }

  handleMouse(event: TuiMouseEvent) {
    return this.list.handleMouse({ ...event, y: event.y - this.top });
  }

  invalidate(): void {
    this.list.invalidate();
  }

  render(width: number, rows: number, top: number): string[] {
    this.top = top;
    // A long list has a trailing position indicator.
    const height = Math.max(1, this.items.length > rows ? rows - 1 : this.items.length);
    if (height !== this.height) {
      const selected = this.list.getSelectedItem();
      this.height = height;
      this.list = this.createList(height);
      if (selected) this.list.setSelectedIndex(this.items.indexOf(selected));
    }
    return this.list.render(width).slice(0, Math.max(1, rows));
  }
}
