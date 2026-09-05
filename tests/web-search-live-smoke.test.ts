import { describe, expect, it } from "vitest";
import { runWebSearch } from "@/lib/search";
import type { SearchOutcome } from "@/lib/search/types";

/**
 * §13 OPTIONAL manual live smoke test — SKIPPED unless LIVE_SMOKE=1.
 * Never runs in CI (deterministic suite has zero live-endpoint dependency).
 * One tiny request per anonymous endpoint, recording provider, latency,
 * success, and the normalized shape. No load testing, no rate-limit probing.
 *
 *   LIVE_SMOKE=1 npx vitest run tests/web-search-live-smoke.test.ts
 */

const LIVE = process.env.LIVE_SMOKE === "1";
const QUERY = "current frontier AI model releases September 2026";

function summarize(outcome: SearchOutcome): string {
  if (outcome.status === "failed") return `FAILED: ${outcome.reason}`;
  return outcome.evidence
    .slice(0, 3)
    .map((item) => `- ${item.title ?? "(untitled)"} | ${item.url} | ${item.snippet.slice(0, 100)}…`)
    .join("\n");
}

describe.skipIf(!LIVE)("live anonymous MCP endpoints (manual, §13)", () => {
  it("Exa responds with normalized evidence", { timeout: 60_000 }, async () => {
    const started = Date.now();
    const outcome = await runWebSearch({
      queries: [QUERY],
      provider: "exa",
      sessionId: "prompter-live-smoke",
    });
    const ms = Date.now() - started;
    console.log(`[smoke] exa: ${outcome.status} in ${ms}ms`);
    console.log(summarize(outcome));
    expect(outcome.status).toBe("ok");
    if (outcome.status === "ok") {
      expect(outcome.provider).toBe("exa");
      expect(outcome.evidence.length).toBeGreaterThan(0);
      for (const item of outcome.evidence) {
        expect(item.url).toMatch(/^https?:\/\//);
        expect(item.snippet.length).toBeGreaterThan(0);
      }
    }
  });

  it("Parallel responds with normalized evidence", { timeout: 60_000 }, async () => {
    const started = Date.now();
    const outcome = await runWebSearch({
      queries: [QUERY],
      provider: "parallel",
      sessionId: "prompter-live-smoke",
    });
    const ms = Date.now() - started;
    console.log(`[smoke] parallel: ${outcome.status} in ${ms}ms`);
    console.log(summarize(outcome));
    expect(outcome.status).toBe("ok");
    if (outcome.status === "ok") {
      expect(outcome.provider).toBe("parallel");
      expect(outcome.evidence.length).toBeGreaterThan(0);
      for (const item of outcome.evidence) {
        expect(item.url).toMatch(/^https?:\/\//);
        expect(item.snippet.length).toBeGreaterThan(0);
      }
    }
  });
});
