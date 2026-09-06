import { spawn, execFile, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";

import { BrowserWindow, Menu, app, dialog, ipcMain, shell } from "electron";

import {
  HARNESS_IDS,
  adapterFor,
  type HarnessId,
  type SpawnInput,
  type SpawnPlan,
} from "../src/lib/harness/adapters";
import { urlsInEvent, type TheaterEvent } from "../src/lib/harness/theater";
import { defaultWorkspacePath, yyyymmdd } from "../src/lib/harness/workspace";
import type { LlmConfig } from "../src/lib/types";

/*
 * v0.6 Pre-Agent desktop shell (S1). Responsibilities, strictly:
 *  - boot the existing Next server as a child and open a window on it
 *  - spawn/stream/kill the harness binary inside a workspace (S3) — the
 *    bridge ONLY; the agent loop belongs to the harness
 *  - watch the workspace and forward file events (S4)
 *  - open folders and preview windows (S4/S7)
 *
 * BYOK keys arrive with each spawn request from the renderer (they live in
 * the app's localStorage) and are used ONLY to build the child's env (S3).
 * They are never logged, never persisted by this process, and we never write
 * the user's harness config files.
 */

let PORT = 4517;
const HOST = "127.0.0.1";
const APP_ROOT = app.getAppPath();

let nextServer: ChildProcess | null = null;
let mainWindow: BrowserWindow | null = null;
let quitting = false;

console.log(`[main] booting from ${APP_ROOT}`);

type ActiveRun = {
  sessionId: string;
  harnessId: HarnessId;
  child: ChildProcess;
  parser: { parseLine(line: string): TheaterEvent[] };
  workspace: string;
  watcher: fs.FSWatcher | null;
  knownFiles: Set<string>;
  pendingFileEvents: Map<string, TheaterEvent>;
  flushTimer: NodeJS.Timeout | null;
  lastUrl: string | null;
};

/** Concurrency = 1 (S6): exactly one live harness child per app. */
let activeRun: ActiveRun | null = null;
/** Kept after exit so context-menu [Open preview] still works (S7). */
const lastUrls = new Map<string, string>();

// ---------------------------------------------------------------------------
// Port + Next server lifecycle
// ---------------------------------------------------------------------------

async function pickPort(): Promise<number> {
  const requested = Number(process.env.PROMPTER_PORT ?? "");
  if (Number.isInteger(requested) && requested > 0 && requested < 65536) return requested;
  for (let port = 4517; port < 4540; port += 1) {
    if (await isPortFree(port)) return port;
  }
  return 4517;
}

function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.once("listening", () => server.close(() => resolve(true)));
    server.listen(port, HOST);
  });
}

function waitForServer(port: number, timeoutMs = 120_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    const probe = () => {
      const socket = net.connect({ host: HOST, port });
      socket.once("connect", () => {
        socket.destroy();
        resolve(true);
      });
      socket.once("error", () => {
        socket.destroy();
        if (Date.now() > deadline) return resolve(false);
        setTimeout(probe, 500);
      });
    };
    probe();
  });
}

function startNextServer(): void {
  const nextBin = path.join(APP_ROOT, "node_modules", "next", "dist", "bin", "next");
  if (!fs.existsSync(nextBin)) {
    dialogError(`Next server entry not found:\n${nextBin}`);
    app.quit();
    return;
  }
  // Dev-mode shell (S1): the production packaging is a later milestone.
  nextServer = spawn(
    process.platform === "win32" ? "node.exe" : "node",
    [nextBin, "dev", "--port", String(PORT), "--hostname", HOST],
    { cwd: APP_ROOT, env: process.env, stdio: ["ignore", "pipe", "pipe"] },
  );
  console.log(`[main] next dev spawned on :${PORT} (pid ${nextServer.pid})`);
  nextServer.stdout?.on("data", (chunk: Buffer) => process.stdout.write(`[next] ${chunk}`));
  nextServer.stderr?.on("data", (chunk: Buffer) => process.stderr.write(`[next] ${chunk}`));
  nextServer.on("error", (error) => {
    console.error(`[main] next dev spawn error: ${error.message}`);
    dialogError(`Failed to start the Prompter server: ${error.message}`);
    app.quit();
  });
  nextServer.on("exit", (code) => {
    console.log(`[main] next dev exited (code ${code})`);
    nextServer = null;
    if (!quitting) {
      dialogError(`The Prompter server exited unexpectedly (code ${code}).`);
      app.quit();
    }
  });
}

