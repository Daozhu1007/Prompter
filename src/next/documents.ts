import JSZip from "jszip";

/**
 * P0.6 Capability A — rich local document eyes.
 *
 * Read-only, local, deterministic text extraction for text-based PDF, PPTX
 * and DOCX. No model is involved anywhere in this module; its output may
 * still be sealed by the same sensitivity gate as any other material before
 * it becomes evidence or an excerpt.
 *
 * Honesty rules (P0.6 §5-§7, §10):
 *  - every text block carries provenance (PDF page / PPTX slide / DOCX
 *    paragraph number) so evidence can cite `第 3 页` or `Slide 17`;
 *  - scanned/image-only, encrypted and malformed documents are reported as
 *    unreadable — never as extracted text (no hallucinated reading, no OCR);
 *  - page/slide/character bounds are explicit and truncation is reported.
 */

export type DocFormat = "pdf" | "pptx" | "docx";

export type DocumentExtraction =
  | {
      status: "ok";
      format: DocFormat;
      title?: string;
      titleAt?: string;
      /** Provenance-tagged text blocks, in document order. */
      blocks: { text: string; at: string }[];
      /** Blocks joined with "\n"; lineLocations[i] is the provenance of line i. */
      text: string;
      lineLocations: (string | undefined)[];
      truncated: boolean;
      notes: string[];
    }
  | { status: "unreadable"; format: DocFormat; reason: string };

/** Document bounds (P0.6 §10) — practical values, documented in the report. */
export const MAX_PDF_PAGES = 400;
export const MAX_PPTX_SLIDES = 400;
export const MAX_DOC_CHARS = 200_000;

type ExtractOptions = {
  maxPages?: number;
  maxSlides?: number;
  maxChars?: number;
};

function unreadable(format: DocFormat, reason: string): DocumentExtraction {
  return { status: "unreadable", format, reason };
}

function assemble(
  format: DocFormat,
  blocks: { text: string; at: string }[],
  meta: { title?: string; titleAt?: string },
  notes: string[],
  maxChars: number,
  truncatedIn: boolean,
): DocumentExtraction {
  const lines: string[] = [];
  const lineLocations: (string | undefined)[] = [];
  let budget = maxChars;
  let truncated = truncatedIn;
  for (const block of blocks) {
    if (budget <= 0) {
      truncated = true;
      break;
    }
    for (const line of block.text.split("\n")) {
      if (budget <= 0) {
        truncated = true;
        break;
      }
      lines.push(line.slice(0, Math.max(0, budget)));
      budget -= line.length;
      lineLocations.push(block.at);
      if (budget < 0) {
        truncated = true;
        break;
      }
    }
  }
  if (truncated)
    notes.push(
      `正文超过单份文档 ${maxChars.toLocaleString()} 字符上限，其余内容这次没有读；下面的内容不完整。`,
    );
  return {
    status: "ok",
    format,
    title: meta.title,
    titleAt: meta.titleAt,
    blocks,
    text: lines.join("\n"),
    lineLocations,
    truncated,
    notes,
  };
}

// ---------------------------------------------------------------------------
// PDF — pdf.js legacy build (Mozilla). Loaded lazily and untyped here: we use
// only getDocument/getPage/getTextContent/getMetadata, and the legacy CJS
// build is what runs in the Electron main process.
// ---------------------------------------------------------------------------

type PdfItem = { str?: string; hasEOL?: boolean };
type PdfPage = {
  getTextContent: () => Promise<{ items: PdfItem[] }>;
  cleanup: () => void;
};
type PdfDoc = {
  numPages: number;
  getPage: (n: number) => Promise<PdfPage>;
  getMetadata: () => Promise<{ info?: { Title?: string } }>;
  destroy: () => Promise<void>;
};
type PdfjsLike = {
  getDocument: (src: unknown) => { promise: Promise<PdfDoc> };
};

function loadPdfjs(): PdfjsLike {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require("pdfjs-dist/legacy/build/pdf.js");
}

