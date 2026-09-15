import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PROBE_TOOLS, type ProbeResult, type ProbeTool } from "./types";

/**
 * P0.6 Capability B — safe local machine inspection (§13-§25).
 *
 * Hard boundaries, enforced here and re-validated at the IPC boundary:
 *  - the tool set is closed (PROBE_TOOLS); arbitrary executable names from
 *    the model or renderer are mechanically rejected (§16, §35);
 *  - presence is decided by PATH + filesystem lookup, never by running
 *    anything;
 *  - version probes run a product-fixed argument per tool through execFile:
 *    no shell, no stdin, no model- or user-supplied arguments (§15);
 *  - every probe has a short timeout with kill-on-timeout and a hard output
 *    cap (§24);
 *  - probes only read; nothing is installed, modified or written.
 *
 * Windows is the strongest path (PATHEXT-aware lookup); other platforms use
 * plain PATH lookup and say so (§25). Windows .cmd/.bat launchers cannot be
 * spawned directly by modern Node without a shell, so npm is version-probed
 * through node.exe + its real npm-cli.js entry — still no shell; any other
 * launcher hit yields a presence-only result rather than shell invocation.
 */

export const PROBE_TIMEOUT_MS = 5_000;
export const PROBE_OUTPUT_CAP = 8 * 1024;
export const MAX_PROBE_BATCH = 4;

type ToolSpec = {
  /** Fixed by product code. Never derived from model or renderer input. */
  args: readonly string[];
  /** java/javac print the version on stderr. */
  readsStderr?: boolean;
  /** Route through node.exe (npm's Windows launcher is a .cmd file). */
  viaNode?: { scriptRelative: string };
};

const SPECS: Record<ProbeTool, ToolSpec> = {
  ffmpeg: { args: ["-version"] },
  ffprobe: { args: ["-version"] },
  git: { args: ["--version"] },
  node: { args: ["--version"] },
  npm: {
    args: ["--version"],
    viaNode: {
      scriptRelative: path.join("node_modules", "npm", "bin", "npm-cli.js"),
    },
  },
  python: { args: ["--version"] },
  python3: { args: ["--version"] },
  java: { args: ["-version"], readsStderr: true },
  javac: { args: ["-version"], readsStderr: true },
};

/** Mechanical mapping from model output to approved identifiers (§16). */
export function parseProbeTools(raw: unknown): ProbeTool[] {
  if (
    !Array.isArray(raw) ||
    raw.length < 1 ||
    raw.length > MAX_PROBE_BATCH ||
    raw.some((t) => typeof t !== "string")
  )
    throw new Error(
      `系统检查一次最多 ${MAX_PROBE_BATCH} 个工具，且必须在允许名单内。`,
    );
  const out: ProbeTool[] = [];
  for (const item of raw as string[]) {
    if (!(PROBE_TOOLS as readonly string[]).includes(item))
      throw new Error(
        `「${item.slice(0, 40)}」不在允许检查的工具名单内（${PROBE_TOOLS.join("、")}）。`,
      );
    if (!out.includes(item as ProbeTool)) out.push(item as ProbeTool);
  }
  return out;
}

export function pathCandidates(
  tool: string,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const rawPath = env.PATH ?? env.Path ?? "";
  const dirs = rawPath
    .split(path.delimiter)
    .map((d) => d.trim())
    .filter(Boolean);
  const exts =
    process.platform === "win32" ? [".exe", ".cmd", ".bat", ""] : [""];
  const found: string[] = [];
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = ext ? path.join(dir, tool + ext) : path.join(dir, tool);
      try {
        if (fs.statSync(candidate).isFile()) {
          found.push(candidate);
          break;
        }
      } catch {
        /* not here, keep looking */
      }
    }
  }
  return found;
}

export type ProbeOptions = {
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  execFileImpl?: typeof execFile;
};

const cap = (text: string, max = 200): string =>
  text.replace(/\s+/g, " ").trim().slice(0, max);

