/**
 * PV-0A diagnostic helper (gated): dumps the product's REAL analyzeIdea
 * system+user prompts for the Case F payload to a local file so the raw
 * provider-output diagnostic can replay them byte-for-byte.
 * Skipped unless PROMPTER_PV0A_LIVE=1. No network, no product modification.
 */
import { describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { systemPromptFor, buildOperationPrompt } from "@/lib/llm/operations";
import { analyzeIdeaPayloadSchema } from "@/lib/schemas";
import { CASE_F_IDEA_AND_MANIFEST } from "./pv0a-live-cases";

const LIVE = process.env.PROMPTER_PV0A_LIVE === "1";

describe("PV-0A diagnostic prompt dump", () => {
  it("dumps analyzeIdea prompts for case F", { timeout: 30_000 }, async () => {
    if (!LIVE) return expect(LIVE).toBe(false);
    const payload = analyzeIdeaPayloadSchema.parse({ idea: CASE_F_IDEA_AND_MANIFEST });
    const system = systemPromptFor("analyzeIdea");
    const user = buildOperationPrompt("analyzeIdea", payload);
    writeFileSync(
      "D:/Code/PV0A/runs/prompter/diag-prompt.json",
      JSON.stringify({ system, user }, null, 2),
      "utf8",
    );
    expect(system.length).toBeGreaterThan(1000);
    expect(user.length).toBeGreaterThan(500);
  });
});
