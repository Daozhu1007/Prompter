import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DelegationManager } from "../../src/next/delegation/executive";
import {
  FIXED_CONSTRAINTS_WRITE,
  FIXED_VERIFICATION_WRITE,
  WORKER_RULES_WRITE,
  buildWorkerMessage,
  hardenContract,
} from "../../src/next/delegation/contract";
import { mockWorkerRun } from "../../src/next/delegation/mock";
import { persistTask } from "../../src/next/delegation/provenance";
import { writeScopedConfig } from "../../src/next/delegation/worker";
import {
  captureChanges,
  prepareWriteWorkspace,
  revertToBaseline,
} from "../../src/next/delegation/workspace";
import type { LlmConfig } from "../../src/lib/schemas";
import type { ProviderSettings } from "../../src/next/types";

function tmpDir(prefix: string): string {
  return mkdtempSync(path.join(os.tmpdir(), prefix));
}

const mockConnection = {
  enabled: true,
  provider: "mock",
  model: "mock-brain",
  apiKey: "mock-local-only",
} as unknown as ProviderSettings;

function git(ws: string, ...args: string[]): string {
  return execFileSync("git", ["-C", ws, ...args], {
    windowsHide: true,
    encoding: "utf8",
  });
}

function initRepoWithCommit(ws: string): string {
  execFileSync("git", ["-C", ws, "init"], { windowsHide: true });
  execFileSync("git", ["-C", ws, "config", "user.email", "t@t"], {
    windowsHide: true,
  });
  execFileSync("git", ["-C", ws, "config", "user.name", "t"], {
    windowsHide: true,
  });
  writeFileSync(path.join(ws, "README.md"), "# base\n");
  execFileSync("git", ["-C", ws, "add", "."], { windowsHide: true });
  execFileSync("git", ["-C", ws, "commit", "-m", "base"], { windowsHide: true });
  return git(ws, "rev-parse", "HEAD").trim();
}

async function untilSettled(
  mgr: DelegationManager,
  started: ReturnType<DelegationManager["publicState"]>,
): Promise<ReturnType<DelegationManager["publicState"]>> {
  const deadline = Date.now() + 15_000;
  let final = started;
  while (Date.now() < deadline) {
    final = mgr.publicState();
    if (!mgr.isActive()) break;
    await new Promise((r) => setTimeout(r, 150));
  }
  return final;
}

describe("AR-0 write-mode workspace preparation", () => {
  it("an empty folder is initialized by the product (recorded, revertible)", async () => {
    const ws = tmpDir("ar0-ws1-");
    const prep = await prepareWriteWorkspace(ws);
    expect(prep).toEqual({ ok: true, mode: "initialized-repo", head: null });
    expect(existsSync(path.join(ws, ".git"))).toBe(true);
  });

  it("a clean repo records its HEAD as the baseline", async () => {
    const ws = tmpDir("ar0-ws2-");
    const head = initRepoWithCommit(ws);
    const prep = await prepareWriteWorkspace(ws);
    expect(prep).toEqual({ ok: true, mode: "clean-repo", head });
  });

  it("a dirty repo is refused honestly — no pretending revert would be safe", async () => {
    const ws = tmpDir("ar0-ws3-");
    initRepoWithCommit(ws);
    writeFileSync(path.join(ws, "README.md"), "# changed by owner\n");
    const prep = await prepareWriteWorkspace(ws);
    expect(prep.ok).toBe(false);
    if (!prep.ok) expect(prep.reason).toContain("未提交");
  });

  it("a non-repo non-empty folder is refused", async () => {
    const ws = tmpDir("ar0-ws4-");
    writeFileSync(path.join(ws, "x.txt"), "owner data");
    const prep = await prepareWriteWorkspace(ws);
    expect(prep.ok).toBe(false);
    if (!prep.ok) expect(prep.reason).toContain("空文件夹");
  });
});

