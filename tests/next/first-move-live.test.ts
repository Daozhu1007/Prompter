import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { resolveDefaultIntelligence } from "../../src/next/defaults";
import {
  FIRST_MOVE_BANK,
  runBank,
  type BankCase,
} from "./first-move-bank";

/**
 * §27 First-Move bank against the REAL default-intelligence provider.
 * Skipped unless PROMPTER_LIVE_LLM=1 and a stored config resolves from the
 * repository root (.live-config.tmp.json or PROMPTER_NEXT_LLM_CONFIG) —
 * same contract as the other gated live tests; never runs in CI.
 *
 *   PROMPTER_LIVE_LLM=1 npx vitest run tests/next/first-move-live.test.ts
 *
 * The §28 blind set lives in tests/next/fixtures/first-move-blind.json and
 * is only evaluated when present; it must be authored AFTER the First-Move
 * implementation is frozen and never tuned against.
 */
const LIVE = process.env.PROMPTER_LIVE_LLM === "1";
const ROOT = process.cwd();
const resolved = await resolveDefaultIntelligence(null, { root: ROOT });
const available =
  LIVE &&
  resolved.status === "ready" &&
  resolved.config.provider !== "mock";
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
});

it.runIf(available)(`bank: ${FIRST_MOVE_BANK.length} fresh-session inputs get a real first move`, { timeout: 900_000 }, async () => {
  const records = await runBank(FIRST_MOVE_BANK, "bank", ROOT);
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
    const records = await runBank(blindCases, "blind", ROOT);
    for (const record of records) {
      expect(
        record.violations.length
          ? `${record.input}: ${record.violations.join(", ")}`
          : "",
      ).toBe("");
    }
  },
);
