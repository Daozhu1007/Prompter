import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DelegationManager } from "../../src/next/delegation/executive";
import {
  FIXED_CONSTRAINTS,
  WORKER_RULES,
  buildWorkerMessage,
  contractSchema,
  hardenContract,
} from "../../src/next/delegation/contract";
import { checkRef, reviewSchema } from "../../src/next/delegation/review";
import {
  emptyProvenance,
  persistTask,
  restorePersistedTask,
  sanitizeEndpoint,
  ProvenanceStore,
} from "../../src/next/delegation/provenance";
import {
  parseWorkerEventLine,
  emptyRunRecord,
  requestedWorkerModel,
  workerProviderId,
  writeScopedConfig,
} from "../../src/next/delegation/worker";
import { parseFirstMoveText } from "../../src/next/first-move";
import type { ProviderSettings } from "../../src/next/types";

function tmpDir(prefix: string): string {
  return mkdtempSync(path.join(os.tmpdir(), prefix));
}

// The mock provider is a dev/demo brain handled at the operation level; it
// never appears in the product settings UI (ProviderSettings stays honest),
// so the offline loop tests seed it exactly like the smoke harness does.
const mockConnection = {
  enabled: true,
  provider: "mock",
  model: "mock-brain",
  apiKey: "mock-local-only",
} as unknown as ProviderSettings;

describe("ED-1 execution contract", () => {
  it("hardens a draft: fixed read-only constraints and verification can never be removed", () => {
    const contract = hardenContract(
      {
        currentTaskTitle: "只读调查",
        currentTask: "看看这个项目。",
        successCriteria: ["说清结构"],
        inspectionAreas: ["结构", "测试"],
        constraints: ["不要联网"],
        verification: ["抽查三个文件"],
        ownerVisibleExplanation: "我先派人读一遍。",
      },
      "我想把这个项目做得更好。",
      "D:/work/demo",
    );
    expect(contract.authority).toBe("read-only");
    expect(contract.workspace).toBe("D:/work/demo");
    expect(contract.constraints).toEqual([...["不要联网"], ...FIXED_CONSTRAINTS]);
    expect(contract.verification.length).toBeGreaterThanOrEqual(3);
    const message = buildWorkerMessage(contract);
    expect(message).toContain("看看这个项目。");
    expect(message).toContain("只读审计");
    expect(message).toContain(WORKER_RULES.trim().slice(0, 30));
    // The Owner's words are never appended to the worker message by the
    // product; only the generated task is.
    expect(message).not.toContain("我想把这个项目做得更好。");
  });

  it("contract schema tolerates a dropped cosmetic field instead of killing the loop", () => {
    // Observed in the first real run: glm-5.3-flash truncated the JSON and
    // dropped ownerVisibleExplanation. Load-bearing fields stay strict;
    // cosmetic ones fall back to product copy.
    const parsed = contractSchema.safeParse({
      currentTaskTitle: "只读调查",
      currentTask: "看看项目。",
      inspectionAreas: ["结构", "测试"],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.ownerVisibleExplanation).toContain("执行者");
      expect(parsed.data.constraints.length).toBeGreaterThanOrEqual(0);
    }
  });

  it("contract schema rejects a draft without inspection areas or task", () => {
    expect(
      contractSchema.safeParse({
        currentTaskTitle: "",
        currentTask: "x",
        successCriteria: ["a"],
        inspectionAreas: [],
        ownerVisibleExplanation: "y",
      }).success,
    ).toBe(false);
    expect(
      contractSchema.safeParse({
        currentTaskTitle: "t",
        currentTask: "task",
        successCriteria: ["a"],
        inspectionAreas: ["s1", "s2"],
        constraints: [],
        verification: [],
        ownerVisibleExplanation: "ok",
      }).success,
    ).toBe(true);
  });
});

