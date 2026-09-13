/**
 * PV-0A.1 condition B* — semantic unblock diagnostic (eval-only,
 * NON-PRODUCTION; preregistered in docs/pv0/PV-0A1-PROTOCOL.md §3).
 *
 * Byte-identical semantics to B0 (same shipped engine, prompts, schemas, Ask
 * Policy, stopClass, proxy user, compiler). The ONLY difference: the shipped
 * STRUCTURED_OUTPUT_TOKEN_BUDGET constant is overridden inside THIS test's
 * module graph via vi.mock, to the preregistered diagnostic budget passed as
 * PV0A1_OUTPUT_BUDGET (32768 per protocol §3.1). Production source is never
 * touched; no other module or process sees this override.
 *
 * Resource allowance: `options.upstreamTimeoutMs = 900000` (shipped caller
 * option, parent addendum-4 mechanism) because one attempt at 4× budget can
 * legitimately stream longer than the shipped 300 s ceiling.
 *
 * Refuses to run live without PV0A1_OUTPUT_BUDGET set (prevents accidental
 * "unblocked" claims). Evidence: D:/Code/PV0A/runs/a1/<caseId>-Bstar/.
 *
 *   PROMPTER_PV0A1_LIVE=1 PV0A1_OUTPUT_BUDGET=32768 \
 *     npx vitest run tests/pv0a1-bstar.test.ts -t "case F"
 */
import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// NON-PRODUCTION override: swap the shipped output-budget constant inside this
// test module graph only. Everything else in the module passes through
// unchanged, so prompts/schemas/repair semantics are byte-identical to B0.
vi.mock("@/lib/llm/operations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/llm/operations")>();
  const raw = process.env.PV0A1_OUTPUT_BUDGET;
  const budget = raw ? Number(raw) : actual.STRUCTURED_OUTPUT_TOKEN_BUDGET;
  return { ...actual, STRUCTURED_OUTPUT_TOKEN_BUDGET: budget };
});

import { STRUCTURED_OUTPUT_TOKEN_BUDGET } from "@/lib/llm/operations";
import type { LlmConfig } from "@/lib/schemas";
import { CASE_F, CASE_R } from "./pv0a-live-cases";
import { runPv0a1Case } from "./pv0a1-driver";

const LIVE = process.env.PROMPTER_PV0A1_LIVE === "1";
const BUDGET = Number(process.env.PV0A1_OUTPUT_BUDGET ?? "");
const CONFIG_PATH = path.resolve(__dirname, "..", ".live-config.tmp.json");
const EVIDENCE_ROOT = "D:/Code/PV0A/runs/a1";
// Preregistered resource allowance (protocol §3.2).
const BSTAR_TIMEOUT_MS = 900_000;

function loadConfig(): LlmConfig {
  if (!existsSync(CONFIG_PATH)) throw new Error(`missing ${CONFIG_PATH}`);
  const raw = JSON.parse(readFileSync(CONFIG_PATH, "utf8")) as LlmConfig;
  return raw;
}

describe("PV-0A.1 B* — semantic unblock diagnostic (non-production)", () => {
  it("override wiring proof (offline): the mocked constant reaches the engine's module", () => {
    if (!process.env.PV0A1_OUTPUT_BUDGET) {
      // Without the env var the mock is a pass-through; nothing to prove.
      expect(BUDGET).toBe(0);
      return;
    }
    // streaming.ts imports STRUCTURED_OUTPUT_TOKEN_BUDGET from the same mocked
    // module instance, so this assertion proves the wire-level override.
    expect(STRUCTURED_OUTPUT_TOKEN_BUDGET).toBe(BUDGET);
    expect(BUDGET).toBeGreaterThan(8192);
  });

  it("mock dry-run validates the B* driver loop offline", { timeout: 120_000 }, async () => {
    const mockConfig: LlmConfig = { provider: "mock", model: "mock", apiKey: "" };
    const summary = await runPv0a1Case(
      { ...CASE_F, caseId: "a1-mock-dryrun" },
      mockConfig,
      {
        condition: "Bstar-mock",
        outputDir: path.join(EVIDENCE_ROOT, "a1-mock-dryrun-Bstar"),
        upstreamTimeoutMs: BSTAR_TIMEOUT_MS,
      },
    );
    expect(summary.finalPhase).toBe("done");
  });

  it("live B* case F — factory pricing backtest, one semantic trajectory", { timeout: 3_600_000 }, async () => {
    if (!LIVE) return expect(LIVE).toBe(false);
    if (!BUDGET) throw new Error("B* requires PV0A1_OUTPUT_BUDGET (preregistered 32768)");
    const summary = await runPv0a1Case(CASE_F, loadConfig(), {
      condition: `Bstar-budget${BUDGET}`,
      outputDir: path.join(EVIDENCE_ROOT, "caseF-Bstar"),
      upstreamTimeoutMs: BSTAR_TIMEOUT_MS,
    });
    console.log("[B*-F]", JSON.stringify(summary));
  });

  it("live B* case R — S1W next-step, one semantic trajectory", { timeout: 3_600_000 }, async () => {
    if (!LIVE) return expect(LIVE).toBe(false);
    if (!BUDGET) throw new Error("B* requires PV0A1_OUTPUT_BUDGET (preregistered 32768)");
    const summary = await runPv0a1Case(CASE_R, loadConfig(), {
      condition: `Bstar-budget${BUDGET}`,
      outputDir: path.join(EVIDENCE_ROOT, "caseR-Bstar"),
      upstreamTimeoutMs: BSTAR_TIMEOUT_MS,
    });
    console.log("[B*-R]", JSON.stringify(summary));
  });
});
