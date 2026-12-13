import { spawn, execFileSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export interface EngineOptions {
  root: string;
  agentDir: string;
  model: string;
  logsDir: string;
  /** Tool allowlist passed as --tools. Empty array means "pass --no-tools". */
  tools?: string[];
  /**
   * Path to a system prompt file. Pi reads the file when the path exists and
   * this takes precedence over the agent-dir SYSTEM.md, so each role
   * (compiler, explorer, executor, judge) can run with its own contract while
   * sharing one agent dir and its credentials.
   */
  systemPrompt?: string;
  /** Extra CLI args, mainly for the smoke test. */
  extraArgs?: string[];
}

export interface RunEvent {
  type: string;
  [key: string]: unknown;
}

export interface RunResult {
  aborted: boolean;
  text: string;
  toolCalls: number;
}

interface CommandResponse {
  type: "response";
  id?: string;
  command?: string;
  success?: boolean;
  error?: string;
  data?: unknown;
}

/**
 * The Pi runtime shipped with Prompter, if npm installed one.
 * Exported so the CLI can report it without starting a model call.
 */
export function bundledPiCli(): string | null {
  // The package uses an import-only "exports" map, so resolve it by walking up
  // from this file instead of asking require.resolve for the bare specifier.
  let dir = import.meta.dirname;
  while (true) {
    const cli = path.join(
      dir,
      "node_modules",
      "@earendil-works",
      "pi-coding-agent",
      "dist",
      "bundle",
      "cli.js",
    );
    if (fs.existsSync(cli)) return cli;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function resolvePiCli(): { command: string; args: string[] } {
  const local = bundledPiCli();
  if (local) return { command: process.execPath, args: [local] };
  try {
    const out = execFileSync("where.exe", ["pi"], { encoding: "utf8", windowsHide: true });
    const line = out
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => /\.cmd$|\.ps1$/.test(l.toLowerCase()));
    if (line) {
      const npmRoot = path.dirname(line);
      const cli = path.join(
        npmRoot,
        "node_modules",
        "@earendil-works",
        "pi-coding-agent",
        "dist",
        "bundle",
        "cli.js",
      );
      if (fs.existsSync(cli)) return { command: process.execPath, args: [cli] };
    }
  } catch {
    // fall through to the shim
  }
  return { command: process.env.ComSpec ?? "cmd.exe", args: ["/c", "pi"] };
}

export class PiEngine {
  private child: ChildProcessWithoutNullStreams | null = null;
  private buffer = "";
  private nextId = 0;
  private pending = new Map<
    string,
    { resolve: (value: CommandResponse) => void; reject: (error: Error) => void }
  >();
  private listeners = new Set<(event: RunEvent) => void>();
  private logPath: string | null = null;
  private stderrTail: string[] = [];
  private readonly options: EngineOptions;

  constructor(options: EngineOptions) {
    this.options = options;
  }

  get running(): boolean {
    return this.child !== null;
  }

  get recentStderr(): string[] {
    return [...this.stderrTail];
  }

  onEvent(listener: (event: RunEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private ensureStarted(): void {
    if (this.child) return;

    const dir = this.options.logsDir;
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date()
      .toISOString()
      .replace(/[-:]/g, "")
      .replace("T", "-")
      .slice(0, 15);
    this.logPath = path.join(dir, `tui-${stamp}.log`);

    const cli = resolvePiCli();
    const args = [
      ...cli.args,
      "--mode",
      "rpc",
      "--agent-dir",
      this.options.agentDir,
      "--model",
      this.options.model,
      "--thinking",
      "off",
      "--approve",
      "--offline",
      "--no-session",
    ];
    const tools = this.options.tools ?? ["write"];
    if (tools.length === 0) args.push("--no-tools");
    else args.push("--tools", tools.join(","));
    if (this.options.systemPrompt) args.push("--system-prompt", this.options.systemPrompt);
    if (this.options.extraArgs) args.push(...this.options.extraArgs);

    const child = spawn(cli.command, args, {
      cwd: this.options.root,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      env: { ...process.env, NO_COLOR: "1", PI_OFFLINE: "1" },
    });

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => this.onStdout(chunk));
    child.stderr.on("data", (chunk: string) => this.onStderr(chunk));
    child.on("error", (error) => this.failAll(error));
    child.on("exit", (code, signal) => {
      const message = `Pi RPC exited (code=${code}, signal=${signal})`;
      this.appendLog(message);
      this.child = null;
      this.failAll(new Error(message));
      this.emit({ type: "engine_exit", code, signal, message });
    });

    this.child = child;
  }

  private appendLog(line: string): void {
    if (!this.logPath) return;
    try {
      fs.appendFileSync(this.logPath, line + "\n", "utf8");
    } catch {
      // logging must never break the UI
    }
  }

  private onStderr(chunk: string): void {
    for (const line of chunk.split(/\r?\n/)) {
      if (!line.trim()) continue;
      this.stderrTail.push(line);
      if (this.stderrTail.length > 80) this.stderrTail.shift();
      this.appendLog(line);
    }
  }

  private onStdout(chunk: string): void {
    this.buffer += chunk;
    let index = this.buffer.indexOf("\n");
    while (index >= 0) {
      const line = this.buffer.slice(0, index).replace(/\r$/, "");
      this.buffer = this.buffer.slice(index + 1);
      if (line.trim()) this.handleRecord(line);
      index = this.buffer.indexOf("\n");
    }
  }

  private handleRecord(line: string): void {
    let record: unknown;
    try {
      record = JSON.parse(line);
    } catch {
      this.appendLog("[non-json] " + line.slice(0, 200));
      return;
    }
    const rec = record as Record<string, unknown>;
    if (rec.type === "response") {
      const response = rec as unknown as CommandResponse;
      const id = response.id ?? "";
      const pending = this.pending.get(id);
      if (pending) {
        this.pending.delete(id);
        pending.resolve(response);
        return;
      }
    }
    this.emit(rec as RunEvent);
  }

  private emit(event: RunEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // a broken listener must not kill the stream
      }
    }
  }

  private failAll(error: Error): void {
    for (const [, pending] of this.pending) pending.reject(error);
    this.pending.clear();
  }

  private request(command: Record<string, unknown>, timeoutMs = 30000): Promise<CommandResponse> {
    this.ensureStarted();
    const id = `q${++this.nextId}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`RPC timeout after ${timeoutMs}ms: ${String(command.type)}`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      try {
        this.child!.stdin.write(JSON.stringify({ ...command, id }) + "\n", "utf8");
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  async newSession(): Promise<void> {
    const response = await this.request({ type: "new_session" }, 20000);
    if (!response.success) throw new Error(response.error ?? "new_session failed");
  }

  async abort(): Promise<void> {
    const response = await this.request({ type: "abort" }, 30000);
    if (!response.success) throw new Error(response.error ?? "abort failed");
  }

  async prompt(message: string, onEvent?: (event: RunEvent) => void): Promise<RunResult> {
    let text = "";
    let toolCalls = 0;
    let settled = false;
    let resolveSettle!: (result: RunResult) => void;
    const settlePromise = new Promise<RunResult>((resolve) => {
      resolveSettle = resolve;
    });

    const listener = (event: RunEvent) => {
      try {
        onEvent?.(event);
      } catch {
        // never let the UI callback break the protocol
      }
      if (event.type === "message_update") {
        const ame = event.assistantMessageEvent as
          | { type?: string; delta?: string }
          | undefined;
        if (ame?.type === "text_delta" && ame.delta) text += ame.delta;
      } else if (event.type === "tool_execution_start") {
        toolCalls++;
      } else if (event.type === "agent_settled") {
        if (settled) return;
        settled = true;
        resolveSettle({ aborted: Boolean(event.aborted), text, toolCalls });
      } else if (event.type === "engine_exit") {
        if (settled) return;
        settled = true;
        resolveSettle({ aborted: true, text, toolCalls });
      }
    };

    this.listeners.add(listener);
    try {
      const response = await this.request({ type: "prompt", message }, 30000);
      if (!response.success) {
        throw new Error(response.error ?? "prompt rejected");
      }
      return await settlePromise;
    } finally {
      this.listeners.delete(listener);
    }
  }

  dispose(): void {
    const child = this.child;
    this.child = null;
    if (!child) return;
    try {
      child.stdin.end();
    } catch {
      // already gone
    }
    // The app owns this child; do not leave a Pi process behind when the TUI
    // exits mid-run.
    try {
      child.kill();
    } catch {
      // ignore
    }
    this.failAll(new Error("engine disposed"));
  }
}