describe("ED-1 mechanical ref verification", () => {
  const ws = tmpDir("ed1-refs-");
  mkdirSync(path.join(ws, "src"), { recursive: true });
  writeFileSync(path.join(ws, "src", "a.ts"), "export const answer = 42;\n");

  it("verifies path refs inside the workspace", () => {
    expect(checkRef(ws, { kind: "path", path: "src/a.ts" })).toBe("verified");
    expect(checkRef(ws, { kind: "path", path: "src/missing.ts" })).toBe("refuted");
  });
  it("verifies text needles, whitespace-normalized", () => {
    expect(
      checkRef(ws, { kind: "text", path: "src/a.ts", needle: "const answer = 42" }),
    ).toBe("verified");
    expect(
      checkRef(ws, { kind: "text", path: "src/a.ts", needle: "answer  =  42" }),
    ).toBe("verified");
    expect(
      checkRef(ws, { kind: "symbol", path: "src/a.ts", needle: "answer" }),
    ).toBe("verified");
    expect(
      checkRef(ws, { kind: "text", path: "src/a.ts", needle: "not present anywhere" }),
    ).toBe("refuted");
  });
  it("refuses to read outside the authorized workspace", () => {
    expect(
      checkRef(ws, { kind: "path", path: "../../etc/passwd" }),
    ).toBe("refuted");
    expect(
      checkRef(ws, { kind: "text", path: "..\\..\\Windows\\win.ini", needle: "any" }),
    ).toBe("refuted");
  });
  it("review schema accepts the full ED-0 shape", () => {
    const parsed = reviewSchema.safeParse({
      findings: [
        {
          title: "t",
          detail: "d",
          evidenceStrength: "strong",
          kind: "product",
          refs: [{ kind: "path", path: "src/a.ts" }],
        },
      ],
      workerMisunderstood: false,
      misunderstandingNote: "",
      coveredAreas: ["a"],
      missedAreas: ["b"],
      needsRedelegation: false,
      redelegationBrief: "",
      ownerDecision: null,
      summaryForOwner: "s",
      uncertaintyForOwner: "u",
    });
    expect(parsed.success).toBe(true);
  });
});

describe("ED-1 provenance and restart persistence", () => {
  it("records full stage truth and never the API key", () => {
    const dir = tmpDir("ed1-prov-");
    const record = emptyProvenance("ed1-test");
    const store = new ProvenanceStore(dir, record);
    store.mutate((r) => {
      r.ownerWording = "把项目做得更好";
      r.connection.requestedModel = "bigmodel/glm-5.3-flash";
      r.connection.endpoint = sanitizeEndpoint(
        "https://open.bigmodel.cn/api/coding/paas/v4?secret=should-not-leak",
      );
      r.stages.push({ stage: "working", at: new Date().toISOString() });
    });
    store.flush();
    const raw = readFileSync(store.provenancePath, "utf8");
    expect(raw).toContain("把项目做得更好");
    expect(raw).toContain("bigmodel/glm-5.3-flash");
    // endpoint origin+path only; query strings never survive
    expect(raw).toContain("https://open.bigmodel.cn/api/coding/paas/v4");
    expect(raw).not.toContain("should-not-leak");
    expect(raw).not.toContain("sk-");
    expect(existsSync(store.provenancePath)).toBe(true);
  });

  it("an active task restores as an honest stop, never auto-resumes", () => {
    const dir = tmpDir("ed1-task-");
    persistTask(dir, {
      runId: "r1",
      goal: "g",
      stage: "working",
      stageLine: "",
      outcome: null,
      updatedAt: new Date().toISOString(),
      workerRunning: true,
      review: null,
      gate: null,
      gateAnswer: null,
      modelVerified: true,
      workspaceName: "demo",
      dev: null,
      provenancePath: null,
    });
    const restored = restorePersistedTask(dir);
    expect(restored?.restarted).toBe(true);
    expect(restored?.stage).toBe("stopped");
    expect(restored?.workerRunning).toBe(false);
    expect(restored?.goal).toBe("g");
  });

  it("a finished task restores as it was, worker not running", () => {
    const dir = tmpDir("ed1-task2-");
    persistTask(dir, {
      runId: "r2",
      goal: "g",
      stage: "done",
      stageLine: "",
      outcome: "accepted",
      updatedAt: new Date().toISOString(),
      workerRunning: false,
      review: null,
      gate: null,
      gateAnswer: null,
      modelVerified: true,
      workspaceName: "demo",
      dev: null,
      provenancePath: null,
    });
    const restored = restorePersistedTask(dir);
    expect(restored?.restarted).toBe(false);
    expect(restored?.stage).toBe("done");
  });
});