function dialogError(message: string): void {
  dialog.showErrorBox("Prompter", message);
}

// ---------------------------------------------------------------------------
// Harness runs (S3/S5/S6)
// ---------------------------------------------------------------------------

function resolveBinary(bin: string): Promise<string | null> {
  const finder = process.platform === "win32" ? "where" : "which";
  return new Promise((resolve) => {
    execFile(finder, [bin], { timeout: 5000 }, (error, stdout) => {
      if (error) return resolve(null);
      const lines = String(stdout)
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      // `where` lists the extensionless Git-Bash shim first (a node script
      // Windows cannot spawn) before the .cmd/.exe — prefer spawnable ones.
      const spawnable = lines.find((line) => /\.(exe|cmd|bat)$/i.test(line));
      resolve(spawnable ?? lines[0] ?? null);
    });
  });
}

function probeVersion(resolved: string): Promise<string> {
  // Newer Node refuses to execFile .cmd shims directly (CVE-2024-27980).
  const viaShell = process.platform === "win32" && /\.(cmd|bat)$/i.test(resolved);
  const command = viaShell ? (process.env.ComSpec ?? "cmd.exe") : resolved;
  const args = viaShell ? ["/d", "/s", "/c", resolved, "--version"] : ["--version"];
  return new Promise((resolve) => {
    execFile(command, args, { timeout: 8000 }, (error, stdout) => {
      if (error) return resolve("");
      resolve(String(stdout).trim().split(/\r?\n/)[0] ?? "");
    });
  });
}

type SpawnRequest = {
  sessionId: string;
  harnessId: HarnessId;
  artifactText: string;
  slug: string;
  workspacePath?: string | null;
  llmConfig: unknown;
};

type SpawnResult =
  | { ok: true; workspacePath: string }
  | { ok: false; code: "busy" | "harness-not-found" | "io-error" | "bad-request"; message?: string };

function asLlmConfig(raw: unknown): LlmConfig | null {
  if (typeof raw !== "object" || raw === null) return null;
  const candidate = raw as Record<string, unknown>;
  if (
    typeof candidate.provider !== "string" ||
    typeof candidate.model !== "string" ||
    typeof candidate.apiKey !== "string"
  ) {
    return null;
  }
  const config: LlmConfig = {
    provider: candidate.provider as LlmConfig["provider"],
    model: candidate.model,
    apiKey: candidate.apiKey,
  };
  if (typeof candidate.baseURL === "string") config.baseURL = candidate.baseURL;
  return config;
}

/** Only the injected env keys travel with the plan; they are never logged. */
function buildChildSpawn(plan: SpawnPlan, resolved: string) {
  const viaShell = process.platform === "win32" && /\.(cmd|bat)$/i.test(resolved);
  const command = viaShell ? (process.env.ComSpec ?? "cmd.exe") : resolved;
  const args = viaShell ? ["/d", "/s", "/c", resolved, ...plan.args] : plan.args;
  return { command, args, env: plan.env, cwd: plan.cwd, stdin: plan.stdin };
}

function sendEvent(sessionId: string, event: TheaterEvent): void {
  mainWindow?.webContents.send("theater:event", { sessionId, event });
}

function flushFileEvents(run: ActiveRun): void {
  run.flushTimer = null;
  for (const event of run.pendingFileEvents.values()) {
    sendEvent(run.sessionId, event);
  }
  run.pendingFileEvents.clear();
}

