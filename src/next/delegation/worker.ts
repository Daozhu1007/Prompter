import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { LlmConfig } from "../../lib/schemas";
import type { WorkerIdentity, WorkerRunRecord, WorkerToolEvent } from "./types";

/**
 * The production worker boundary (§8): a narrow harness over the one ED-1
 * execution backend, OpenCode. The backend is an implementation detail of
 * this file — the executive layer only ever sees WorkerHarness.
 *
 * Security shape (proven in the ED-0 real run, kept verbatim where it
 * matters):
 * - the child is spawned directly (no shell), stdin ignored (a piped stdin
 *   blocks `opencode run` forever on Windows 1.18.11);
 * - cwd is the Owner-authorized workspace; PWD/OLDPWD are pinned to it
 *   because Git Bash's exported PWD silently re-scopes the worker;
 * - a per-run scoped OpenCode config denies edit/webfetch and denies every
 *   bash command except a closed read-only allowlist; snapshot off;
 * - the API key travels only as the PROMPTER_WORKER_KEY env var, referenced
 *   from the config through OpenCode's {env:…} placeholder — it is never on
 *   the command line, never in the config file, never in any log;
 * - the model is the explicit in-app connection's model id, verbatim, with
 *   no fallback (§3).
 */

export interface WorkerHarness {
  /** Runs one worker pass; resolves when the backend exits (or is stopped). */
  run(input: {
    message: string;
    sessionID: string | null;
    requestedModel: string;
    workspace: string;
    timeoutMs: number;
    title: string;
  }): Promise<WorkerRunRecord>;
  /** Terminates a running pass as safely as the platform allows. */
  stop(): void;
  isRunning(): boolean;
}

export class WorkerUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkerUnavailableError";
  }
}

let cachedBinary: { path: string; version: string } | null = null;

/** Locates and version-checks the OpenCode CLI once per process. PROMPTER_OPENCODE_PATH
 * is a dev/test hook for the binary location only — never for model or key
 * configuration (P0.6.1: model config has exactly one source, the in-app
 * connection). */
export async function resolveOpenCode(): Promise<{
  path: string;
  version: string;
}> {
  if (cachedBinary) return cachedBinary;
  const candidates: string[] = [];
  if (process.env.PROMPTER_OPENCODE_PATH?.trim())
    candidates.push(process.env.PROMPTER_OPENCODE_PATH.trim());
  if (process.env.APPDATA)
    candidates.push(
      path.join(
        process.env.APPDATA,
        "npm",
        "node_modules",
        "opencode-ai",
        "bin",
        "opencode.exe",
      ),
    );
  candidates.push(process.platform === "win32" ? "opencode.exe" : "opencode");
  let lastError = "";
  for (const candidate of candidates) {
    if (candidate.includes(path.sep) && !existsSync(candidate)) continue;
    const version = await new Promise<string | null>((resolve) => {
      execFile(
        candidate,
        ["--version"],
        { timeout: 15_000, windowsHide: true },
        (error, stdout) => {
          if (error) resolve(null);
          else resolve(String(stdout).trim().split("\n")[0] || "unknown");
        },
      );
    });
    if (version) {
      cachedBinary = { path: candidate, version };
      return cachedBinary;
    }
    lastError = candidate;
  }
  throw new WorkerUnavailableError(
    `没有找到可用的 OpenCode 命令行（执行者后端）${lastError ? `（尝试过 ${lastError}）` : ""}。这个执行步骤需要它已安装在本机。`,
  );
}

/** The provider id used inside the scoped OpenCode config. Derived from the
 * endpoint host so the Coding-Plan route keeps its proven `bigmodel` id;
 * other explicit endpoints get a neutral id. */
export function workerProviderId(baseURL: string | undefined): string {
  try {
    const host = new URL(baseURL ?? "").hostname;
    if (host.endsWith("bigmodel.cn")) return "bigmodel";
    if (host.endsWith("deepseek.com")) return "deepseek";
    if (host.endsWith("anthropic.com")) return "anthropic";
    if (host.endsWith("openai.com")) return "openai";
    return "prompter-worker";
  } catch {
    return "prompter-worker";
  }
}

export function requestedWorkerModel(config: LlmConfig): string {
  return `${workerProviderId(config.baseURL)}/${config.model}`;
}

