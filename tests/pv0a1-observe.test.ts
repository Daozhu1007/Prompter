/**
 * PV-0A.1 §6 observability check (eval-only): ONE raw streaming request that
 * replays the case's REAL analyzeIdea prompt at the preregistered diagnostic
 * budget. Transport observability only — the output is never scored
 * semantically. Skipped unless PROMPTER_PV0A1_LIVE=1 and PV0A1_OBSERVE_CASE
 * is set (F or R); the budget comes from PV0A1_OUTPUT_BUDGET (preregistered
 * 32768). Result JSON is written to D:/Code/PV0A/runs/a1-observe-check-<case>.json.
 *
 *   PROMPTER_PV0A1_LIVE=1 PV0A1_OBSERVE_CASE=F PV0A1_OUTPUT_BUDGET=32768 \
 *     npx vitest run tests/pv0a1-observe.test.ts
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { systemPromptFor, buildOperationPrompt } from "@/lib/llm/operations";
import { analyzeIdeaPayloadSchema, type LlmConfig } from "@/lib/schemas";
import { CASE_F, CASE_R } from "./pv0a-live-cases";

const LIVE = process.env.PROMPTER_PV0A1_LIVE === "1";
const CASE = process.env.PV0A1_OBSERVE_CASE ?? "";
const BUDGET = Number(process.env.PV0A1_OUTPUT_BUDGET ?? "");
const CONFIG_PATH = path.resolve(__dirname, "..", ".live-config.tmp.json");

describe("PV-0A.1 §6 observability check", () => {
  it(`raw analyzeIdea replay at preregistered budget (case ${CASE || "unset"})`, { timeout: 1_800_000 }, async () => {
    if (!LIVE || !CASE) return expect(LIVE && CASE).toBeFalsy();
    if (!BUDGET) throw new Error("PV0A1_OUTPUT_BUDGET required");
    const raw = JSON.parse(readFileSync(CONFIG_PATH, "utf8")) as LlmConfig & { apiKey: string };
    const { apiKey, ...cfg } = raw;
    const pvCase = CASE === "F" ? CASE_F : CASE_R;
    const manifestNote =
      "\n\n[工作目录中已有的材料（执行 agent 可直接读取；这是材料说明，不是额外需求）]\n" +
      pvCase.sources.map((src) => `- ${src.label}：${src.note}`).join("\n");
    const payload = analyzeIdeaPayloadSchema.parse({ idea: pvCase.idea + manifestNote });
    const system = systemPromptFor("analyzeIdea");
    const user = buildOperationPrompt("analyzeIdea", payload);

    const t0 = Date.now();
    const r = await fetch(cfg.baseURL + "/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: BUDGET,
        stream: true,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
    });
    expect(r.status).toBe(200);
    let content = "";
    let reasoning = "";
    let finish: string | null = null;
    if (!r.body) throw new Error("Expected a streaming response body");
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop()!;
      for (const line of lines) {
        const s = line.trim();
        if (!s.startsWith("data:")) continue;
        const data = s.slice(5).trim();
        if (data === "[DONE]") continue;
        try {
          const j = JSON.parse(data);
          if (j.choices?.[0]?.finish_reason) finish = j.choices[0].finish_reason;
          const d = j.choices?.[0]?.delta;
          if (d?.reasoning_content) reasoning += d.reasoning_content;
          if (d?.content) content += d.content;
        } catch {
          /* ignore malformed SSE fragments */
        }
      }
    }
    let parse = "no-json";
    try {
      const m = content.match(/\{[\s\S]*\}/);
      JSON.parse(m ? m[0] : content);
      parse = "OK";
    } catch {
      /* recorded as-is */
    }
    const rec = {
      caseId: CASE,
      model: cfg.model,
      budget: BUDGET,
      elapsedMs: Date.now() - t0,
      reasoningChars: reasoning.length,
      contentChars: content.length,
      finish,
      parse,
      reasoningTail: reasoning.slice(-400),
      contentHead: content.slice(0, 300),
    };
    writeFileSync(
      `D:/Code/PV0A/runs/a1-observe-check-${CASE}.json`,
      JSON.stringify(rec, null, 2),
      "utf8",
    );
    console.log(
      `[observe ${CASE}]`,
      JSON.stringify({
        budget: rec.budget,
        elapsedMs: rec.elapsedMs,
        reasoningChars: rec.reasoningChars,
        contentChars: rec.contentChars,
        finish: rec.finish,
        parse: rec.parse,
      }),
    );
  });
});
