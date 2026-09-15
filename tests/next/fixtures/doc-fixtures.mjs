import JSZip from "jszip";

/**
 * P0.6 §33 synthetic, non-sensitive document fixtures — generated in code so
 * no binary blobs live in the repository and every fixture is reproducible.
 * Nothing here derives from Owner material; all sample text is invented.
 */

const enc = (s) => Buffer.from(s, "latin1");

// ---------------------------------------------------------------------------
// Minimal but valid PDF (uncompressed, Helvetica, WinAnsi) — enough structure
// for pdf.js text extraction with real page objects and an xref table.
// ---------------------------------------------------------------------------

const pdfEscape = (s) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

export function textPdf({ title, pages }) {
  // pages: string[][] — each inner array is the text lines of one page.
  // Real PDFs wrap text within the page width; a single Tj run that runs past
  // the MediaBox is clipped by pdf.js, so wrap long lines the way real
  // producers (Word/LaTeX) would.
  const wrap = (line, width = 60) => {
    if (line.length <= width) return [line];
    const out = [];
    for (let i = 0; i < line.length; i += width) out.push(line.slice(i, i + width));
    return out;
  };
  const objects = [];
  const pageIds = [];
  const pageCount = pages.length;
  // Object layout: 1 catalog, 2 pages, 3 font, then per page: page + content.
  for (let i = 0; i < pageCount; i++) {
    const pageId = 4 + i * 2;
    pageIds.push(pageId);
  }
  objects[1] = `<< /Type /Catalog /Pages 2 0 R >>`;
  objects[2] = `<< /Type /Pages /Kids [${pageIds
    .map((id) => `${id} 0 R`)
    .join(" ")}] /Count ${pageCount} >>`;
  objects[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`;
  pages.forEach((rawLines, i) => {
    const lines = rawLines.flatMap((l) => wrap(l));
    const pageId = 4 + i * 2;
    const contentId = pageId + 1;
    let stream = `BT /F1 16 Tf 72 720 Td (${pdfEscape(lines[0] ?? "")}) Tj ET\n`;
    if (lines.length > 1) {
      stream += `BT /F1 11 Tf 72 690 Td 16 TL\n`;
      for (const line of lines.slice(1))
        stream += `(${pdfEscape(line)}) Tj T*\n`;
      stream += `ET`;
    }
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ` +
      `/Contents ${contentId} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`;
    objects[contentId] = { stream };
  });
  return assemblePdf(objects);
}

export function scannedPdf(pageCount = 2) {
  // Pages whose content streams draw pixels but contain no text operators.
  const objects = [];
  const pageIds = [];
  for (let i = 0; i < pageCount; i++) pageIds.push(4 + i * 2);
  objects[1] = `<< /Type /Catalog /Pages 2 0 R >>`;
  objects[2] = `<< /Type /Pages /Kids [${pageIds
    .map((id) => `${id} 0 R`)
    .join(" ")}] /Count ${pageCount} >>`;
  objects[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`;
  for (let i = 0; i < pageCount; i++) {
    const pageId = 4 + i * 2;
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ` +
      `/Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] = { stream: `0.9 g 0 0 612 792 re f` };
  }
  return assemblePdf(objects);
}

function assemblePdf(objects) {
  const chunks = [enc("%PDF-1.4\n")];
  const offsets = [0];
  const count = objects.length; // highest object id == length-1 (index 0 unused)
  for (let id = 1; id < count + 1; id++) {
    if (objects[id] === undefined) continue;
    offsets[id] = Buffer.concat(chunks).length;
    const body = objects[id];
    if (typeof body === "string") {
      chunks.push(enc(`${id} 0 obj\n${body}\nendobj\n`));
    } else {
      const bytes = enc(body.stream);
      chunks.push(
        enc(
          `${id} 0 obj\n<< /Length ${bytes.length} >>\nstream\n`,
        ),
      );
      chunks.push(bytes);
      chunks.push(enc("\nendstream\nendobj\n"));
    }
  }
  const xrefOffset = Buffer.concat(chunks).length;
  let xref = `xref\n0 ${count + 1}\n0000000000 65535 f \r\n`;
  for (let id = 1; id <= count; id++) {
    const off = offsets[id] ?? 0;
    xref += `${String(off).padStart(10, "0")} 00000 n \r\n`;
  }
  chunks.push(
    enc(
      `${xref}trailer\n<< /Size ${count + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
    ),
  );
  return Buffer.concat(chunks);
}

// ---------------------------------------------------------------------------
// PPTX — a realistic package (content types, rels, presentation, slides,
// optional notes) with placeholder-driven titles and body shapes.
// ---------------------------------------------------------------------------