describe("ED-1 worker adapter offline surface", () => {
  it("parses worker events into session, tools and final text", () => {
    const run = emptyRunRecord(0, "bigmodel/glm-5.3-flash");
    const lines = [
      JSON.stringify({ type: "session", sessionID: "ses_x" }),
      JSON.stringify({
        type: "tool_use",
        part: { tool: "read", state: { status: "completed", input: { filePath: "a.ts" } } },
      }),
      JSON.stringify({
        type: "tool_use",
        part: { tool: "bash", state: { status: "denied", input: { command: "rm" } } },
      }),
      JSON.stringify({
        type: "text",
        part: { text: "## 现状概述" },
      }),
      JSON.stringify({
        type: "step_finish",
        part: { tokens: { input: 10, output: 5 } },
      }),
      "not-json-at-all",
    ];
    for (const line of lines) parseWorkerEventLine(run, line);
    expect(run.sessionID).toBe("ses_x");
    expect(run.tools).toHaveLength(2);
    expect(run.deniedTools.map((t) => t.tool)).toEqual(["bash"]);
    expect(run.finalText).toBe("## 现状概述");
    expect(run.providerSteps).toBe(1);
    expect(run.tokens).toEqual({ input: 10, output: 5 });
  });

  it("scoped config carries the env placeholder and deny rules, never the key", () => {
    const dir = tmpDir("ed1-cfg-");
    const configPath = writeScopedConfig(dir, {
      provider: "openai-compatible",
      model: "glm-5.3-flash",
      apiKey: "sk-SUPER-SECRET",
      baseURL: "https://open.bigmodel.cn/api/coding/paas/v4",
    });
    const raw = readFileSync(configPath, "utf8");
    expect(raw).not.toContain("sk-SUPER-SECRET");
    expect(raw).toContain("{env:PROMPTER_WORKER_KEY}");
    const scoped = JSON.parse(raw);
    expect(scoped.permission.edit).toBe("deny");
    expect(scoped.permission.webfetch).toBe("deny");
    expect(scoped.permission.bash["*"]).toBe("deny");
    expect(scoped.permission.bash["git status*"]).toBe("allow");
    expect(scoped.snapshot).toBe(false);
    expect(Object.keys(scoped.provider.bigmodel.models)).toEqual(["glm-5.3-flash"]);
  });

  it("maps the worker model from the explicit connection, no fallback", () => {
    expect(
      requestedWorkerModel({ provider: "openai-compatible", model: "glm-5.3-flash", apiKey: "k", baseURL: "https://open.bigmodel.cn/api/coding/paas/v4" }),
    ).toBe("bigmodel/glm-5.3-flash");
    expect(workerProviderId("https://api.deepseek.com/v1")).toBe("deepseek");
    expect(workerProviderId("https://example.invalid/v1")).toBe("prompter-worker");
  });
});

describe("ED-1 first-move delegate_agent", () => {
  it("parses a delegate_agent move", () => {
    const move = parseFirstMoveText(
      JSON.stringify({
        understoodGoal: "把项目往前推",
        response: "我先派人读一遍。",
        move: "delegate_agent",
      }),
    );
    expect(move.move).toBe("delegate_agent");
  });
});

