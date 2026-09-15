import { describe, expect, it } from "vitest";
import {
  MAX_DOC_CHARS,
  documentFormat,
  extractDocument,
} from "../../src/next/documents";
import { sensitiveText } from "../../src/next/inspection";
import {
  SENSITIVE_MARKER,
  docx,
  malformedDocx,
  malformedPdf,
  malformedPptx,
  pptx,
  scannedPdf,
  sensitiveDocx,
  textPdf,
} from "./fixtures/doc-fixtures.mjs";

// P0.6 §4-§10: text-based PDF/PPTX/DOCX produce provenance-tagged text;
// scanned/encrypted/malformed documents stay honestly unreadable; bounds are
// explicit. All fixtures are synthetic (§33) — no Owner material.

describe("document format detection", () => {
  it("maps extensions to formats and rejects others", () => {
    expect(documentFormat("Quiz Review.pdf")).toBe("pdf");
    expect(documentFormat("Unit 3.PPTX")).toBe("pptx");
    expect(documentFormat("syllabus.docx")).toBe("docx");
    expect(documentFormat("photo.png")).toBeNull();
    expect(documentFormat("archive.zip")).toBeNull();
    expect(documentFormat("noext")).toBeNull();
  });
});

describe("PDF extraction", () => {
  it("extracts text with per-page provenance", async () => {
    const pdf = textPdf({
      title: "Quiz Review",
      pages: [
        ["Chapter 1: Supply and demand", "The market curve shifts when costs change."],
        ["Chapter 2: Elasticity", "Elastic demand reacts strongly to price."],
      ],
    });
    const result = await extractDocument(pdf, "pdf");
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.blocks).toHaveLength(2);
    expect(result.blocks[0].at).toBe("第 1 页");
    expect(result.blocks[1].at).toBe("第 2 页");
    expect(result.text).toContain("Supply and demand");
    expect(result.text).toContain("Elasticity");
    const lines = result.text.split("\n");
    const elasticLine = lines.findIndex((l) => l.includes("Elasticity"));
    expect(result.lineLocations[elasticLine]).toBe("第 2 页");
    expect(result.truncated).toBe(false);
  });

  it("reports scanned/image-only PDFs as unreadable instead of inventing text", async () => {
    const result = await extractDocument(scannedPdf(2), "pdf");
    expect(result.status).toBe("unreadable");
    if (result.status !== "unreadable") return;
    expect(result.reason).toMatch(/扫描|图片/);
    expect(result.reason).toMatch(/OCR/);
  });

  it("reports malformed PDFs as unreadable", async () => {
    const result = await extractDocument(malformedPdf(), "pdf");
    expect(result.status).toBe("unreadable");
  });

  it("honors page bounds and says so", async () => {
    const pdf = textPdf({
      title: "Long",
      pages: [["page one"], ["page two"], ["page three"]],
    });
    const result = await extractDocument(pdf, "pdf", { maxPages: 2 });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.blocks).toHaveLength(2);
    expect(result.truncated).toBe(true);
    expect(result.notes.join(" ")).toMatch(/3 页/);
  });

  it("honors the character budget and says so", async () => {
    const pdf = textPdf({
      title: "Long",
      pages: [["x".repeat(500)]],
    });
    const result = await extractDocument(pdf, "pdf", { maxChars: 100 });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.truncated).toBe(true);
    expect(result.notes.join(" ")).toContain("上限");
  });
});

describe("PPTX extraction", () => {
  it("extracts slide titles, body text and notes with slide provenance", async () => {
    const ppt = await pptx({
      slides: [
        {
          title: "CPS3440 Week 3",
          body: ["Agenda", "Recursion basics", "Quiz scope: chapters 1-3"],
        },
        {
          title: "Recursion",
          body: ["Base case first", "Then the recursive step"],
          notes: "Emphasize the base case; students always forget it.",
        },
        { title: "Summary & next steps", body: ["Homework due Friday"] },
      ],
    });
    const result = await extractDocument(ppt, "pptx");
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.blocks).toHaveLength(3);
    expect(result.blocks[0].at).toBe("Slide 1");
    expect(result.blocks[0].text).toContain("标题：CPS3440 Week 3");
    expect(result.blocks[0].text).toContain("Quiz scope: chapters 1-3");
    expect(result.blocks[1].at).toBe("Slide 2");
    expect(result.blocks[1].text).toMatch(/备注：Emphasize the base case/);
    expect(result.blocks[2].text).toContain("Summary & next steps");
    const title = result.title;
    expect(title).toBe("CPS3440 Week 3");
  });

  it("reports malformed PPTX as unreadable", async () => {
    const result = await extractDocument(await malformedPptx(), "pptx");
    expect(result.status).toBe("unreadable");
  });
});

describe("DOCX extraction", () => {
  it("extracts headings, paragraphs and tables with paragraph provenance", async () => {
    const file = await docx({
      blocks: [
        { type: "heading", level: 1, text: "Course Syllabus" },
        { type: "p", text: "Week 1: introduction and setup." },
        {
          type: "table",
          rows: [
            ["Week", "Topic"],
            ["2", "Sorting"],
          ],
        },
        { type: "p", text: "Final quiz covers all weeks." },
      ],
    });
    const result = await extractDocument(file, "docx");
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.title).toBe("Course Syllabus");
    expect(result.titleAt).toMatch(/第 1 段/);
    expect(result.text).toContain("Week 1: introduction and setup.");
    expect(result.text).toContain("Week | Topic");
    expect(result.text).toContain("Final quiz covers all weeks.");
    const lines = result.text.split("\n");
    const tableLine = lines.findIndex((l) => l.includes("Week | Topic"));
    expect(result.lineLocations[tableLine]).toMatch(/第 \d+ 段/);
    // heading is rendered as markdown so downstream title detection still works
    expect(result.text).toContain("# Course Syllabus");
  });

  it("reports malformed DOCX as unreadable", async () => {
    const result = await extractDocument(await malformedDocx(), "docx");
    expect(result.status).toBe("unreadable");
  });
});

describe("sensitivity gate applies to extracted text", () => {
  it("extracted docx text carrying a credential trips the local gate", async () => {
    const file = await sensitiveDocx();
    const result = await extractDocument(file, "docx");
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(sensitiveText(result.text)).toBe(true);
    expect(result.text).toContain(SENSITIVE_MARKER);
  });
});

describe("default bounds are exported and practical", () => {
  it("uses the documented caps", () => {
    expect(MAX_DOC_CHARS).toBe(200_000);
  });
});