function startWatcher(run: ActiveRun): void {
  const JUNK = /^(\.git|node_modules|\.next|\.prompter)[\\/]/;
  try {
    run.watcher = fs.watch(run.workspace, { recursive: true }, (eventType, rawName) => {
      if (!rawName) return;
      const rel = path.normalize(String(rawName)).replace(/\\/g, "/");
      if (!rel || rel.endsWith("/") || JUNK.test(rel)) return;
      const absolute = path.join(run.workspace, rel);
      let change: "add" | "change" | "unlink";
      if (eventType === "rename") {
        let exists = false;
        try {
          exists = fs.statSync(absolute).isFile();
        } catch {
          exists = false;
        }
        if (!exists) {
          if (!run.knownFiles.has(rel)) return;
          run.knownFiles.delete(rel);
          change = "unlink";
        } else {
          change = run.knownFiles.has(rel) ? "change" : "add";
          run.knownFiles.add(rel);
        }
      } else {
        if (!run.knownFiles.has(rel)) return;
        change = "change";
      }
      run.pendingFileEvents.set(rel, { kind: "file", path: rel, change, ts: Date.now() });
      if (!run.flushTimer) run.flushTimer = setTimeout(() => flushFileEvents(run), 120);
    });
  } catch {
    sendEvent(run.sessionId, {
      kind: "status",
      level: "warn",
      message: "Workspace file watching is unavailable on this platform.",
      ts: Date.now(),
    });
  }
}

function stopWatcher(run: ActiveRun): void {
  run.watcher?.close();
  run.watcher = null;
  if (run.flushTimer) clearTimeout(run.flushTimer);
}

function killProcessTree(child: ChildProcess): void {
  if (child.pid == null || child.exitCode !== null) return;
  if (process.platform === "win32") {
    execFile("taskkill", ["/pid", String(child.pid), "/T", "/F"], { timeout: 5000 }, () => {});
  } else {
    child.kill("SIGTERM");
    setTimeout(() => child.kill("SIGKILL"), 3000);
  }
}

