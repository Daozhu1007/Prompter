import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runLlmOperationStream } from "@/lib/llm/streaming";
import { readPhysicalRequests } from "@/lib/llm/trace";
import type { LlmConfig } from "@/lib/schemas";
import type { LlmConfig as Config } from "@/lib/types";

/**
 * §LIVE manual restart-policy validation — SKIPPED unless PROMPTER_LIVE_LLM=1.
 * Never runs in CI (the deterministic suites carry the no-mystery-restart
 * invariants without any endpoint dependency).
 *
 * Runs the REAL streaming engine against the user's currently configured
 * model (read non-interactively from the desktop app's stored config; the
 * key is used in-memory only and never printed or logged). With the trace
 * enabled it answers: "for one logical operation, how many physical upstream
 * requests happened, and why?"
 *
 *   PROMPTER_LIVE_LLM=1 PROMPTER_LLM_TRACE=1 npx vitest run tests/llm-live-restart-policy.test.ts
 */

const LIVE = process.env.PROMPTER_LIVE_LLM === "1";
const IDEA = "我想优化我的舞萌查分软件";

interface StoredConfig {
  provider: Config["provider"];
  model: string;
  baseURL: string;
  apiKey: string;
}

function loadStoredConfig(): LlmConfig | null {
  const path = ".live-config.tmp.json";
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as StoredConfig;
    if (!parsed.provider || !parsed.model) return null;
    return parsed as LlmConfig;
  } catch {
    return null;
  }
}

describe.skipIf(!LIVE)("live restart-policy validation (manual)", () => {
  it("one logical operation produces a fully attributable physical-request trail", { timeout: 120_000 }, async () => {
    const config = loadStoredConfig();
    expect(config, "no stored config found next to the test").toBeTruthy();

    const reasoning: string[] = [];
    const statuses: string[] = [];
    const startedAt = Date.now();
    let outcome: "delivered" | "failed" = "delivered";
    let failure: unknown = null;
    try {
      await runLlmOperationStream(
        "analyzeIdea",
        { idea: IDEA },
        config as LlmConfig,
        undefined,
        {
          onReasoning: (delta) => reasoning.push(delta),
          onStatus: (message) => statuses.push(message),
          logicalId: "live-restart-policy:1:analyzing:1",
        },
      );
    } catch (error) {
      outcome = "failed";
      failure = error;
    }
    const elapsed = Date.now() - startedAt;
    console.log(
      `[live] analyzeIdea via ${config!.provider}/${config!.model}: ${outcome} in ${elapsed}ms, ` +
        `reasoningDeltas=${reasoning.length}, statuses=${JSON.stringify(statuses)}`,
    );

    if (outcome === "delivered") {
      // The model answered: one logical operation, and the trace above must
      // show exactly the physical requests Prompter owns (no hidden retries).
      expect(reasoning.length).toBeGreaterThan(0);
      return;
    }
    // The configured endpoint was unreachable (the recorded relay is down):
    // the pre-output retry policy must produce EXACTLY two physical requests
    // (one owned retry) and surface the provider's own failure — never an
    // SDK RetryError wrapping hidden attempts, never a silent restart.
    const physical = readPhysicalRequests(failure);
    console.log(`[live] surfaced failure: ${failure instanceof Error ? failure.message : String(failure)} (physical requests: ${physical})`);
    expect(physical).toBe(2);
    expect((failure as Error).name).not.toBe("RetryError");
    expect(statuses.length).toBe(0);
  });
});