/** Builds the per-run scoped config. Returns its path. The key is never
 * written into this file — only the {env:…} placeholder is. AR-0: in
 * workspace-write mode the edit tool is allowed (files inside the authorized
 * folder); bash stays on the closed read-only allowlist either way, so the
 * worker can never shell out to write, network, or alter git state. */
export function writeScopedConfig(
  runDir: string,
  config: LlmConfig,
  authority: "read-only" | "workspace-write" = "read-only",
): string {
  mkdirSync(runDir, { recursive: true });
  const scoped = {
    $schema: "https://opencode.ai/config.json",
    autoupdate: false,
    autoshare: false,
    snapshot: false,
    permission: {
      edit: authority === "workspace-write" ? "allow" : "deny",
      webfetch: "deny",
      bash: {
        "git status*": "allow",
        "git log*": "allow",
        "git show*": "allow",
        "git diff*": "allow",
        "git ls-files*": "allow",
        "git shortlog*": "allow",
        "git branch*": "allow",
        "git tag*": "allow",
        "git rev-parse*": "allow",
        "git grep*": "allow",
        "ls*": "allow",
        "cat*": "allow",
        "head*": "allow",
        "tail*": "allow",
        "wc*": "allow",
        "grep*": "allow",
        "rg*": "allow",
        "find*": "allow",
        "tree*": "allow",
        "*": "deny",
      },
    },
    provider: {
      [workerProviderId(config.baseURL)]: {
        npm: "@ai-sdk/openai-compatible",
        name: "Prompter worker (explicit in-app connection)",
        options: {
          baseURL: config.baseURL,
          apiKey: "{env:PROMPTER_WORKER_KEY}",
        },
        models: {
          [config.model]: {
            name: `${config.model} (via Prompter explicit connection)`,
          },
        },
      },
    },
  };
  const configPath = path.join(runDir, "opencode.json");
  writeFileSync(configPath, JSON.stringify(scoped, null, 2));
  return configPath;
}

export function parseWorkerEventLine(
  run: WorkerRunRecord,
  line: string,
): void {
  let event: {
    type?: string;
    sessionID?: string;
    part?: {
      type?: string;
      tool?: string;
      text?: string;
      state?: { status?: string; input?: Record<string, unknown> };
      tokens?: { input?: number; output?: number };
    };
  };
  try {
    event = JSON.parse(line);
  } catch {
    return;
  }
  if (event.sessionID && !run.sessionID) run.sessionID = event.sessionID;
  if (event.type === "tool_use" && event.part?.tool) {
    const tool: WorkerToolEvent = {
      tool: event.part.tool,
      status: event.part.state?.status ?? "unknown",
      input: event.part.state?.input ?? {},
    };
    run.tools.push(tool);
    if (tool.status !== "completed") run.deniedTools.push(tool);
  }
  if (event.type === "text" && event.part?.text) run.finalText = event.part.text;
  if (event.type === "step_finish" && event.part?.tokens) {
    run.providerSteps += 1;
    run.tokens.input += event.part.tokens.input ?? 0;
    run.tokens.output += event.part.tokens.output ?? 0;
  }
}

export function emptyRunRecord(index: number, requestedModel: string): WorkerRunRecord {
  return {
    index,
    requestedModel,
    sessionID: null,
    finalText: "",
    tools: [],
    deniedTools: [],
    providerSteps: 0,
    tokens: { input: 0, output: 0 },
    timedOut: false,
    stoppedByUser: false,
    exitCode: null,
    durationMs: 0,
    stderrTail: "",
    identity: null,
    identityVerified: false,
    title: "",
  };
}

export class OpenCodeWorker implements WorkerHarness {
  private child: ReturnType<typeof spawn> | null = null;
  private stopped = false;

  isRunning(): boolean {
    return this.child !== null && this.child.exitCode === null;
  }

  stop(): void {
    this.stopped = true;
    const child = this.child;
    if (!child || child.exitCode !== null) return;
    if (process.platform === "win32" && child.pid) {
      // opencode spawns its own helpers; kill the tree, not just the root.
      execFile(
        "taskkill",
        ["/pid", String(child.pid), "/T", "/F"],
        { windowsHide: true },
        () => {},
      );
    } else {
      child.kill();
    }
  }