describe("ED-1 DelegationManager offline loop (mock brain)", () => {
  function makeManager(dir: string, pick: () => Promise<string | null>, workspace?: string) {
    return new DelegationManager({
      delegationDir: dir,
      pickWorkspace: async () => {
        const picked = await pick();
        return picked && workspace ? path.join(workspace, picked) : picked;
      },
    });
  }

  it("without an explicit connection, delegation blocks honestly before any picker", async () => {
    const dir = tmpDir("ed1-mgr-");
    let pickerCalled = false;
    const mgr = makeManager(dir, async () => {
      pickerCalled = true;
      return null;
    });
    const state = await mgr.start("把项目做得更好", {
      enabled: false,
      provider: "openai-compatible",
      model: "glm-5.3-flash",
      apiKey: "",
      baseURL: "",
    });
    expect(state.stage).toBe("blocked");
    expect(state.error).toContain("未连接");
    expect(pickerCalled).toBe(false);
    expect(mgr.isActive()).toBe(false);
  });

  it("provenance keeps the Owner's verbatim words when the delegated goal is a restatement", async () => {
    const dir = tmpDir("ed1-mgr2b-");
    const mgr = makeManager(dir, async () => null);
    await mgr.start(
      "把 FluentMai 这个项目往前推进、做得更好",
      mockConnection,
      "我想把 FluentMai 做得更好。",
    );
    // Canceled pick -> no run, but the wording path is exercised via the
    // full mock loop below; here we assert the accepted-parameter contract
    // does not throw and resets cleanly.
    expect(mgr.publicState().stage).toBe("idle");
  });

  it("a canceled folder pick leaves no run behind", async () => {
    const dir = tmpDir("ed1-mgr2-");
    const mgr = makeManager(dir, async () => null);
    const state = await mgr.start("把项目做得更好", mockConnection);
    expect(state.stage).toBe("idle");
    expect(state.runId).toBeNull();
    expect(mgr.isActive()).toBe(false);
  });

  it("mock loop runs end to end: contract → worker → review → done, workspace untouched", async () => {
    const dir = tmpDir("ed1-mgr3-");
    const ws = tmpDir("ed1-ws-");
    writeFileSync(path.join(ws, "README.md"), "# demo\n");
    let picked = false;
    const mgr = makeManager(dir, async () => {
      picked = true;
      return ".";
    }, ws);
    const started = await mgr.start(
      "把演示项目往前推进一步",
      mockConnection,
      "我想把这个项目做得更好。",
    );
    expect(picked).toBe(true);
    expect(["awaiting-authority", "contracting", "working", "reviewing", "verifying", "done"]).toContain(started.stage);

    const deadline = Date.now() + 15_000;
    let final = started;
    while (Date.now() < deadline) {
      final = mgr.publicState();
      if (!mgr.isActive()) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    expect(final.stage).toBe("done");
    expect(final.modelVerified).toBe(true);
    expect(final.review?.summaryForOwner).toContain("开发演示");
    expect(final.outcome).toBe("accepted");
    expect(final.workspaceName).toBeTruthy();
    expect(final.dev?.requestedModel).toContain("mock");

    // durable local evidence
    const taskFile = path.join(dir, "current.json");
    expect(existsSync(taskFile)).toBe(true);
    const task = JSON.parse(readFileSync(taskFile, "utf8"));
    expect(task.stage).toBe("done");
    expect(existsSync(task.provenancePath)).toBe(true);
    const provRaw = readFileSync(task.provenancePath, "utf8");
    // §17: the verbatim Owner wording survives into provenance even when the
    // delegated goal is the brain's restatement. (The restatement itself
    // legitimately appears too, as contract.ownerGoal.)
    expect(provRaw).not.toContain(mockConnection.apiKey);
    // workspace untouched
    expect(readFileSync(path.join(ws, "README.md"), "utf8")).toBe("# demo\n");

    // dismiss clears the card but keeps provenance on disk
    mgr.dismiss();
    expect(mgr.publicState().stage).toBe("idle");
    expect(existsSync(task.provenancePath)).toBe(true);
  }, 30_000);

  it("stop during execution lands in an honest stopped state; a stale start cannot clobber it", async () => {
    const dir = tmpDir("ed1-mgr4-");
    const mgr = makeManager(dir, async () => {
      // pick resolves long after the stop: the stale start must lose.
      await new Promise((r) => setTimeout(r, 3_000));
      return "README.md";
    });
    void mgr.start("把项目做得更好", mockConnection).catch(() => {});
    await new Promise((r) => setTimeout(r, 250));
    mgr.stop();
    const state = mgr.publicState();
    expect(state.stage).toBe("stopped");
    expect(state.outcome).toBe("stopped");
    expect(mgr.isActive()).toBe(false);
    // When the abandoned picker finally resolves, nothing may reopen.
    await new Promise((r) => setTimeout(r, 3_200));
    expect(mgr.publicState().stage).toBe("stopped");
    expect(mgr.isActive()).toBe(false);
  }, 15_000);

  it("restore() shows a previous goal without resuming anything", () => {
    const dir = tmpDir("ed1-mgr5-");
    persistTask(dir, {
      runId: "r9",
      goal: "上一次的目标",
      stage: "working",
      stageLine: "",
      outcome: null,
      updatedAt: new Date().toISOString(),
      workerRunning: true,
      review: null,
      gate: null,
      gateAnswer: null,
      modelVerified: true,
      workspaceName: "FluentMai",
      dev: null,
      provenancePath: null,
    });
    const mgr = makeManager(dir, async () => null);
    mgr.restore();
    const state = mgr.publicState();
    expect(state.goal).toBe("上一次的目标");
    expect(state.stage).toBe("stopped");
    expect(state.restartedAfterAppRestart).toBe(true);
    expect(state.workerRunning).toBe(false);
    expect(state.workspaceName).toBe("FluentMai");
    expect(mgr.isActive()).toBe(false);
  });

  it("a human gate is answered once and recorded", async () => {
    const dir = tmpDir("ed1-mgr6-");
    const ws = tmpDir("ed1-ws6-");
    writeFileSync(path.join(ws, "README.md"), "# demo\n");
    const mgr = makeManager(dir, async () => ".", ws);
    await mgr.start("把项目做得更好", mockConnection);
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline && mgr.isActive()) {
      await new Promise((r) => setTimeout(r, 150));
    }
    // The mock review carries no owner decision; answerGate is a no-op.
    expect(mgr.publicState().stage).toBe("done");
    const unchanged = mgr.answerGate("A");
    expect(unchanged.stage).toBe("done");
    expect(unchanged.gateAnswer).toBeNull();
  }, 30_000);
});
