import { exec } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { RealityProbe } from "./types";

/**
 * AR-0 mechanical reality checks (§14): after a write-mode worker finishes,
 * the product — not the model, not the worker's own report — answers
 * "does the thing actually build / run / hold together" with a fixed,
 * product-owned probe ladder. Every command here is a product constant;
 * nothing worker- or model-supplied is ever executed.
 *
 * Honesty rule: when no probe applies, the run is recorded UNVERIFIED,
 * never silently accepted.
 */

export type ProbePlan =
  | { kind: "command"; name: string; command: string; timeoutMs: number }
  | { kind: "fs"; name: string; file: string };

const PROBE_INSTALL_TIMEOUT_MS = 10 * 60_000;
const PROBE_BUILD_TIMEOUT_MS = 6 * 60_000;
const PROBE_QUICK_TIMEOUT_MS = 60_000;

const MAX_PY_FILES = 10;
const OUTPUT_TAIL_LIMIT = 4000;

/** Reads the workspace and plans the probe ladder. Sync, bounded, offline. */
export function planProbes(workspace: string): ProbePlan[] {
  const plans: ProbePlan[] = [];
  const pkgPath = path.join(workspace, "package.json");
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as {
        scripts?: Record<string, string>;
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const hasDeps = Boolean(
        (pkg.dependencies && Object.keys(pkg.dependencies).length) ||
          (pkg.devDependencies && Object.keys(pkg.devDependencies).length),
      );
      if (hasDeps && !existsSync(path.join(workspace, "node_modules")))
        plans.push({
          kind: "command",
          name: "安装依赖",
          command: "npm install --no-audit --no-fund",
          timeoutMs: PROBE_INSTALL_TIMEOUT_MS,
        });
      if (pkg.scripts?.build)
        plans.push({
          kind: "command",
          name: "构建",
          command: "npm run build",
          timeoutMs: PROBE_BUILD_TIMEOUT_MS,
        });
      if (pkg.scripts?.test)
        plans.push({
          kind: "command",
          name: "测试",
          command: "npm test",
          timeoutMs: PROBE_BUILD_TIMEOUT_MS,
        });
    } catch {
      /* unreadable package.json → fall through to the other ladders */
    }
  }
  if (plans.length === 0) {
    const pyFiles = readdirSync(workspace, { withFileTypes: true })
      .filter((e) => e.isFile() && e.name.endsWith(".py"))
      .slice(0, MAX_PY_FILES)
      .map((e) => e.name);
    if (pyFiles.length > 0) {
      plans.push({
        kind: "command",
        name: "语法检查",
        command: `python -m py_compile ${pyFiles.map((f) => `"${f}"`).join(" ")}`,
        timeoutMs: PROBE_QUICK_TIMEOUT_MS,
      });
    } else if (existsSync(path.join(workspace, "index.html"))) {
      plans.push({ kind: "fs", name: "产物结构核验", file: "index.html" });
    }
  }
  return plans;
}

export type ProbeRunner = (
  workspace: string,
  command: string,
  timeoutMs: number,
) => Promise<{ code: number | null; output: string; timedOut: boolean }>;

/** The real runner: product-constant commands only, executed inside the
 * authorized workspace. On Windows npm is npm.cmd, which child_process.exec
 * resolves through the shell — acceptable here because the command string is
 * a product constant, never user or model input. */
export const defaultProbeRunner: ProbeRunner = (workspace, command, timeoutMs) =>
  new Promise((resolve) => {
    exec(
      command,
      {
        cwd: workspace,
        timeout: timeoutMs,
        windowsHide: true,
        maxBuffer: 8 * 1024 * 1024,
        env: process.env,
      },
      (error, stdout, stderr) => {
        const killed =
          error !== null &&
          typeof error === "object" &&
          "killed" in error &&
          (error as { killed?: unknown }).killed === true;
        const code =
          error && typeof (error as { code?: unknown }).code === "number"
            ? ((error as { code: number }).code ?? null)
            : error
              ? 1
              : 0;
        resolve({
          code: killed ? null : code,
          output: `${stdout ?? ""}\n${stderr ?? ""}`.slice(-OUTPUT_TAIL_LIMIT),
          timedOut: killed,
        });
      },
    );
  });

/** Runs the planned probes in order; an install probe failing stops the
 * ladder honestly (build/test cannot pass without it). */
export async function runProbes(
  workspace: string,
  plans: ProbePlan[],
  runCommand: ProbeRunner = defaultProbeRunner,
): Promise<RealityProbe[]> {
  const results: RealityProbe[] = [];
  for (const plan of plans) {
    if (plan.kind === "fs") {
      const ok = existsSync(path.join(workspace, plan.file));
      results.push({
        name: plan.name,
        command: `（文件检查：${plan.file}）`,
        ok,
        exitCode: ok ? 0 : 1,
        durationMs: 0,
        outputTail: ok ? `${plan.file} 存在。` : `${plan.file} 不存在。`,
        timedOut: false,
      });
      continue;
    }
    const started = Date.now();
    const r = await runCommand(workspace, plan.command, plan.timeoutMs);
    results.push({
      name: plan.name,
      command: plan.command,
      ok: !r.timedOut && r.code === 0,
      exitCode: r.code,
      durationMs: Date.now() - started,
      outputTail: r.output.slice(-OUTPUT_TAIL_LIMIT),
      timedOut: r.timedOut,
    });
    if (!results[results.length - 1].ok && plan.name === "安装依赖") break;
  }
  return results;
}
