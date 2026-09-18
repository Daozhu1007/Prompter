import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { planProbes, runProbes } from "../../src/next/delegation/reality";

function tmpDir(prefix: string): string {
  return mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe("AR-0 reality probe ladder (planning)", () => {
  it("a node project with deps and no node_modules gets install → build → test", () => {
    const ws = tmpDir("ar0-plan-");
    writeFileSync(
      path.join(ws, "package.json"),
      JSON.stringify({
        scripts: { build: "tsc", test: "vitest run" },
        dependencies: { zod: "^4.0.0" },
      }),
    );
    const plans = planProbes(ws);
    expect(plans.map((p) => p.name)).toEqual(["安装依赖", "构建", "测试"]);
    expect(plans.every((p) => p.kind === "command")).toBe(true);
  });

  it("an existing node_modules skips the install probe", () => {
    const ws = tmpDir("ar0-plan2-");
    writeFileSync(
      path.join(ws, "package.json"),
      JSON.stringify({ scripts: { build: "tsc" }, devDependencies: { x: "1" } }),
    );
    mkdirSync(path.join(ws, "node_modules"));
    expect(planProbes(ws).map((p) => p.name)).toEqual(["构建"]);
  });

  it("a static page gets the honest structure check", () => {
    const ws = tmpDir("ar0-plan3-");
    writeFileSync(path.join(ws, "index.html"), "<h1>x</h1>");
    const plans = planProbes(ws);
    expect(plans).toEqual([
      { kind: "fs", name: "产物结构核验", file: "index.html" },
    ]);
  });

  it("python files get a syntax check naming the files", () => {
    const ws = tmpDir("ar0-plan4-");
    writeFileSync(path.join(ws, "a.py"), "x = 1\n");
    writeFileSync(path.join(ws, "b.py"), "y = 2\n");
    const plans = planProbes(ws);
    expect(plans.length).toBe(1);
    expect(plans[0].kind).toBe("command");
    if (plans[0].kind === "command") {
      expect(plans[0].command).toContain("python -m py_compile");
      expect(plans[0].command).toContain("a.py");
      expect(plans[0].command).toContain("b.py");
    }
  });

  it("nothing applicable plans nothing — the run will be recorded unverified, never silently accepted", () => {
    const ws = tmpDir("ar0-plan5-");
    writeFileSync(path.join(ws, "notes.txt"), "just text");
    expect(planProbes(ws)).toEqual([]);
  });

  it("an unreadable package.json falls through instead of throwing", () => {
    const ws = tmpDir("ar0-plan6-");
    writeFileSync(path.join(ws, "package.json"), "{not json");
    writeFileSync(path.join(ws, "index.html"), "<h1>x</h1>");
    expect(planProbes(ws)).toEqual([
      { kind: "fs", name: "产物结构核验", file: "index.html" },
    ]);
  });
});

describe("AR-0 reality probe runner", () => {
  it("runs command probes in order and keeps bounded output", async () => {
    const ws = tmpDir("ar0-run-");
    writeFileSync(
      path.join(ws, "package.json"),
      JSON.stringify({ scripts: { build: "tsc" }, devDependencies: { x: "1" } }),
    );
    mkdirSync(path.join(ws, "node_modules"));
    const calls: { command: string; timeoutMs: number }[] = [];
    const results = await runProbes(
      ws,
      planProbes(ws),
      async (cwd, command, timeoutMs) => {
        calls.push({ command, timeoutMs });
        return { code: 0, output: `done ${command}`, timedOut: false };
      },
    );
    expect(results.map((r) => r.name)).toEqual(["构建"]);
    expect(results[0].ok).toBe(true);
    expect(results[0].outputTail).toContain("done");
    expect(calls).toHaveLength(1);
    expect(calls[0].command).toBe("npm run build");
  });

  it("an fs probe passes only when the file really exists", async () => {
    const ws = tmpDir("ar0-run2-");
    const ok = await runProbes(ws, [
      { kind: "fs", name: "产物结构核验", file: "index.html" },
    ]);
    expect(ok[0].ok).toBe(false);
    writeFileSync(path.join(ws, "index.html"), "x");
    const pass = await runProbes(ws, [
      { kind: "fs", name: "产物结构核验", file: "index.html" },
    ]);
    expect(pass[0].ok).toBe(true);
  });

  it("a failing install probe stops the ladder honestly", async () => {
    const ws = tmpDir("ar0-run3-");
    const results = await runProbes(
      ws,
      [
        { kind: "command", name: "安装依赖", command: "npm install", timeoutMs: 1000 },
        { kind: "command", name: "构建", command: "npm run build", timeoutMs: 1000 },
      ],
      async () => ({ code: 1, output: "network unreachable", timedOut: false }),
    );
    expect(results).toHaveLength(1);
    expect(results[0].ok).toBe(false);
    expect(results[0].outputTail).toContain("network unreachable");
  });

  it("a failing build probe is recorded and the ladder still reports earlier passes", async () => {
    const ws = tmpDir("ar0-run4-");
    const results = await runProbes(
      ws,
      [
        { kind: "command", name: "构建", command: "npm run build", timeoutMs: 1000 },
        { kind: "command", name: "测试", command: "npm test", timeoutMs: 1000 },
      ],
      async (_cwd, command) =>
        command === "npm test"
          ? { code: 0, output: "2 passed", timedOut: false }
          : { code: 2, output: "error TS2307", timedOut: false },
    );
    expect(results.map((r) => r.ok)).toEqual([false, true]);
    expect(results[0].exitCode).toBe(2);
  });

  it("a timed-out probe is recorded as failed with no fabricated exit code", async () => {
    const ws = tmpDir("ar0-run5-");
    const results = await runProbes(
      ws,
      [{ kind: "command", name: "构建", command: "npm run build", timeoutMs: 1000 }],
      async () => ({ code: null, output: "killed", timedOut: true }),
    );
    expect(results[0].ok).toBe(false);
    expect(results[0].timedOut).toBe(true);
    expect(results[0].exitCode).toBeNull();
  });
});
