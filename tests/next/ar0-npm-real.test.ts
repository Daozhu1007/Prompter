import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import fsSync from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DelegationManager } from "../../src/next/delegation/executive";
import type { ProviderSettings } from "../../src/next/types";

/**
 * AR-0 gated REAL npm-ladder probe (PROMPTER_AR0_NPM_REAL=1).
 *
 * Retires the biggest open assumption of AR-0 (report §5): that the
 * install/build/test probe ladder — not just the offline fake runner —
 * holds against a real npm project, real npm, real network.
 *
 * The REAL executive loop (real contract formation, real OpenCode worker,
 * real executive review) builds a tiny zero-config Node CLI project with a
 * test script and one small devDependency in a product-initialized temp
 * workspace; the product then runs the REAL npm probes. Honesty rule: the
 * assertion is not "probes pass" — it is "probes ran, and the outcome
 * tells the truth about them".
 *
 *   PROMPTER_AR0_NPM_REAL=1 npx vitest run tests/next/ar0-npm-real.test.ts
 *
 * The eval config (PROMPTER_LIVE_LLM_CONFIG or .live-config.tmp.json)
 * supplies ONLY the key + endpoint; the model is pinned to glm-5.3-flash.
 * The key is never printed and never lands in provenance.
 */

const gated = process.env.PROMPTER_AR0_NPM_REAL === "1";
const REQUIRED_MODEL = "glm-5.3-flash";

function loadSettings(): ProviderSettings {
  const configPath =
    process.env.PROMPTER_LIVE_LLM_CONFIG?.trim() ||
    path.join(process.cwd(), ".live-config.tmp.json");
  const raw = JSON.parse(fsSync.readFileSync(configPath, "utf8")) as {
    apiKey?: string;
    baseURL?: string;
  };
  if (!raw.apiKey || raw.apiKey.length < 10)
    throw new Error("eval config has no usable key");
  return {
    enabled: true,
    provider: "openai-compatible",
    model: REQUIRED_MODEL,
    apiKey: raw.apiKey,
    baseURL:
      raw.baseURL || "https://open.bigmodel.cn/api/coding/paas/v4",
  };
}

describe.skipIf(!gated)("AR-0 real npm probe ladder", () => {
  it(
    "a real build goal gets real npm probes, and the outcome tells the truth about them",
    async () => {
      const dir = mkdtempSync(path.join(os.tmpdir(), "ar0-npm-dir-"));
      const ws = mkdtempSync(path.join(os.tmpdir(), "ar0-npm-ws-"));
      const settings = loadSettings();
      const mgr = new DelegationManager({
        delegationDir: dir,
        pickWorkspace: async () => ws,
      });
      const goal =
        "做一个最小的 Node 命令行小工具：package.json（name 随意，加一个 test 脚本）和一个 index.js，再用一个很小的 devDependency 测试断言库写一个测试文件。npm install 和 npm test 都要能通过。零框架、不联网调用、不要建 README。";
      const started = await mgr.start(
        "做一个能通过 npm test 的最小 Node 小工具",
        settings,
        goal,
        "workspace-write",
      );
      const deadline = Date.now() + 22 * 60_000;
      let final = started;
      while (Date.now() < deadline) {
        final = mgr.publicState();
        if (!mgr.isActive()) break;
        await new Promise((r) => setTimeout(r, 2000));
      }
      // The loop must settle honestly, whatever the probes found.
      expect(["done", "failed", "blocked"]).toContain(final.stage);
      expect(final.authority).toBe("workspace-write");
      expect(final.dev?.actualModel).toBe(REQUIRED_MODEL);
      expect(final.modelVerified).toBe(true);

      // Reality: the product ran real probes; every probe result is
      // reflected in the outcome — passing probes may complete, a failing
      // or missing probe must surface as unverified, never as a silent win.
      expect(Array.isArray(final.probes)).toBe(true);
      const allOk =
        final.probes.length > 0 && final.probes.every((p) => p.ok);
      if (allOk) {
        expect(["accepted", "redeployed-once", "asked-human"]).toContain(
          final.outcome,
        );
      } else {
        expect(final.outcome).toBe("unverified");
      }
      // The worker's claims are irrelevant; the files must really be there.
      const entries = readdirSync(ws).filter((n) => n !== ".git");
      if (allOk) {
        expect(entries.length).toBeGreaterThan(0);
        expect(existsSync(path.join(ws, "package.json"))).toBe(true);
      }

      const summary = {
        stage: final.stage,
        outcome: final.outcome,
        probes: final.probes.map((p) => ({
          name: p.name,
          ok: p.ok,
          command: p.command,
          ms: p.durationMs,
          tail: p.outputTail.slice(-120),
        })),
        changes: final.changes?.files ?? [],
        workspaceEntries: entries,
      };
      console.log("AR0-NPM-REAL:", JSON.stringify(summary, null, 1));

      // 恢复 still works against a real npm project (node_modules included).
      if (final.revertAvailable) {
        const after = await mgr.revert();
        expect(after.revertedAt).toBeTruthy();
        const leftovers = readdirSync(ws).filter((n) => n !== ".git");
        expect(leftovers).toEqual([]);
      }
    },
    1_500_000,
  );
});