async function extractPdf(
  bytes: Buffer,
  options: ExtractOptions,
): Promise<DocumentExtraction> {
  const maxPages = options.maxPages ?? MAX_PDF_PAGES;
  const maxChars = options.maxChars ?? MAX_DOC_CHARS;
  const pdfjs = loadPdfjs();
  let doc: PdfDoc;
  try {
    doc = await pdfjs.getDocument({
      data: new Uint8Array(bytes),
      isEvalSupported: false,
      disableFontFace: true,
      useSystemFonts: false,
      verbosity: 0,
    }).promise;
  } catch (e) {
    if ((e as { name?: string } | null)?.name === "PasswordException")
      return unreadable("pdf", "这个 PDF 已加密，无法读取正文。");
    return unreadable("pdf", "这个 PDF 无法解析，文件可能损坏。");
  }
  try {
    const notes: string[] = [];
    if (doc.numPages > maxPages)
      notes.push(
        `这份 PDF 有 ${doc.numPages} 页，超过单次 ${maxPages} 页上限，只读了前 ${maxPages} 页。`,
      );
    const blocks: { text: string; at: string }[] = [];
    let pagesWithText = 0;
    for (let p = 1; p <= Math.min(doc.numPages, maxPages); p++) {
      const page = await doc.getPage(p);
      try {
        const content = await page.getTextContent();
        let text = "";
        for (const item of content.items) {
          if (typeof item.str !== "string") continue;
          text += item.str;
          if (item.hasEOL) text += "\n";
        }
        text = text
          .replace(/[ \t]+\n/g, "\n")
          .replace(/\n{3,}/g, "\n\n")
          .trim();
        if (text) {
          pagesWithText++;
          blocks.push({ text, at: `第 ${p} 页` });
        }
      } finally {
        page.cleanup();
      }
    }
    if (!pagesWithText)
      return unreadable(
        "pdf",
        "这个 PDF 读不出文字层——很可能是扫描版或纯图片版；提取图片里的文字（OCR）目前不在能力范围内，所以不能假装读过。",
      );
    let title: string | undefined;
    let titleAt: string | undefined;
    try {
      const raw = (await doc.getMetadata()).info?.Title?.trim();
      if (raw && raw.length >= 2 && raw.length <= 300 && !/\.pdf$/i.test(raw)) {
        title = raw;
        titleAt = "文档属性";
      }
    } catch {
      /* metadata is optional */
    }
    return assemble(
      "pdf",
      blocks,
      { title, titleAt },
      notes,
      maxChars,
      doc.numPages > maxPages,
    );
  } catch {
    return unreadable("pdf", "这个 PDF 的正文无法安全提取。");
  } finally {
    try {
      await doc.destroy();
    } catch {
      /* destruction is best-effort */
    }
  }
}

// ---------------------------------------------------------------------------
// PPTX — a zip of XML. Read in memory with JSZip; entries are never written
// to disk, so a malicious entry name cannot become a path. Text comes from
// <a:t> runs inside shapes/graphic frames, in document order; the title is
// the slide's title placeholder when present. Speaker notes are extracted as
// raw text labeled 备注 — no interpretation (P0.6 §6).
// ---------------------------------------------------------------------------

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h: string) =>
      String.fromCodePoint(parseInt(h, 16)),
    )
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Paragraph texts (<a:p>) of one shape/frame block, runs joined per paragraph. */
function shapeParagraphs(block: string): string[] {
  const paragraphs: string[] = [];
  for (const match of block.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)) {
    const runs = [...match[1].matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g)].map(
      (r) => decodeXmlEntities(r[1]),
    );
    const text = runs.join("").replace(/\s+/g, " ").trim();
    if (text) paragraphs.push(text);
  }
  return paragraphs;
}

function isTitleShape(block: string): boolean {
  return /<p:ph\b[^>]*type="(?:title|ctrTitle)"/.test(block);
}

async function extractPptx(
  bytes: Buffer,
  options: ExtractOptions,
): Promise<DocumentExtraction> {
  const maxSlides = options.maxSlides ?? MAX_PPTX_SLIDES;
  const maxChars = options.maxChars ?? MAX_DOC_CHARS;
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    return unreadable("pptx", "这个文件打不开——不是有效的 PPTX（可能损坏或只是改了扩展名）。");
  }
  const slideNumbers: number[] = [];
  zip.folder("ppt")?.folder("slides")?.forEach((relativePath, file) => {
    const m = /^slide(\d+)\.xml$/.exec(relativePath);
    if (file && m) slideNumbers.push(Number(m[1]));
  });
  if (!slideNumbers.length)
    return unreadable("pptx", "这个 PPTX 里没有幻灯片内容可以读取。");
  slideNumbers.sort((a, b) => a - b);
  const notes: string[] = [];
  if (slideNumbers.length > maxSlides)
    notes.push(
      `这份 PPTX 有 ${slideNumbers.length} 页幻灯片，超过单次 ${maxSlides} 页上限，只读了前 ${maxSlides} 页。`,
    );
  const blocks: { text: string; at: string }[] = [];
  let slidesWithText = 0;
  const slideXml = async (n: number): Promise<string | null> => {
    const file = zip.file(`ppt/slides/slide${n}.xml`);
    return file ? file.async("string") : null;
  };
  const notesXml = async (n: number): Promise<string | null> => {
    const file = zip.file(`ppt/notesSlides/notesSlide${n}.xml`);
    return file ? file.async("string") : null;
  };
  for (const n of slideNumbers.slice(0, maxSlides)) {
    const xml = await slideXml(n);
    if (xml === null) continue;
    // Shapes and graphic frames (tables/charts carry <a:t> too), in order.
    const frameBlocks =
      xml.match(/<(?:p:sp|p:graphicFrame)\b[\s\S]*?<\/(?:p:sp|p:graphicFrame)>/g) ??
      [];
    const title = frameBlocks.find((b) => isTitleShape(b));
    const lines: string[] = [];
    if (title) {
      const heading = shapeParagraphs(title).join(" ");
      if (heading) lines.push(`标题：${heading}`);
    }
    const seen = new Set<string>();
    for (const block of frameBlocks) {
      if (isTitleShape(block)) continue;
      for (const paragraph of shapeParagraphs(block)) {
        // AlternateContent Choice/Fallback duplicates the same text.
        if (seen.has(paragraph)) continue;
        seen.add(paragraph);
        lines.push(paragraph);
      }
    }
    const noteText = await notesXml(n);
    if (noteText !== null) {
      // notesSlide XML embeds the slide-number placeholder; drop pure digits.
      const meaningful = shapeParagraphs(noteText).filter((l) => !/^\d+$/.test(l));
      if (meaningful.length) lines.push(`备注：${meaningful.join(" ")}`);
    }
    if (lines.length) {
      slidesWithText++;
      blocks.push({ text: lines.join("\n"), at: `Slide ${n}` });
    }
  }
  if (!slidesWithText)
    return unreadable(
      "pptx",
      "这份 PPTX 的幻灯片里没有可提取的文字（内容可能全在图片里）；图片里的文字目前读不了。",
    );
  const first = blocks[0]?.text.match(/^标题：(.+)$/m)?.[1];
  return assemble(
    "pptx",
    blocks,
    { title: first, titleAt: blocks[0]?.at },
    notes,
    maxChars,
    slideNumbers.length > maxSlides,
  );
}

