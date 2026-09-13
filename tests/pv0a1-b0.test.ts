/**
 * PV-0A.1 condition B0 — frozen product, exactly as shipped (eval-only).
 *
 * NO mocks, NO overrides, NO budget/timeout changes: this file drives the
 * shipped engine with the stored BYOK config and shipped resource contract
 * (STRUCTURED_OUTPUT_TOKEN_BUDGET 8192, 300 s ceiling, shipped internal
 * ladder). ONE logical operation per case (PV-0A.1 brief §3); a
 * reasoning-budget exhaustion is a valid recorded result, not a retry trigger.
 *
 * SKIPPED unless PROMPTER_PV0A1_LIVE=1 and `.live-config.tmp.json` exists.
 * Evidence: D:/Code/PV0A/runs/a1/<caseId>-B0/. Run from repo root:
 *
 *   PROMPTER_PV0A1_LIVE=1 npx vitest run tests/pv0a1-b0.test.ts -t "case F"
 *   PROMPTER_PV0A1_LIVE=1 npx vitest run tests/pv0a1-b0.test.ts -t "case R"
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import type { LlmConfig } from "@/lib/schemas";
import { CASE_F, CASE_R } from "./pv0a-live-cases";
import { runPv0a1Case } from "./pv0a1-driver";

const LIVE = process.env.PROMPTER_PV0A1_LIVE === "1";
const CONFIG_PATH = path.resolve(__dirname, "..", ".live-config.tmp.json");
const EVIDENCE_ROOT = "D:/Code/PV0A/runs/a1";

function loadConfig(): LlmConfig {
  if (!existsSync(CONFIG_PATH)) throw new Error(`missing ${CONFIG_PATH}`);
  const raw = JSON.parse(readFileSync(CONFIG_PATH, "utf8")) as LlmConfig;
  return raw;
}

describe("PV-0A.1 B0 — shipped product reliability (frozen v0.17.0)", () => {
  it("mock dry-run validates the B0 driver loop offline", { timeout: 120_000 }, async () => {
    const mockConfig: LlmConfig = { provider: "mock", model: "mock", apiKey: "" };
    const summary = await runPv0a1Case(
      { ...CASE_F, caseId: "a1-mock-dryrun" },
      mockConfig,
      { condition: "B0-shipped-mock", outputDir: path.join(EVIDENCE_ROOT, "a1-mock-dryrun-B0") },
    );
    expect(summary.finalPhase).toBe("done");
  });

  it("live B0 case F — factory pricing backtest, one bounded attempt", { timeout: 3_600_000 }, async () => {
    if (!LIVE) return expect(LIVE).toBe(false);
    const summary = await runPv0a1Case(CASE_F, loadConfig(), {
      condition: "B0-shipped",
      outputDir: path.join(EVIDENCE_ROOT, "caseF-B0"),
    });
    console.log("[B0-F]", JSON.stringify(summary));
  });

  it("live B0 case R — S1W next-step, one bounded attempt", { timeout: 3_600_000 }, async () => {
    if (!LIVE) return expect(LIVE).toBe(false);
    const summary = await runPv0a1Case(CASE_R, loadConfig(), {
      condition: "B0-shipped",
      outputDir: path.join(EVIDENCE_ROOT, "caseR-B0"),
    });
    console.log("[B0-R]", JSON.stringify(summary));
  });
});
