import {
  getTerminalColorMode,
  parseColor,
  styleText,
  type EditorTheme,
  type MarkdownTheme,
  type SelectListTheme,
  type TerminalColorScheme,
  type TerminalColors,
  type TextStyle,
  type TuiAltScreen,
} from "@earendil-works/pi-tui";

const mode = getTerminalColorMode();
let scheme: TerminalColorScheme = "dark";

// Editor, Markdown and SelectList keep these callbacks for their lifetime.
function ink(dark: string, light: string, attributes: Omit<TextStyle, "fg"> = {}) {
  const colors = { dark: parseColor(dark), light: parseColor(light) };
  return (text: string) => styleText(text, { fg: colors[scheme], ...attributes }, mode);
}

const jade = { dark: parseColor("#60DCC0"), light: parseColor("#006858") };
const accent = (text: string) => styleText(text, { fg: jade[scheme] }, mode);
const accentBold = (text: string) => styleText(text, { fg: jade[scheme], bold: true }, mode);
// Fill the cell behind a full block too, to avoid seams from font leading or antialiasing.
const solid = (text: string) => styleText(text, { fg: jade[scheme], bg: jade[scheme] }, mode);
const bold = ink("#F4F3EA", "#192B2A", { bold: true });
const muted = ink("#9CAFAE", "#526564");
const border = ink("#475569", "#CBD5E1");
const success = ink("#9DDC88", "#2E6B35");
const warning = ink("#F1C272", "#815100");
const error = ink("#FF8D87", "#AB332A");
const code = ink("#9BC6EA", "#285B86");

export const selectListTheme: SelectListTheme = {
  selectedPrefix: accentBold,
  selectedText: accentBold,
  description: muted,
  scrollInfo: muted,
  noMatch: warning,
};

const editor: EditorTheme = { borderColor: border, selectList: selectListTheme };

const markdown: MarkdownTheme = {
  heading: accentBold,
  link: accent,
  linkUrl: muted,
  code,
  codeBlock: (text) => text,
  codeBlockBorder: border,
  quote: (text) => styleText(text, { italic: true }, mode),
  quoteBorder: border,
  hr: border,
  listBullet: accent,
  bold: (text) => styleText(text, { bold: true }, mode),
  italic: (text) => styleText(text, { italic: true }, mode),
  strikethrough: (text) => styleText(text, { strikethrough: true }, mode),
  underline: (text) => styleText(text, { underline: true }, mode),
};

export const theme = {
  accent, accentBold, solid, bold, muted, border, success, warning, error, code, editor, markdown,
};

export type Theme = typeof theme;

/** Keep the terminal's own background. Missing OSC replies leave the dark default in place. */
export function watchTerminalTheme(tui: TuiAltScreen): () => void {
  let active = true;
  let notified = false;
  const apply = (next: TerminalColorScheme) => {
    if (!active || scheme === next) return;
    scheme = next;
    tui.invalidate();
    tui.requestRender(true);
  };
  const initial = ({ background }: TerminalColors) => {
    if (!background || notified) return;
    const { r, g, b } = background;
    apply(0.2126 * r + 0.7152 * g + 0.0722 * b >= 128 ? "light" : "dark");
  };
  const unsubscribe = tui.onTerminalColorSchemeChange((next) => {
    // A delayed startup query must never override a newer theme notification.
    notified = true;
    apply(next);
  });
  tui.setTerminalColorSchemeNotifications(true);
  void tui.queryTerminalColors({ timeoutMs: 100, onLateReply: initial }).then(initial);
  return () => {
    active = false;
    unsubscribe();
    tui.setTerminalColorSchemeNotifications(false);
    scheme = "dark";
  };
}
