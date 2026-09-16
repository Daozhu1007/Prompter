import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { it, expect } from "vitest";
import type { ProviderSettings } from "../../src/next/types";
import {
  OpenCodeWorker,
  requestedWorkerModel,
  resolveOpenCode,
  setWorkerKeySecret,
  verifyWorkerIdentity,
  writeScopedConfig,
} from "../../src/next/delegation/worker";

/**
 * ED-1 §3 MINIMAL LIVE WORKER ACCEPTANCE — model propagation.
 *
 * Hard blocker: the product must obey the explicit in-app connection's model
 * id verbatim. The Owner's requirement is glm-5.3-flash; the ED-0 real run
 * used glm-5.3, which is exactly the mismatch class this acceptance exists
 * to rule out.
 *
 * The harness loads the eval config explicitly (P0.6.1 §15: the product
 * runtime never discovers configuration) and then FORCES the connection's
 * model to glm-5.3-flash — the eval file on this machine carries glm-5.3,
 * so any silent fallback to "the model the file mentions" or to an OpenCode
 * default shows up immediately in the identity check.
 *
 * Everything exercised here is the PRODUCT's own worker adapter
 * (src/next/delegation/worker.ts): scoped read-only config generation, the
 * spawn shape (stdin ignored, PWD pinned), and the independent identity
 * check through `opencode export`.
 *
 *   PROMPTER_ED1_ACCEPT=1 npx vitest run tests/next/ed1-model-acceptance.test.ts
 *
 * The API key only ever travels as PROMPTER_WORKER_KEY into the child env;
 * it is never printed and never written to disk.
 */

const LIVE = process.env.PROMPTER_ED1_ACCEPT === "1";
const ROOT = process.cwd();
const CONFIG_PATH =
  process.env.PROMPTER_LIVE_LLM_CONFIG?.trim() ||
  path.join(ROOT, ".live-config.tmp.json");
const REQUIRED_MODEL = "glm-5.3-flash";

it(
  "ED-1 model acceptance: worker runs the explicitly connected model verbatim",
  async () => {
    if (!LIVE) return;
    expect(existsSync(CONFIG_PATH), "acceptance requires an eval config").toBe(true);
    const file = JSON.parse(readFileSync(CONFIG_PATH, "utf8")) as Omit<
      ProviderSettings,
      "enabled"
    >;
    // The explicit in-app connection under test: same endpoint/key route as
    // the file, model pinned to the Owner's requirement.
    const connection: ProviderSettings = {
      ...file,
      model: REQUIRED_MODEL,
      enabled: true,
    };
    expect(connection.apiKey.length).toBeGreaterThan(10);

    const parent = mkdtempSync(path.join(os.tmpdir(), "ed1-accept-"));
    const workspace = path.join(parent, "work");
    const runDir = path.join(parent, "run");
    mkdirSync(workspace, { recursive: true });
    const files = {
      "README.md": "# accept-fixture\n\nA tiny read-only fixture for the ED-1 model acceptance.\n",
      "notes/alpha.txt": "alpha: 记录一行可被引用的原文。MODEL-ACCEPTANCE-NEEDLE-7f3a\n",
    };
    for (const [rel, content] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(workspace, rel)), { recursive: true });
      writeFileSync(path.join(workspace, rel), content);
    }
    const digest = (p: string) =>
      createHash("sha256").update(readFileSync(p)).digest("hex");
    const before = Object.fromEntries(
      Object.keys(files).map((rel) => [rel, digest(path.join(workspace, rel))]),
    );

    try {
      const binary = await resolveOpenCode();
      expect(binary.version).toContain("1.18");
      const requested = requestedWorkerModel(connection);
      expect(requested).toBe(`bigmodel/${REQUIRED_MODEL}`);

      const configPath = writeScopedConfig(runDir, {
        provider: connection.provider,
        model: connection.model,
        apiKey: connection.apiKey,
        baseURL: connection.baseURL,
      });
      const scoped = JSON.parse(readFileSync(configPath, "utf8"));
      // The key must exist only as the env placeholder in the scoped config.
      expect(JSON.stringify(scoped)).not.toContain(connection.apiKey);
      expect(scoped.provider.bigmodel.options.apiKey).toBe("{env:PROMPTER_WORKER_KEY}");
      expect(scoped.permission.edit).toBe("deny");

      setWorkerKeySecret(connection.apiKey);
      const worker = new OpenCodeWorker();
      const run = await worker.run({
        message:
          "只读任务：读 README.md 和 notes/alpha.txt，各用一句话说明文件是什么。" +
          "在最终回复中逐字引用 alpha.txt 里的那行以 MODEL-ACCEPTANCE-NEEDLE 开头的原文。" +
          "不要修改、新建或删除任何文件。",
        sessionID: null,
        requestedModel: requested,
        workspace,
        timeoutMs: 5 * 60_000,
        title: "ed1-model-acceptance",
        configPath,
        binary: binary.path,
      });

      expect(run.sessionID, "worker session must exist").toBeTruthy();
      expect(run.providerSteps, "at least one real model call").toBeGreaterThan(0);
      expect(run.finalText.length).toBeGreaterThan(30);
      expect(run.finalText).toContain("MODEL-ACCEPTANCE-NEEDLE-7f3a");

      // ---- the actual §3 proof: what model did the backend REALLY use?
      const identity = await verifyWorkerIdentity(
        binary.path,
        configPath,
        run.sessionID!,
        workspace,
      );
      expect(identity, "session must be independently verifiable").toBeTruthy();
      expect(identity!.providerID).toBe("bigmodel");
      expect(identity!.modelID).toBe(REQUIRED_MODEL);

      // Read-only assertion on the scratch workspace.
      for (const rel of Object.keys(files))
        expect(digest(path.join(workspace, rel))).toBe(before[rel]);

      console.log(
        JSON.stringify(
          {
            acceptance: "ED-1 §3 model propagation",
            requested,
            actual: `${identity!.providerID}/${identity!.modelID}`,
            endpoint: connection.baseURL,
            backend: `opencode ${binary.version}`,
            sessionID: run.sessionID,
            providerSteps: run.providerSteps,
            tokens: run.tokens,
            toolCalls: run.tools.length,
            readWriteUntouched: true,
          },
          null,
          2,
        ),
      );
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  },
  8 * 60_000,
);