describe("AR-0 change capture and revert", () => {
  it("captures what the worker changed and restores the baseline exactly", async () => {
    const ws = tmpDir("ar0-ws5-");
    initRepoWithCommit(ws);
    // the mock write worker really writes (deterministic, labeled 开发演示)
    mockWorkerRun(ws, "做一个最小的示例页。", "seed", "workspace-write");
    const changes = await captureChanges(ws);
    expect(changes?.files).toEqual(["index.html"]);
    const result = await revertToBaseline(ws, {
      head: git(ws, "rev-parse", "HEAD").trim(),
      initializedRepo: false,
    });
    expect(result.ok).toBe(true);
    expect(existsSync(path.join(ws, "index.html"))).toBe(false);
    expect(git(ws, "status", "--porcelain")).toBe("");
  });

  it("reverts modifications and deletions of tracked files too", async () => {
    const ws = tmpDir("ar0-ws6-");
    const head = initRepoWithCommit(ws);
    rmSync(path.join(ws, "README.md"));
    const result = await revertToBaseline(ws, {
      head,
      initializedRepo: false,
    });
    expect(result.ok).toBe(true);
    expect(readFileSync(path.join(ws, "README.md"), "utf8").replace(/\r\n/g, "\n")).toBe("# base\n");
    expect(git(ws, "status", "--porcelain")).toBe("");
  });

  it("refuses to revert blindly when HEAD moved after the run", async () => {
    const ws = tmpDir("ar0-ws7-");
    const head = initRepoWithCommit(ws);
    execFileSync("git", ["-C", ws, "commit", "--allow-empty", "-m", "later"], {
      windowsHide: true,
    });
    const result = await revertToBaseline(ws, {
      head,
      initializedRepo: false,
    });
    expect(result.ok).toBe(false);
    expect(result.note).toContain("不安全");
  });
});

describe("AR-0 write-mode contract and worker boundary", () => {
  it("hardenContract appends write rules by authority and the product sets the level", () => {
    const contract = hardenContract(
      {
        currentTaskTitle: "做出来",
        currentTask: "做一个 index.html。",
        successCriteria: ["能打开"],
        inspectionAreas: ["产物", "越界"],
        constraints: [],
        verification: [],
        ownerVisibleExplanation: "开始动手。",
      },
      "帮我做一个示例页。",
      "D:/work/new",
      "workspace-write",
    );
    expect(contract.authority).toBe("workspace-write");
    expect(contract.constraints).toEqual([...FIXED_CONSTRAINTS_WRITE]);
    expect(contract.verification.slice(0, 3)).toEqual(FIXED_VERIFICATION_WRITE);
    const message = buildWorkerMessage(contract);
    expect(message).toContain("禁止一切改变 git 状态");
    expect(message).toContain(WORKER_RULES_WRITE.trim().slice(0, 20));
    // the owner's words are still never forwarded as the task
    expect(message).not.toContain("帮我做一个示例页。");
  });

  it("the scoped config allows edit only in write mode; bash stays closed and the key never lands in it", () => {
    const dir = tmpDir("ar0-cfg-");
    const config = {
      provider: "openai-compatible",
      model: "glm-5.3-flash",
      apiKey: "secret-key-value",
      baseURL: "https://open.bigmodel.cn/api/coding/paas/v4",
    } as LlmConfig;
    const readPath = writeScopedConfig(path.join(dir, "ro"), config, "read-only");
    const writePath = writeScopedConfig(
      path.join(dir, "rw"),
      config,
      "workspace-write",
    );
    const readOnly = JSON.parse(readFileSync(readPath, "utf8"));
    const write = JSON.parse(readFileSync(writePath, "utf8"));
    expect(readOnly.permission.edit).toBe("deny");
    expect(write.permission.edit).toBe("allow");
    for (const scoped of [readOnly, write]) {
      expect(scoped.permission.webfetch).toBe("deny");
      expect(scoped.permission.bash["*"]).toBe("deny");
      expect(scoped.permission.bash["git status*"]).toBe("allow");
      expect(scoped.permission.bash["npm install*"]).toBeUndefined();
    }
    const raw = readFileSync(writePath, "utf8");
    expect(raw).not.toContain("secret-key-value");
    expect(write.provider.bigmodel.options.apiKey).toBe(
      "{env:PROMPTER_WORKER_KEY}",
    );
  });
});