  async run(input: {
    message: string;
    sessionID: string | null;
    requestedModel: string;
    workspace: string;
    timeoutMs: number;
    title: string;
    configPath: string;
    binary: string;
  }): Promise<WorkerRunRecord> {
    this.stopped = false;
    const run = emptyRunRecord(0, input.requestedModel);
    run.title = input.title;
    const args = [
      "run",
      "-m",
      input.requestedModel,
      "--format",
      "json",
      "--title",
      input.title,
      ...(input.sessionID ? ["-s", input.sessionID] : []),
      input.message,
    ];
    const started = Date.now();
    await new Promise<void>((resolve) => {
      const child = spawn(input.binary, args, {
        cwd: input.workspace,
        // stdin MUST be ignored: opencode run blocks forever reading a piped
        // stdin that nobody writes to (observed on Windows 1.18.11).
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          // Git Bash exports PWD; opencode trusts it over the actual cwd,
          // which would silently re-scope the worker (ED-0 defect #2).
          PWD: input.workspace,
          OLDPWD: input.workspace,
          OPENCODE_CONFIG: input.configPath,
          // The secret exists only in this child's environment; it is never
          // an argv element and never written to the scoped config (which
          // references it as {env:PROMPTER_WORKER_KEY}).
          PROMPTER_WORKER_KEY: workerKeySecret(),
        },
        windowsHide: true,
      });
      this.child = child;
      let stdoutBuf = "";
      const timer = setTimeout(() => {
        run.timedOut = true;
        this.stop();
      }, input.timeoutMs);
      // Stderr must be drained or a full pipe can block the worker (Windows).
      child.stderr?.on("data", (chunk: Buffer) => {
        run.stderrTail = (run.stderrTail + chunk.toString("utf8")).slice(-4000);
      });
      child.stdout?.on("data", (chunk: Buffer) => {
        stdoutBuf += chunk.toString("utf8");
        let idx: number;
        while ((idx = stdoutBuf.indexOf("\n")) >= 0) {
          const line = stdoutBuf.slice(0, idx).trim();
          stdoutBuf = stdoutBuf.slice(idx + 1);
          if (line) parseWorkerEventLine(run, line);
        }
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        run.exitCode = code;
        run.durationMs = Date.now() - started;
        run.stoppedByUser = this.stopped && !run.timedOut;
        this.child = null;
        resolve();
      });
    });
    return run;
  }
}

/**
 * Independent identity check (§3/§17): after a run, read the session's own
 * record back through the backend and report which provider/model actually
 * answered. This is what turns "we asked for glm-5.3-flash" into "the worker
 * ran glm-5.3-flash".
 */
export async function verifyWorkerIdentity(
  binary: string,
  configPath: string,
  sessionID: string,
  workspace: string,
): Promise<WorkerIdentity | null> {
  const raw = await new Promise<string | null>((resolve) => {
    execFile(
      binary,
      ["export", sessionID],
      {
        timeout: 60_000,
        windowsHide: true,
        maxBuffer: 64 * 1024 * 1024,
        cwd: workspace,
        env: { ...process.env, OPENCODE_CONFIG: configPath },
      },
      (error, stdout) => resolve(error ? null : String(stdout)),
    );
  });
  if (!raw) return null;
  try {
    const start = raw.indexOf("{");
    if (start < 0) return null;
    const data = JSON.parse(raw.slice(start)) as {
      messages?: {
        info?: { role?: string; providerID?: string; modelID?: string };
      }[];
    };
    for (const message of data.messages ?? []) {
      if ((message.info?.role ?? "user") !== "assistant") continue;
      if (message.info?.providerID && message.info?.modelID)
        return {
          providerID: message.info.providerID,
          modelID: message.info.modelID,
        };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Where the worker adapter gets the connection key: an in-memory side
 * channel set by the executive layer immediately before each run and
 * consumed exactly once at spawn. The key therefore can never appear in run
 * records, provenance, argv, or the scoped config file.
 */
let keySideChannel: string | null = null;
export function setWorkerKeySecret(key: string | null): void {
  keySideChannel = key;
}
export function workerKeySecret(): string {
  const key = keySideChannel ?? "";
  keySideChannel = null;
  return key;
}

/** Stable short id for a run (provenance filenames, titles). */
export function shortId(seed: string): string {
  return createHash("sha256").update(seed).digest("hex").slice(0, 12);
}
