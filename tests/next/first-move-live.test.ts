import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { resolveConnection } from "../../src/next/connection";
import {
  FIRST_MOVE_BANK,
  runBank,
  type BankCase,
} from "./first-move-bank";

/**
 * §27 First-Move bank against a REAL provider.
 * Skipped unless PROMPTER_LIVE_LLM=1 AND the harness itself loads an eval
 * config explicitly — P0.6.1 §15: the product runtime no longer discovers
 * any configuration, so the harness owns this step. Config comes from
 * PROMPTER_LIVE_LLM_CONFIG (a JSON path) or, as before, the repo's
 * gitignored `.live-config.tmp.json`; same contract as the other gated live
 * tests. Never runs in CI. The key never leaves this harness.
 *
 *   PROMPTER_LIVE_LLM=1 npx vitest run tests/next/first-move-live.test.ts
 *
 * The §28 blind set lives in tests/next/fixtures/first-move-blind.json and
 * is only evaluated when present; it must be authored AFTER the First-Move
 * implementation is frozen and never tuned against.
 */
const LIVE = process.env.PROMPTER_LIVE_LLM === "1";
const ROOT = process.cwd();
const CONFIG_PATH =
  process.env.PROMPTER_LIVE_LLM_CONFIG?.trim() ||
  path.join(ROOT, ".live-config.tmp.json");
// Explicit harness-side load: this is the ONLY place the eval config is read.
const harnessSettings = (() => {
  if (!LIVE || !existsSync(CONFIG_PATH)) return null;
  try {
    // The eval-file format predates the explicit `enabled` flag; the harness
    // adapts it to the explicit in-app connection shape.
    return { ...JSON.parse(readFileSync(CONFIG_PATH, "utf8")), enabled: true };
  } catch {
    return null;
  }
})();
const resolved =
  harnessSettings === null
    ? ({ status: "none" } as const)
    : resolveConnection(harnessSettings);
const available =
  resolved.status === "ready" && resolved.config.provider !== "mock";
const BLIND_FILE = path.join(
  ROOT,
  "tests/next/fixtures/first-move-blind.json",
);
const blindCases: BankCase[] = existsSync(BLIND_FILE)
  ? (JSON.parse(readFileSync(BLIND_FILE, "utf8")) as BankCase[])
  : [];

it("live provider resolves to a real model when gated on", async () => {
  if (!LIVE) return;
  expect(available).toBe(true);
  if (resolved.status === "ready")
    expect(resolved.source).toBe("user");
});

it.runIf(available)(`bank: ${FIRST_MOVE_BANK.length} fresh-session inputs get a real first move`, { timeout: 900_000 }, async () => {
  const records = await runBank(FIRST_MOVE_BANK, "bank", ROOT, harnessSettings);
  for (const record of records) {
    expect(
      record.violations.length ? `${record.input}: ${record.violations.join(", ")}` : "",
    ).toBe("");
  }
});

it.runIf(available && blindCases.length > 0)(
  `blind set: ${blindCases.length} post-freeze paraphrases evaluated without prompt changes`,
  { timeout: 900_000 },
  async () => {
    const records = await runBank(blindCases, "blind", ROOT, harnessSettings);
    for (const record of records) {
      expect(
        record.violations.length
          ? `${record.input}: ${record.violations.join(", ")}`
          : "",
      ).toBe("");
    }
  },
);