describe("AR-0 full mock write loop (mock executive + mock worker)", () => {
  it("greenfield build: empty folder → product git init → artifact written → probe passes → revert works", async () => {
    const dir = tmpDir("ar0-mgr1-");
    const ws = tmpDir("ar0-ws8-");
    let pickedAuthority: string | null = null;
    const mgr = new DelegationManager({
      delegationDir: dir,
      pickWorkspace: async (authority) => {
        pickedAuthority = authority;
        return ws;
      },
    });
    const started = await mgr.start(
      "做一个最小的示例页",
      mockConnection,
      "帮我做一个最小的示例页。",
      "workspace-write",
    );
    expect(pickedAuthority).toBe("workspace-write");
    const final = await untilSettled(mgr, started);
    expect(final.stage).toBe("done");
    expect(final.authority).toBe("workspace-write");
    // §14: reality actually observed — the artifact exists and the fs probe
    // (product-owned, not worker-claimed) passed.
    expect(existsSync(path.join(ws, "index.html"))).toBe(true);
    expect(final.probes).toHaveLength(1);
    expect(final.probes[0].ok).toBe(true);
    expect(final.outcome).toBe("checked");
    expect(final.changes?.files).toContain("index.html");
    expect(final.revertAvailable).toBe(true);
    expect(final.stageLine).toContain("恢复");

    // provenance records the authority and the initialized repo; no key.
    const task = JSON.parse(
      readFileSync(path.join(dir, "current.json"), "utf8"),
    );
    const provRaw = readFileSync(task.provenancePath, "utf8");
    expect(provRaw).toContain('"workspace-write"');
    expect(provRaw).toContain('"initializedRepo": true');
    expect(provRaw).not.toContain(mockConnection.apiKey);

    // revert puts the folder back to empty
    const after = await mgr.revert();
    expect(after.revertedAt).toBeTruthy();
    expect(after.revertAvailable).toBe(false);
    expect(existsSync(path.join(ws, "index.html"))).toBe(false);
    const entries = readdirSync(ws).filter((n) => n !== ".git");
    expect(entries).toEqual([]);
  }, 30_000);

  it("a dirty repo blocks the write run before anything happens", async () => {
    const dir = tmpDir("ar0-mgr2-");
    const ws = tmpDir("ar0-ws9-");
    initRepoWithCommit(ws);
    writeFileSync(path.join(ws, "README.md"), "# owner wip\n");
    const mgr = new DelegationManager({
      delegationDir: dir,
      pickWorkspace: async () => ws,
    });
    const started = await mgr.start(
      "把这里改一下",
      mockConnection,
      "把这里改一下。",
      "workspace-write",
    );
    const final = await untilSettled(mgr, started);
    expect(final.stage).toBe("blocked");
    expect(final.outcome).toBe("blocked");
    expect(final.error).toContain("未提交");
    expect(final.revertAvailable).toBe(false);
  }, 30_000);

  it("restore(): a finished write run keeps 恢复 available after an app restart", async () => {
    const dir = tmpDir("ar0-mgr3-");
    const ws = tmpDir("ar0-ws10-");
    initRepoWithCommit(ws);
    mockWorkerRun(ws, "做一个东西", "seed2", "workspace-write");
    persistTask(dir, {
      runId: "ar0-r1",
      goal: "做一个东西",
      stage: "done",
      stageLine: "",
      outcome: "checked",
      updatedAt: new Date().toISOString(),
      workerRunning: false,
      authority: "workspace-write",
      probes: [
        {
          name: "构建",
          command: "npm run build",
          ok: true,
          exitCode: 0,
          durationMs: 12,
          outputTail: "ok",
          timedOut: false,
        },
      ],
      changes: { files: ["index.html"], diffstat: null },
      revertBaseline: { workspacePath: ws, head: null, initializedRepo: true },
      review: null,
      gate: null,
      gateAnswer: null,
      modelVerified: true,
      workspaceName: path.basename(ws),
      dev: null,
      provenancePath: null,
    });
    const mgr = new DelegationManager({
      delegationDir: dir,
      pickWorkspace: async () => null,
    });
    mgr.restore();
    const state = mgr.publicState();
    expect(state.authority).toBe("workspace-write");
    expect(state.revertAvailable).toBe(true);
    expect(state.probes).toHaveLength(1);
    const after = await mgr.revert();
    expect(after.revertedAt).toBeTruthy();
    expect(existsSync(path.join(ws, "index.html"))).toBe(false);
  });
});