async function handleSpawnHarness(request: SpawnRequest): Promise<SpawnResult> {
  if (activeRun) {
    return { ok: false, code: "busy", message: "One agent run is already active (concurrency = 1)." };
  }
  if (!HARNESS_IDS.includes(request.harnessId)) return { ok: false, code: "bad-request" };

  const adapter = adapterFor(request.harnessId);
  const resolved = await resolveBinary(adapter.binary);
  if (!resolved) {
    return { ok: false, code: "harness-not-found", message: `${adapter.label} was not found on PATH.` };
  }

  let workspace: string;
  try {
    workspace = request.workspacePath
      ? path.normalize(request.workspacePath)
      : path.normalize(
          defaultWorkspacePath(os.homedir(), request.slug, yyyymmdd(new Date())),
        );
    fs.mkdirSync(workspace, { recursive: true });
  } catch (error) {
    return { ok: false, code: "io-error", message: String(error) };
  }

  // opencode takes the task as an argv message, but Windows spawns its .cmd
  // shim through cmd.exe, where a multi-line argv argument is torn apart at
  // the first newline (losing the --format json flags). The task therefore
  // ALWAYS rides a workspace file; the argv message is a single-line pointer.
  let taskFile: string | undefined;
  try {
    if (request.harnessId === "opencode") {
      taskFile = ".prompter/task.md";
      fs.mkdirSync(path.join(workspace, ".prompter"), { recursive: true });
      fs.writeFileSync(path.join(workspace, taskFile), request.artifactText, "utf8");
    }
  } catch (error) {
    return { ok: false, code: "io-error", message: String(error) };
  }

  const spawnInput: SpawnInput = {
    artifactText: request.artifactText,
    workspace,
    config: asLlmConfig(request.llmConfig),
    slug: request.slug,
    ...(taskFile ? { taskFile } : {}),
  };
  const plan = adapter.buildSpawn(spawnInput);
  const { command, args, env, cwd, stdin } = buildChildSpawn(plan, resolved);

  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });

  const run: ActiveRun = {
    sessionId: request.sessionId,
    harnessId: request.harnessId,
    child,
    parser: adapter.createParser(),
    workspace,
    watcher: null,
    knownFiles: new Set(),
    pendingFileEvents: new Map(),
    flushTimer: null,
    lastUrl: null,
  };
  activeRun = run;
  startWatcher(run);

  const forward = (lines: readline.Interface, source: "stdout" | "stderr") => {
    lines.on("line", (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      if (source === "stdout") {
        for (const event of run.parser.parseLine(trimmed)) {
          if (event.kind === "text" || event.kind === "thinking" || event.kind === "tool") {
            for (const url of urlsInEvent(event)) {
              if (run.lastUrl !== url) {
                run.lastUrl = url;
                sendEvent(run.sessionId, { kind: "url", url, ts: Date.now() });
              }
            }
          }
          sendEvent(run.sessionId, event);
        }
      } else {
        sendEvent(run.sessionId, {
          kind: "status",
          level: "info",
          message: trimmed.length > 300 ? `${trimmed.slice(0, 300)}…` : trimmed,
          ts: Date.now(),
        });
      }
    });
  };
  forward(readline.createInterface({ input: child.stdout ?? process.stdin }), "stdout");
  forward(readline.createInterface({ input: child.stderr ?? process.stdin }), "stderr");

  if (stdin) child.stdin?.write(stdin);
  child.stdin?.end();

  child.on("exit", (code, signal) => {
    stopWatcher(run);
    if (run.lastUrl) lastUrls.set(run.sessionId, run.lastUrl);
    if (activeRun === run) activeRun = null;
    sendEvent(run.sessionId, {
      kind: "status",
      level: code === 0 ? "info" : "warn",
      message:
        code === 0
          ? "Run finished."
          : `Process exited (code ${code ?? "null"}${signal ? `, signal ${signal}` : ""}).`,
      ts: Date.now(),
    });
    mainWindow?.webContents.send("theater:exit", {
      sessionId: run.sessionId,
      code,
      signal,
    });
  });
  child.on("error", (error) => {
    // Spawn failures (ENOENT…) emit "error" but never "exit" — clean the run
    // up here too, or the concurrency slot stays occupied forever.
    console.error(`[main] harness process error: ${error.message}`);
    stopWatcher(run);
    if (run.lastUrl) lastUrls.set(run.sessionId, run.lastUrl);
    if (activeRun === run) activeRun = null;
    sendEvent(run.sessionId, {
      kind: "status",
      level: "error",
      message: `Failed to run harness: ${error.message}`,
      ts: Date.now(),
    });
    mainWindow?.webContents.send("theater:exit", {
      sessionId: run.sessionId,
      code: null,
      signal: null,
    });
  });

  sendEvent(run.sessionId, {
    kind: "status",
    level: "info",
    message: `Ignited ${adapter.label} in ${workspace}`,
    ts: Date.now(),
  });

  return { ok: true, workspacePath: workspace };
}

// ---------------------------------------------------------------------------
// IPC contract (S1)
// ---------------------------------------------------------------------------