// ---------------------------------------------------------------------------
// DOCX — mammoth (mature semantic extractor). We consume its constrained
// HTML output and flatten it to blocks: headings (h1-h6), paragraphs and
// basic tables, each with a paragraph-number provenance. Layout is not
// reproduced — the goal is semantic evidence (P0.6 §7).
// ---------------------------------------------------------------------------

type MammothLike = {
  convertToHtml: (input: { buffer: Buffer }) => Promise<{ value: string }>;
};

function htmlToText(fragment: string): string {
  return decodeXmlEntities(
    fragment
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

async function extractDocx(
  bytes: Buffer,
  options: ExtractOptions,
): Promise<DocumentExtraction> {
  const maxChars = options.maxChars ?? MAX_DOC_CHARS;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mammoth = require("mammoth") as MammothLike;
  let html: string;
  try {
    html = (await mammoth.convertToHtml({ buffer: bytes })).value;
  } catch {
    return unreadable("docx", "这个文件打不开——不是有效的 DOCX（可能损坏或只是改了扩展名）。");
  }
  const blockRegex =
    /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>|<p\b[^>]*>([\s\S]*?)<\/p>|<table\b[^>]*>([\s\S]*?)<\/table>/g;
  const blocks: { text: string; at: string }[] = [];
  let title: string | undefined;
  let titleAt: string | undefined;
  let paragraphNumber = 0;
  let anyText = false;
  for (const match of html.matchAll(blockRegex)) {
    const headingLevel = match[1];
    const headingText = match[2];
    const paraText = match[3];
    const tableHtml = match[4];
    paragraphNumber++;
    if (headingLevel) {
      const text = htmlToText(headingText);
      if (!text) continue;
      if (!title) {
        title = text;
        titleAt = `第 ${paragraphNumber} 段`;
      }
      blocks.push({
        text: `${"#".repeat(Number(headingLevel))} ${text}`,
        at: `第 ${paragraphNumber} 段`,
      });
      anyText = true;
    } else if (paraText !== undefined) {
      const text = htmlToText(paraText);
      if (!text) continue;
      blocks.push({ text, at: `第 ${paragraphNumber} 段` });
      anyText = true;
    } else if (tableHtml !== undefined) {
      const lines: string[] = [];
      for (const row of tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)) {
        const cells = [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/g)]
          .map((c) => htmlToText(c[1]))
          .filter(Boolean);
        if (cells.length) lines.push(cells.join(" | "));
      }
      if (lines.length) {
        blocks.push({ text: lines.join("\n"), at: `第 ${paragraphNumber} 段` });
        anyText = true;
      }
    }
  }
  if (!anyText)
    return unreadable(
      "docx",
      "这个 DOCX 里没有可提取的文字（可能只有图片或文本框内容）；这部分目前读不了。",
    );
  return assemble("docx", blocks, { title, titleAt }, [], maxChars, false);
}

// ---------------------------------------------------------------------------

const FORMATS: Record<string, DocFormat> = {
  ".pdf": "pdf",
  ".pptx": "pptx",
  ".docx": "docx",
};

export function documentFormat(name: string): DocFormat | null {
  const dot = name.lastIndexOf(".");
  if (dot < 0) return null;
  return FORMATS[name.slice(dot).toLowerCase()] ?? null;
}

export async function extractDocument(
  bytes: Buffer,
  format: DocFormat,
  options: ExtractOptions = {},
): Promise<DocumentExtraction> {
  if (format === "pdf") return extractPdf(bytes, options);
  if (format === "pptx") return extractPptx(bytes, options);
  return extractDocx(bytes, options);
}
