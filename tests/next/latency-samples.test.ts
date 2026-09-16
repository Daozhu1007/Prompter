import { it } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import { decide } from "../../src/next/assistant";
import { resolveConnection } from "../../src/next/connection";
import { extractDocument } from "../../src/next/documents";
import { probeExecutable } from "../../src/next/system-probe";
import {
  docx,
  pptx,
  textPdf,
} from "./fixtures/doc-fixtures.mjs";

/**
 * P0.6 §31 latency samples: one real-model First-Move call, local document
 * extraction (PDF/PPTX/DOCX, no model), and the FFmpeg system probe.
 * Gated — never runs in CI:
 *
 *   PROMPTER_LATENCY=1 npx vitest run tests/next/latency-samples.test.ts
 *
 * P0.6.1 §15: the harness loads the eval config explicitly
 * (PROMPTER_LIVE_LLM_CONFIG path, else the repo's gitignored
 * `.live-config.tmp.json`) — the product runtime never discovers it.
 */
it.runIf(process.env.PROMPTER_LATENCY === "1")(
  "records latency samples",
  { timeout: 120_000 },
  async () => {
    const root = process.cwd();
    const outDir = path.join(root, ".p0-local", "latency");
    await fs.mkdir(outDir, { recursive: true });
    const samples: Record<string, unknown> = {};

    // 1. First-move real model call (explicit harness-loaded connection).
    const configPath =
      process.env.PROMPTER_LIVE_LLM_CONFIG?.trim() ||
      path.join(root, ".live-config.tmp.json");
    const raw = JSON.parse(await fs.readFile(configPath, "utf8"));
    // Harness-side adaptation: eval config predates the `enabled` flag.
    const settings = { ...raw, enabled: true };
    const resolved = resolveConnection(settings);
    if (resolved.status !== "ready")
      throw new Error("latency harness needs a valid explicit eval config");
    const t0 = Date.now();
    const decision = await decide(
      {
        input: "我明天有个傻逼quiz，我想速通复习。",
        goal: "",
        hasMaterial: false,
        hasInspection: false,
      },
      settings,
    );
    samples.firstMoveMs = Date.now() - t0;
    samples.firstMoveStatus = decision.status;
    samples.firstMoveKind = decision.status === "ok" ? decision.move.move : "-";

    // 2. Local extraction (no model involved).
    const pdf = textPdf({
      title: "Latency sample",
      pages: [
        ["Supply and demand", "Must review chapters 1-2"],
        ["Elasticity"],
      ],
    });
    let t = Date.now();
    const r1 = await extractDocument(pdf, "pdf");
    samples.pdfExtractMs = Date.now() - t;
    samples.pdfOk = r1.status;
    // pdfjs first-load (lazy require) is a one-time cost; measure it apart.
    t = Date.now();
    const r1b = await extractDocument(pdf, "pdf");
    samples.pdfExtractWarmMs = Date.now() - t;
    samples.pdfWarmOk = r1b.status;

    const px = await pptx({
      slides: [
        { title: "Unit 3", body: ["Agenda", "Perfect competition"] },
        { title: "Elasticity", body: ["Homework due Friday"] },
        { title: "Summary", body: ["Read chapters 1-3"] },
      ],
    });
    t = Date.now();
    const r2 = await extractDocument(px, "pptx");
    samples.pptxExtractMs = Date.now() - t;
    samples.pptxOk = r2.status;

    const dx = await docx({
      blocks: [
        { type: "heading", level: 1, text: "Syllabus" },
        { type: "p", text: "Weekly quizzes cover recent chapters." },
        { type: "table", rows: [["Week", "Topic"], ["3", "Markets"]] },
      ],
    });
    t = Date.now();
    const r3 = await extractDocument(dx, "docx");
    samples.docxExtractMs = Date.now() - t;
    samples.docxOk = r3.status;

    // 3. FFmpeg probe (presence + version attempt), deterministic, no model.
    t = Date.now();
    const probe = await probeExecutable("ffmpeg");
    samples.ffmpegProbeMs = Date.now() - t;
    samples.ffmpegProbe = {
      status: probe.status,
      versionStatus: probe.status === "found" ? probe.versionStatus : undefined,
      internalMs: probe.ms,
    };

    samples.at = new Date().toISOString();
    const file = path.join(outDir, `latency-${Date.now()}.json`);
    await fs.writeFile(file, JSON.stringify(samples, null, 2));
    console.log(JSON.stringify(samples, null, 2));
    console.log("saved:", file);
  },
);