const P_NS = `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`;
const A_NS = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"`;

const runs = (text) =>
  `<a:p><a:r><a:t>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</a:t></a:r></a:p>`;

const titleShape = (text) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title 1"/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>` +
  `<p:txBody><a:bodyPr/><a:lstStyle/>${runs(text)}</p:txBody></p:sp>`;

const bodyShape = (paragraphs) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Content 2"/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>` +
  `<p:txBody><a:bodyPr/><a:lstStyle/>${paragraphs
    .map((t) => runs(t))
    .join("")}</p:txBody></p:sp>`;

export async function pptx({ slides }) {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>` +
      slides
        .map(
          (_, i) =>
            `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
        )
        .join("") +
      `</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>` +
      `</Relationships>`,
  );
  zip.file(
    "ppt/presentation.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<p:presentation ${P_NS} ${A_NS}>` +
      `<p:sldIdLst>${slides
        .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`)
        .join("")}</p:sldIdLst></p:presentation>`,
  );
  zip.file(
    "ppt/_rels/presentation.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      slides
        .map(
          (_, i) =>
            `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
        )
        .join("") +
      `</Relationships>`,
  );
  slides.forEach((slide, i) => {
    const shapes = [titleShape(slide.title)];
    if (slide.body?.length) shapes.push(bodyShape(slide.body));
    zip.file(
      `ppt/slides/slide${i + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<p:sld ${P_NS} ${A_NS}><p:cSld><p:spTree><p:nvGrpSpPr/><p:grpSpPr/>` +
        shapes.join("") +
        `</p:spTree></p:cSld></p:sld>`,
    );
    if (slide.notes) {
      zip.file(
        `ppt/notesSlides/notesSlide${i + 1}.xml`,
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<p:notes ${P_NS} ${A_NS}><p:cSld><p:spTree>` +
          `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr>` +
          `<p:txBody><a:bodyPr/><a:lstStyle/>${runs(slide.notes)}</p:txBody></p:sp>` +
          `</p:spTree></p:cSld></p:notes>`,
      );
    }
  });
  return zip.generateAsync({ type: "nodebuffer" });
}

// ---------------------------------------------------------------------------
// DOCX — heading/paragraph/table structure via mammoth's default style map.
// ---------------------------------------------------------------------------

const W_NS = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"`;

const wRun = (text) =>
  `<w:r><w:t xml:space="preserve">${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</w:t></w:r>`;

function docxParagraph(block) {
  if (block.type === "heading")
    return `<w:p><w:pPr><w:pStyle w:val="Heading${block.level ?? 1}"/></w:pPr>${wRun(block.text)}</w:p>`;
  return `<w:p>${wRun(block.text)}</w:p>`;
}

function docxTable(rows) {
  const grid = `<w:tblGrid>${rows[0]
    .map(() => `<w:gridCol w:w="2400"/>`)
    .join("")}</w:tblGrid>`;
  const trs = rows
    .map(
      (row) =>
        `<w:tr>${row
          .map((cell) => `<w:tc><w:tcPr/><w:p>${wRun(cell)}</w:p></w:tc>`)
          .join("")}</w:tr>`,
    )
    .join("");
  return `<w:tbl><w:tblPr/>${grid}${trs}</w:tbl>`;
}

export async function docx({ blocks }) {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
      `</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
      `</Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`,
  );
  const body = blocks
    .map((b) => (b.type === "table" ? docxTable(b.rows) : docxParagraph(b)))
    .join("");
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<w:document ${W_NS}><w:body>${body}<w:sectPr/></w:body></w:document>`,
  );
  return zip.generateAsync({ type: "nodebuffer" });
}

// ---------------------------------------------------------------------------

const SK13 = "sk-abc123def456ghi789jkl012"; // synthetic shape, not a real key

export async function sensitiveDocx() {
  return docx({
    blocks: [
      { type: "heading", level: 1, text: "Deploy notes (internal)" },
      {
        type: "p",
        text: `The staging key is ${SK13}; rotate it after migration.`,
      },
    ],
  });
}

export const SENSITIVE_MARKER = SK13;

export function malformedPdf() {
  return Buffer.from("%PDF-1.4\nthis file ends abruptly, no objects", "latin1");
}

export async function malformedPptx() {
  return Buffer.concat([
    Buffer.from("PK\x03\x04", "latin1"),
    Buffer.from("truncated zip entry data", "latin1"),
  ]);
}

export const malformedDocx = malformedPptx;