export async function probeExecutable(
  tool: ProbeTool,
  options: ProbeOptions = {},
): Promise<ProbeResult> {
  const started = Date.now();
  const ms = () => Date.now() - started;
  const spec = SPECS[tool];
  const env = options.env ?? process.env;
  let candidate: string;
  try {
    candidate = pathCandidates(tool, env)[0];
  } catch (e) {
    return {
      tool,
      status: "probe-failed",
      reason: `无法读取 PATH 环境（${(e as Error).name}）。`,
      ms: ms(),
    };
  }
  if (!candidate)
    return { tool, status: "not-found", ms: ms() };
  const skipDetail =
    "找到了这个启动器文件，但没有不经过 shell 的安全方式读取版本号；本次只确认了它存在。";
  let file = candidate;
  let args: readonly string[] = spec.args;
  if (/\.(cmd|bat)$/i.test(candidate)) {
    if (process.platform === "win32" && spec.viaNode) {
      const node = pathCandidates("node", env)[0];
      const script = path.join(
        path.dirname(candidate),
        spec.viaNode.scriptRelative,
      );
      if (node && fs.existsSync(script)) {
        file = node;
        args = [script, ...spec.args];
      } else
        return {
          tool,
          status: "found",
          path: candidate,
          ms: ms(),
          versionStatus: "skipped",
          versionDetail: skipDetail,
        };
    } else
      return {
        tool,
        status: "found",
        path: candidate,
        ms: ms(),
        versionStatus: "skipped",
        versionDetail: skipDetail,
      };
  }
  try {
    const { stdout, stderr } = await new Promise<{ stdout: string; stderr: string }>(
      (resolve, reject) => {
        const impl = options.execFileImpl ?? execFile;
        impl(
          file,
          [...args],
          {
            timeout: options.timeoutMs ?? PROBE_TIMEOUT_MS,
            windowsHide: true,
            maxBuffer: PROBE_OUTPUT_CAP,
          },
          (error, stdout, stderr) => {
            if (error)
              reject(Object.assign(error, { stdout, stderr }));
            else resolve({ stdout, stderr });
          },
        );
      },
    );
    const combined = spec.readsStderr ? `${stderr}\n${stdout}` : `${stdout}\n${stderr}`;
    const versionLine = combined
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => /\d+\.\d+/.test(l) && l.length <= 200);
    if (!versionLine)
      return {
        tool,
        status: "found",
        path: candidate,
        ms: ms(),
        versionStatus: "failed",
        versionDetail: `版本命令有输出但没有可辨认的版本号：${cap(combined)}`,
      };
    return {
      tool,
      status: "found",
      path: candidate,
      ms: ms(),
      version: cap(versionLine, 160),
      versionStatus: "ok",
    };
  } catch (e) {
    const err = e as Error & {
      killed?: boolean;
      code?: string;
      stdout?: string;
      stderr?: string;
    };
    if (err.killed || err.code === "ETIMEDOUT" || err.code === "ENOBUFS")
      return {
        tool,
        status: "found",
        path: candidate,
        ms: ms(),
        versionStatus: "failed",
        versionDetail:
          err.code === "ENOBUFS"
            ? "版本输出超过上限，进程已被终止；只保留截断信息。"
            : "版本命令超时，进程已被终止。",
      };
    return {
      tool,
      status: "found",
      path: candidate,
      ms: ms(),
      versionStatus: "failed",
      versionDetail: `版本命令执行失败（${err.code ?? err.name}）。`,
    };
  }
}

/** Runs a validated batch sequentially; the only entry the product exposes. */
export async function probeSystem(
  tools: ProbeTool[],
  options: ProbeOptions = {},
): Promise<ProbeResult[]> {
  const validated = parseProbeTools(tools);
  const results: ProbeResult[] = [];
  for (const tool of validated) {
    try {
      results.push(await probeExecutable(tool, options));
    } catch (e) {
      results.push({
        tool,
        status: "probe-failed",
        reason: `这次检查没有完成（${(e as Error).name ?? "未知错误"}）。`,
        ms: 0,
      });
    }
  }
  return results;
}
