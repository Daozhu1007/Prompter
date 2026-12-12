import {
  Editor,
  truncateToWidth,
  visibleWidth,
  type EditorOptions,
  type EditorTheme,
  type TUI,
} from "@earendil-works/pi-tui";

/** The base editor retains history, autocomplete, paste and IME behavior. */
export class PrompterEditor extends Editor {
  private readonly accentLabel: (text: string) => string;
  private emptyLabel = "";
  private filledLabel = "";

  constructor(
    tui: TUI,
    editorTheme: EditorTheme,
    accentLabel: (text: string) => string,
    options?: EditorOptions,
  ) {
    super(tui, editorTheme, options);
    this.accentLabel = accentLabel;
  }

  setLabels(empty: string, filled: string): void {
    this.emptyLabel = empty;
    this.filledLabel = filled;
  }

  protected renderTopBorder(width: number, hiddenLineCount: number): string {
    const label = hiddenLineCount > 0
      ? `↑ ${hiddenLineCount}`
      : this.getText().length === 0 ? this.emptyLabel : this.filledLabel;
    const padded = ` ${label.trim()} `;
    const rule = "─".repeat(Math.max(0, width - visibleWidth(padded) - 1));
    const line = this.borderColor("─") + this.accentLabel(padded) + this.borderColor(rule);
    return truncateToWidth(line, width);
  }

  protected renderBottomBorder(width: number, hiddenLineCount: number): string {
    if (!hiddenLineCount) return super.renderBottomBorder(width, 0);
    const label = ` ↓ ${hiddenLineCount} `;
    return this.borderColor(truncateToWidth(label + "─".repeat(Math.max(0, width - visibleWidth(label))), width));
  }
}
