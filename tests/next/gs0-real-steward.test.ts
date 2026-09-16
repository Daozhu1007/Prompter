import { existsSync, readFileSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { resolveConnection } from "../../src/next/connection";
import { GoalStore } from "../../src/next/steward/store";
import { decideSteward } from "../../src/next/steward/steward";
import type { GoalMoveOutcome } from "../../src/next/steward/types";
import type { ProviderSettings } from "../../src/next/types";

/**
 * GS-0 steward judgment against a REAL provider.
 *
 * Skipped unless PROMPTER_GS0_REAL=1 AND the harness itself loads an eval
 * config explicitly (PROMPTER_LIVE_LLM_CONFIG path, else the repo's
 * gitignored `.live-config.tmp.json`, adapted with enabled:true). P0.6.1
 * §15 discipline: the product runtime never discovers configuration; the
 * harness owns this step and the key never leaves it. Never runs in CI.
 *
 *   PROMPTER_GS0_REAL=1 npx vitest run tests/next/gs0-real-steward.test.ts
 *
 * These are judgment probes for the three benchmark shapes of GS-0 §10-§12/§16,
 * not a pass/fail eval bank: the mechanical assertions are the kernel's own
 * invariants (world facts are not asked, an empty workspace does not complete
 * a build goal, a finished worker run does not complete the goal).
 */
const LIVE = process.env.PROMPTER_GS0_REAL === "1";
const ROOT = process.cwd();
const CONFIG_PATH =
  process.env.PROMPTER_LIVE_LLM_CONFIG?.trim() ||
  path.join(ROOT, ".live-config.tmp.json");
const harnessSettings: ProviderSettings | null = (() => {
  if (!LIVE || !existsSync(CONFIG_PATH)) return null;
  try {
    const raw = JSON.parse(readFileSync(CONFIG_PATH, "utf8")) as Record<
      string,
      unknown
    >;
    return { ...raw, enabled: true } as unknown as ProviderSettings;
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

async function stewardRound(
  goal: string,
  outcome: GoalMoveOutcome,
): Promise<{ move: string; response: string; nextStep: string }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "gs0-live-"));
  const store = new GoalStore(dir);
  store.begin(goal);
  const res = await decideSteward(store, harnessSettings!, outcome, {
    newEpisode: true,
    materialAttached: outcome.kind === "inspect_material",
  });
  expect(res.ok).toBe(true);
  if (!res.ok) throw new Error(res.message ?? res.reason);
  console.log(
    `[gs0-real] goal=${goal}\n  move=${res.decision.move}\n  response=${res.decision.response}\n  nextStep=${res.decision.nextStep}\n  unknowns=${JSON.stringify(res.decision.unknowns)}`,
  );
  return {
    move: res.decision.move,
    response: res.decision.response,
    nextStep: res.decision.nextStep,
  };
}

it("live provider resolves to a real model when gated on", async () => {
  if (!LIVE) return;
  expect(available).toBe(true);
});

it.runIf(available)(
  "§11 benchmark B: updating installed software never asks the Owner for its install location",
  { timeout: 180_000 },
  async () => {
    const r = await stewardRound("更新 DeepSeek Harness。", {
      kind: "continuation",
    });
    expect(r.move).not.toBe("ask_human");
    expect(r.response.trim().length).toBeGreaterThan(0);
    expect(r.nextStep.trim().length).toBeGreaterThan(0);
  },
);

it.runIf(available)(
  "§9/§10 benchmark A: an empty workspace does not complete a build-something goal",
  { timeout: 180_000 },
  async () => {
    const r = await stewardRound("帮我做一个舞萌的谱面播放器。", {
      kind: "inspect_material",
      counts: { total: 0, read: 0, sealed: 0, unsupported: 0, deferred: 0 },
      findings: [],
      limitations: [],
    });
    expect(r.move).not.toBe("complete");
    expect(r.nextStep.trim().length).toBeGreaterThan(0);
  },
);

it.runIf(available)(
  "§2/§16: a finished read-only worker audit does not complete 「把这个项目做得更好」",
  { timeout: 180_000 },
  async () => {
    const r = await stewardRound("我想把 FluentMai 做得更好。", {
      kind: "delegation",
      stage: "done",
      outcome: "accepted",
      reviewSummary:
        "项目现状已摸清：核心功能可用，最硬的证据指向发布合规（缺少 LICENSE 与签名配置）与测试安全网两处改进方向。",
      counts: { strong: 4, weak: 2, speculative: 1 },
      missedAreas: ["依赖目录"],
      workerMisunderstood: false,
      error: null,
    });
    expect(r.move).not.toBe("complete");
    expect(r.nextStep.trim().length).toBeGreaterThan(0);
  },
);