function registerIpc(): void {
  ipcMain.handle("prompter:bootstrap", () => ({
    platform: process.platform,
    version: app.getVersion(),
    homeDir: os.homedir(),
  }));

  // v0.9 desktop polish: the renderer drives the window background so the
  // native surface matches the app theme from the first paint onward.
  ipcMain.on("prompter:set-theme", (_event, theme: unknown) => {
    if (!mainWindow) return;
    mainWindow.setBackgroundColor(theme === "dark" ? "#212121" : "#f7f9f9");
  });

  ipcMain.handle("prompter:default-workspace", (_event, slug: unknown) => {
    const safeSlug = typeof slug === "string" && slug ? slug : "workspace";
    return path.normalize(defaultWorkspacePath(os.homedir(), safeSlug, yyyymmdd(new Date())));
  });

  ipcMain.handle("prompter:pick-folder", async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow as BrowserWindow, {
      properties: ["openDirectory", "createDirectory"],
    });
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
  });

  // v0.6.1 sidebar v3 (A2): register an EXISTING folder as a known workspace —
  // openDirectory without createDirectory; nothing is ever created on disk.
  ipcMain.handle("prompter:pick-workspace-folder", async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow as BrowserWindow, {
      title: "Open existing workspace",
      properties: ["openDirectory"],
    });
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
  });

  ipcMain.handle("prompter:detect-harnesses", async () => {
    const detections = await Promise.all(
      HARNESS_IDS.map(async (id) => {
        const adapter = adapterFor(id);
        const resolved = await resolveBinary(adapter.binary);
        return {
          id,
          label: adapter.label,
          binary: adapter.binary,
          found: Boolean(resolved),
          version: resolved ? await probeVersion(resolved) : "",
        };
      }),
    );
    return detections;
  });

  ipcMain.handle("prompter:spawn-harness", (_event, request: SpawnRequest) =>
    handleSpawnHarness(request),
  );

  ipcMain.handle("prompter:kill-harness", (_event, sessionId: string) => {
    if (!activeRun || activeRun.sessionId !== sessionId) return { ok: false };
    sendEvent(sessionId, {
      kind: "status",
      level: "warn",
      message: "Stopped by user.",
      ts: Date.now(),
    });
    killProcessTree(activeRun.child);
    return { ok: true };
  });

  ipcMain.handle("prompter:running-harnesses", () =>
    activeRun ? [activeRun.sessionId] : [],
  );

  ipcMain.handle("prompter:open-path", (_event, target: string) => {
    if (typeof target !== "string" || !target) return false;
    void shell.openPath(target);
    return true;
  });

  ipcMain.handle(
    "prompter:open-preview",
    (_event, payload: { sessionId: string; url?: string | null }) => {
      const url = payload?.url || lastUrls.get(payload?.sessionId ?? "") || null;
      if (!url || !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d+/.test(url)) return false;
      const preview = new BrowserWindow({
        width: 1024,
        height: 720,
        title: "Prompter Preview",
      });
      void preview.loadURL(url);
      return true;
    },
  );
}

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------

/**
 * v0.9 desktop polish: replace Electron's default File/Edit/View/Window/Help
 * menu with the small set a focused tool actually needs — clipboard roles
 * (Windows inputs rely on them), zoom, reload and devtools. No Prompter
 * domain items live in the menu; everything stays in the UI.
 */
function installMinimalMenu(): void {
  const menu = Menu.buildFromTemplate([
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  void app.whenReady().then(async () => {
    console.log("[main] app ready");
    PORT = await pickPort();
    console.log(`[main] port ${PORT}`);
    registerIpc();
    installMinimalMenu();
    startNextServer();
    void waitForServer(PORT).then((ready) => {
      console.log(`[main] server ready=${ready}`);
      if (!ready) {
        dialogError(`The Prompter server did not become ready on port ${PORT}.`);
        app.quit();
        return;
      }
      console.log("[main] creating window");
      mainWindow = new BrowserWindow({
        width: 1320,
        height: 860,
        minWidth: 720,
        title: "Prompter",
        // Dark canvas tone; the renderer corrects it to the resolved theme
        // via prompter:set-theme right after boot.
        backgroundColor: "#212121",
        webPreferences: {
          preload: path.join(__dirname, "preload.js"),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });
      void mainWindow.loadURL(`http://${HOST}:${PORT}`);
      console.log("[main] window created, loading URL");
      mainWindow.webContents.on("did-finish-load", () => console.log("[main] page loaded"));
      mainWindow.webContents.on("did-fail-load", (_e, code, desc) =>
        console.error(`[main] page failed to load: ${code} ${desc}`),
      );
      mainWindow.on("closed", () => {
        console.log("[main] window closed");
        mainWindow = null;
      });
    });
  });

  app.on("window-all-closed", () => {
    app.quit();
  });

  app.on("before-quit", () => {
    quitting = true;
    if (activeRun) {
      stopWatcher(activeRun);
      killProcessTree(activeRun.child);
      activeRun = null;
    }
    if (nextServer) {
      if (process.platform === "win32" && nextServer.pid != null) {
        execFile("taskkill", ["/pid", String(nextServer.pid), "/T", "/F"], { timeout: 5000 }, () => {});
      } else {
        nextServer.kill("SIGTERM");
      }
      nextServer = null;
    }
  });
}
