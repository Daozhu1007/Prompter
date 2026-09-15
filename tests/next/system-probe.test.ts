import { describe, expect, it } from "vitest";
import {
  MAX_PROBE_BATCH,
  PROBE_TIMEOUT_MS,
  pathCandidates,
  probeExecutable,
  probeSystem,
  parseProbeTools,
} from "../../src/next/system-probe";
import { PROBE_TOOLS, type ProbeResult } from "../../src/next/types";

const NO_PATH: NodeJS.ProcessEnv = {
  PATH: process.platform === "win32" ? "Z:\\nowhere" : "/nowhere",
  NODE_ENV: "test",
};

describe("the probe allowlist is closed (§14/§16/§35)", () => {
  it("accepts only allowlisted identifiers, deduped, bounded", () => {
    expect(parseProbeTools(["ffmpeg"])).toEqual(["ffmpeg"]);
    expect(parseProbeTools(["git", "git", "node"])).toEqual(["git", "node"]);
    expect(parseProbeTools(PROBE_TOOLS.slice(0, 4) as unknown as string[])).toHaveLength(4);
  });
  it("rejects arbitrary executables, flags, strings and oversized batches", () => {
    for (const bad of [
      ["curl"],
      ["rm", "-rf"],
      ["git; format C:"],
      ["FFMPEG"],
      [""],
      ["../node"],
      new Array(MAX_PROBE_BATCH + 1).fill("git"),
      "git",
      [],
      [42],
    ]) {
      expect(() => parseProbeTools(bad as never)).toThrow(/名单|最多/);
    }
  });
});

describe("presence lookup uses PATH only", () => {
  it("finds a real tool from this machine's PATH without running anything", () => {
    const found = pathCandidates("node");
    expect(found.length).toBeGreaterThan(0);
    expect(found[0].toLowerCase()).toMatch(/node\.exe$|node$/);
  });
  it("an unknown name yields no candidates", () => {
    expect(pathCandidates("definitely-not-a-tool-xyz", NO_PATH)).toEqual([]);
  });
});

describe("version probes run fixed arguments, bounded and killable (§15/§24)", () => {
  it("probes node with exactly ['--version'] through execFile (no shell)", async () => {
    const calls: { file: string; args: string[]; options: Record<string, unknown> }[] = [];
    const fakeExecFile = ((
      file: string,
      args: string[],
      options: never,
      cb: (e: Error | null, o: string, s: string) => void,
    ) => {
      calls.push({ file, args, options: options as Record<string, unknown> });
      cb(null, "v22.11.0\n", "");
    }) as never;
    const result = await probeExecutable("node", { execFileImpl: fakeExecFile });
    expect(result.status).toBe("found");
    if (result.status !== "found") return;
    expect(result.versionStatus).toBe("ok");
    expect(result.version).toContain("v22.11.0");
    expect(calls).toHaveLength(1);
    expect(calls[0].args).toEqual(["--version"]);
    expect(calls[0].options).not.toHaveProperty("shell", true);
    expect(calls[0].options).toMatchObject({
      timeout: PROBE_TIMEOUT_MS,
      maxBuffer: 8 * 1024,
      windowsHide: true,
    });
  });

  it("java's fixed argument is -version and stderr is read", async () => {
    let seenArgs: string[] = [];
    const fakeExecFile = ((
      _file: string,
      args: string[],
      _options: never,
      cb: (e: Error | null, o: string, s: string) => void,
    ) => {
      seenArgs = args;
      cb(null, "", 'openjdk version "21.0.5" 2024-10-15');
    }) as never;
    const result = await probeExecutable("java", { execFileImpl: fakeExecFile });
    expect(seenArgs).toEqual(["-version"]);
    expect(result.status).toBe("found");
    if (result.status !== "found") return;
    expect(result.version).toContain("21.0.5");
  });

  it("not-found on the machine is reported as not-found, never as a failure to install", async () => {
    const result = await probeExecutable("node", { env: NO_PATH });
    expect(result.status).toBe("not-found");
  });

  it("a timed-out version probe is killed and distinguished from not-found", async () => {
    const fakeExecFile = ((
      _file: string,
      _args: string[],
      options: { timeout: number },
      cb: (e: Error | null, o: string, s: string) => void,
    ) => {
      setTimeout(
        () =>
          cb(
            Object.assign(new Error("spawn ETIMEDOUT"), {
              killed: true,
              code: "ETIMEDOUT",
            }),
            "",
            "",
          ),
        options.timeout,
      );
    }) as never;
    const result = await probeExecutable("git", {
      env: { PATH: process.env.PATH ?? "", NODE_ENV: "test" },
      execFileImpl: fakeExecFile,
      timeoutMs: 100,
    });
    expect(result.status).toBe("found");
    if (result.status !== "found") return;
    expect(result.versionStatus).toBe("failed");
    expect(result.versionDetail).toMatch(/超时/);
  });

  it("output beyond the cap is bounded", async () => {
    const fakeExecFile = ((
      _file: string,
      _args: string[],
      options: { maxBuffer: number },
      cb: (e: Error | null, o: string, s: string) => void,
    ) => {
      expect(options.maxBuffer).toBe(8 * 1024);
      cb(null, "1.2.3\n" + "x".repeat(100_000), "");
    }) as never;
    const result = await probeExecutable("git", { execFileImpl: fakeExecFile });
    expect(result.status).toBe("found");
    if (result.status !== "found") return;
    expect((result.version ?? "").length).toBeLessThanOrEqual(160);
  });

  it("executes the real node version probe on this machine", async () => {
    const result = await probeExecutable("node");
    expect(result.status).toBe("found");
    if (result.status !== "found") return;
    expect(result.versionStatus).toBe("ok");
    expect(result.version).toMatch(/v\d+\.\d+/);
  });
});

describe("probeSystem batches", () => {
  it("runs a validated batch and returns one result per tool", async () => {
    const results = await probeSystem(["git", "node"], {
      env: NO_PATH,
    });
    expect(results.map((r) => r.status)).toEqual(["not-found", "not-found"]);
    expect(
      results.every((r: ProbeResult) => typeof r.ms === "number"),
    ).toBe(true);
  });
  it("re-validates at the batch boundary", async () => {
    await expect(probeSystem(["curl" as never])).rejects.toThrow(/名单/);
  });
});