describe("AR-1b open artifact + owner acceptance (§14 produced → checked → accepted)", () => {
  it("pickArtifactName chooses mechanically from the captured change set", async () => {
    const { pickArtifactName } = await import(
      "../../src/next/delegation/executive"
    );
    expect(pickArtifactName([])).toBeNull();
    expect(pickArtifactName(["index.html"])).toBe("index.html");
    expect(pickArtifactName(["src/app.ts", "index.html"])).toBe("index.html");
    expect(pickArtifactName(["deep/nested.html", "a.ts"])).toBe(
      "deep/nested.html",
    );
    expect(pickArtifactName(["src/app.ts", "tool.py"])).toBe("tool.py");
    expect(pickArtifactName(["only-file.txt"])).toBe("only-file.txt");
    // a package.json alone is not an openable artifact — open the folder
    expect(pickArtifactName(["package.json"])).toBeNull();
  });

  it("greenfield run: artifact is openable, Owner accepts once, acceptance is recorded and survives restart", async () => {
    const dir = tmpDir("ar1-mgr1-");
    const ws = tmpDir("ar1-ws1-");
    const mgr = new DelegationManager({
      delegationDir: dir,
      pickWorkspace: async () => ws,
    });
    const started = await mgr.start(
      "做一个最小的示例页",
      mockConnection,
      "帮我做一个最小的示例页。",
      "workspace-write",
    );
    const final = await untilSettled(mgr, started);
    expect(final.stage).toBe("done");
    expect(final.outcome).toBe("checked");
    // checked, NOT accepted — only the Owner can do that
    expect(final.ownerAccepted).toBe(false);
    expect(final.artifactName).toBe("index.html");

    // open targets resolve to existing paths, manager owns them
    const artifact = mgr.openTarget("artifact");
    expect(artifact.ok).toBe(true);
    if (artifact.ok)
      expect(existsSync(artifact.path)).toBe(true);
    const folder = mgr.openTarget("folder");
    expect(folder.ok).toBe(true);

    // the Owner accepts; the product records it exactly once
    const accepted = mgr.accept();
    expect(accepted.ownerAccepted).toBe(true);
    expect(accepted.ownerAcceptedAt).toBeTruthy();
    const again = mgr.accept();
    expect(again.ownerAccepted).toBe(true);
    expect(again.ownerAcceptedAt).toBe(accepted.ownerAcceptedAt);

    // provenance + persisted record carry the acceptance
    const task = JSON.parse(readFileSync(path.join(dir, "current.json"), "utf8"));
    expect(task.ownerAccepted).toBe(true);
    expect(task.artifactName).toBe("index.html");
    const provRaw = readFileSync(task.provenancePath, "utf8");
    expect(provRaw).toContain('"acceptance"');

    // acceptance survives an app restart, and 恢复 stays available
    const mgr2 = new DelegationManager({
      delegationDir: dir,
      pickWorkspace: async () => null,
    });
    mgr2.restore();
    const restored = mgr2.publicState();
    expect(restored.ownerAccepted).toBe(true);
    expect(restored.artifactName).toBe("index.html");
    expect(restored.revertAvailable).toBe(true);
    expect(mgr2.openTarget("artifact").ok).toBe(true);
  }, 30_000);

  it("after a revert the artifact is gone: open refuses honestly and accept is unavailable", async () => {
    const dir = tmpDir("ar1-mgr2-");
    const ws = tmpDir("ar1-ws2-");
    const mgr = new DelegationManager({
      delegationDir: dir,
      pickWorkspace: async () => ws,
    });
    const started = await mgr.start(
      "做一个最小的示例页",
      mockConnection,
      "帮我做一个最小的示例页。",
      "workspace-write",
    );
    const final = await untilSettled(mgr, started);
    expect(final.stage).toBe("done");
    const after = await mgr.revert();
    expect(after.revertedAt).toBeTruthy();
    expect(after.ownerAccepted).toBe(false);
    const artifact = mgr.openTarget("artifact");
    expect(artifact.ok).toBe(false);
    if (!artifact.ok) expect(artifact.reason).toContain("恢复");
    // accept is a no-op on a reverted run — nothing is there to accept
    expect(mgr.accept().ownerAccepted).toBe(false);
  }, 30_000);

  it("a legacy AR-0 record with outcome 'accepted' is restored honestly as 'checked'", async () => {
    const dir = tmpDir("ar1-mgr3-");
    const ws = tmpDir("ar1-ws3-");
    initRepoWithCommit(ws);
    mockWorkerRun(ws, "做一个东西", "seed3", "workspace-write");
    persistTask(dir, {
      runId: "ar1-legacy",
      goal: "做一个东西",
      stage: "done",
      stageLine: "",
      outcome: "accepted" as never,
      updatedAt: new Date().toISOString(),
      workerRunning: false,
      authority: "workspace-write",
      probes: [
        {
          name: "产物结构核验",
          command: "（文件检查：index.html）",
          ok: true,
          exitCode: 0,
          durationMs: 0,
          outputTail: "index.html 存在。",
          timedOut: false,
        },
      ],
      changes: { files: ["index.html"], diffstat: null },
      revertBaseline: { workspacePath: ws, head: null, initializedRepo: true },
      review: null,
      gate: null,
      gateAnswer: null,
      modelVerified: true,
      workspaceName: path.basename(ws),
      dev: null,
      provenancePath: null,
    });
    const mgr = new DelegationManager({
      delegationDir: dir,
      pickWorkspace: async () => null,
    });
    mgr.restore();
    const state = mgr.publicState();
    // the mechanical pass was never the Owner's acceptance
    expect(state.outcome).toBe("checked");
    expect(state.ownerAccepted).toBe(false);
  });
});
