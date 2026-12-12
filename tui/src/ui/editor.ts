import {
  Editor,
  truncateToWidth,
  visibleWidth,
  type EditorOptions,
  type EditorTheme,
  type TUI,
} from "@earendil-works/pi-tui";

/**
 * Editor with a labelled top rule. The base editor draws only horizontal
 * rules; adding the label there gives the Claude Code style prompt bar without
 * losing the built-in editing, history, paste, and IME behavior.
 */
export class PrompterEditor extends Editor {
  private readonly accentLabel: (text: string) => string;
  private emptyLabel = " 输入请求 ";
  private filledLabel = " 请求 ";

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
    if (hiddenLineCount > 0) return super.renderTopBorder(width, hiddenLineCount);
    const empty = this.getText().length === 0;
    const label = empty ? this.emptyLabel : this.filledLabel;
    const padded = ` ${label.trim()} `;
    const rule = "─".repeat(Math.max(0, width - visibleWidth(padded) - 1));
    const line =
      this.borderColor("─") +
      (empty ? this.accentLabel(padded) : this.borderColor(padded)) +
      this.borderColor(rule);
    return truncateToWidth(line, width);
  }
}
