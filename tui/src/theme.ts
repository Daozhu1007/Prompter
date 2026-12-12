import {
  getTerminalColorMode,
  parseColor,
  styleText,
  type Color,
  type EditorTheme,
  type MarkdownTheme,
  type SelectListTheme,
  type TextStyle,
} from "@earendil-works/pi-tui";

const MODE = getTerminalColorMode();

const accentColor = parseColor("#d97757");
const successColor = parseColor("#6fbf73");
const errorColor = parseColor("#e05f5f");
const warningColor = parseColor("#d7b45a");
const mutedColor = parseColor("#909090");
const dimColor = parseColor("#707070");
const borderColor = parseColor("#4a4a4a");
const codeColor = parseColor("#8fb8d8");
const linkColor = parseColor("#7fa7d9");

export interface Theme {
  accent: (text: string) => string;
  accentBold: (text: string) => string;
  success: (text: string) => string;
  error: (text: string) => string;
  warning: (text: string) => string;
  muted: (text: string) => string;
  dim: (text: string) => string;
  border: (text: string) => string;
  bold: (text: string) => string;
  code: (text: string) => string;
  editor: EditorTheme;
  markdown: MarkdownTheme;
}

function styled(color: Color, attributes: Omit<TextStyle, "fg"> = {}) {
  return (text: string) => styleText(text, { ...attributes, fg: color }, MODE);
}

const accent = styled(accentColor);
const success = styled(successColor);
const error = styled(errorColor);
const warning = styled(warningColor);
const muted = styled(mutedColor);
const dim = styled(dimColor, { dim: true });
const border = styled(borderColor);
const code = styled(codeColor);
const link = styled(linkColor);

const selectList: SelectListTheme = {
  selectedPrefix: (text) => styleText(text, { fg: accentColor, bold: true }, MODE),
  selectedText: (text) => styleText(text, { fg: accentColor, bold: true }, MODE),
  description: muted,
  scrollInfo: dim,
  noMatch: warning,
};

const editorTheme: EditorTheme = {
  borderColor: border,
  selectList,
};

const markdown: MarkdownTheme = {
  heading: (text) => styleText(text, { fg: accentColor, bold: true }, MODE),
  link,
  linkUrl: dim,
  code,
  codeBlock: (text) => text,
  codeBlockBorder: border,
  quote: (text) => styleText(text, { italic: true }, MODE),
  quoteBorder: border,
  hr: border,
  listBullet: accent,
  bold: (text) => styleText(text, { bold: true }, MODE),
  italic: (text) => styleText(text, { italic: true }, MODE),
  strikethrough: (text) => styleText(text, { strikethrough: true }, MODE),
  underline: (text) => styleText(text, { underline: true }, MODE),
};

export const theme: Theme = {
  accent,
  accentBold: (text) => styleText(text, { fg: accentColor, bold: true }, MODE),
  success,
  error,
  warning,
  muted,
  dim,
  border,
  bold: (text) => styleText(text, { bold: true }, MODE),
  code,
  editor: editorTheme,
  markdown,
};

export const selectListTheme: SelectListTheme = selectList;
