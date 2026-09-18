import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from "electron";
import { spawn, execFile, type ChildProcess } from "node:child_process";
import net from "node:net";
import fs from "node:fs";
import path from "node:path";
import { LocalMaterials } from "../src/next/local";
import { answer, decide } from "../src/next/assistant";
import { providerState, resolveConnection } from "../src/next/connection";
import { probeSystem } from "../src/next/system-probe";
import { DelegationManager } from "../src/next/delegation/executive";
import { GoalStore } from "../src/next/steward/store";
import { decideSteward, sanitizeOutcome } from "../src/next/steward/steward";
import type { GoalMoveOutcome } from "../src/next/steward/types";
import type { IntelligenceStatus } from "../src/next/types";
import {
  sanitizeMoveContext,
} from "../src/next/first-move";
import type { MoveContext, ProviderSettings } from "../src/next/types";

// Independent entry: no legacy harness IPC or AUQ runtime is loaded.
const ROOT = path.resolve(__dirname, "../..");
const HOST = "127.0.0.1";
// The one place model-call parameters are named (P0.6 §26/§29): both the
// First-Move decision and ordinary answers use ONLY the explicit in-app
// connection (P0.6.1) with thinking explicitly off; extraction and probes
// never touch a model.
const STATUS = {
  thinking: "off（显式关闭）",
  timeouts: { firstMoveMs: 30_000, adviceMs: 25_000, probeMs: 5_000 },
  outputTokens: { firstMove: 1000, advice: 1200 },
  docExtraction: "本地确定性提取，不经过任何模型",
  systemProbe: "确定性只读探测，不经过任何模型",
};

/** origin + path only; userinfo, query strings and fragments never leave. */
function sanitizeEndpoint(raw?: string): string | undefined {
  if (!raw?.trim()) return undefined;
  try {
    const url = new URL(raw);
    return `${url.origin}${url.pathname}`.replace(/\/+$/, "") || url.origin;
  } catch {
    return "（无法解析的本地地址，已省略）";
  }
}

async function intelligenceStatus(
  settings: ProviderSettings,
): Promise<IntelligenceStatus> {
  const resolved = resolveConnection(settings);
  if (resolved.status === "none") return { available: false };
  const { config, source } = resolved;
  return {
    available: true,
    provider: config.provider,
    model: config.model,
    endpoint: sanitizeEndpoint(config.baseURL),
    source,
    ...STATUS,
  };
}
app.setName("Prompter Next AR-0");
const dataPath = process.env.PROMPTER_NEXT_DATA_DIR
  ? path.resolve(process.env.PROMPTER_NEXT_DATA_DIR)
  : path.join(app.getPath("appData"), "Prompter Next P0");
fs.mkdirSync(dataPath, { recursive: true });
app.setPath("userData", dataPath);
const local = new LocalMaterials(
  path.join(app.getPath("userData"), "receipts"),
);
// ED-1 executive loop: one manager per app, its task state and provenance
// under userData/delegation/. Restored at boot (§19) — shown, never resumed.
// AR-0: the native folder dialog is the permission boundary for BOTH
// authority levels; the write level changes the copy, not the mechanism.
const delegation = new DelegationManager({
  delegationDir: path.join(app.getPath("userData"), "delegation"),
  pickWorkspace: async (authority: "read-only" | "workspace-write") => {
    const result = await dialog.showOpenDialog(window!, {
      title:
        authority === "workspace-write"
          ? "授权写入项目文件夹 · 开始前的状态会被记录，可一键恢复"
          : "授权查看项目文件夹 · 只读，不改动任何文件",
      message:
        authority === "workspace-write"
          ? "Prompter 要派执行者在这个文件夹里动手做出/修改东西；执行者不能联网、不能装依赖、只能活动在这个文件夹里。选择文件夹即授权。"
          : "Prompter 要派执行者只读检查这个项目；选择文件夹即授权。",
      properties: ["openDirectory"],
    });
    return result.canceled || !result.filePaths[0]
      ? null
      : result.filePaths[0];
  },
});
delegation.restore();
// GS-0 goal stewardship: one persistent goal record, restored at boot
// (§19/§22) — shown honestly, never resumed.
const goalStore = new GoalStore(path.join(app.getPath("userData"), "goal"));
goalStore.restore();
let server: ChildProcess | undefined;
let window: BrowserWindow | undefined;
let closing = false;
let origin = "";

async function port(): Promise<number> {
  for (let p = 4617; p < 4650; p++) {
    const free = await new Promise<boolean>((resolve) => {
      const s = net.createServer();
      s.once("error", () => resolve(false));
      s.listen(p, HOST, () => s.close(() => resolve(true)));
    });
    if (free) return p;
  }
  throw new Error("本地端口暂时不可用。");
}
function register(): void {
  const handle = (name: string, fn: (...args: never[]) => unknown) =>
    ipcMain.handle(name, (event, ...args) => {
      if (
        !window ||
        event.sender !== window.webContents ||
        event.senderFrame !== window.webContents.mainFrame ||
        event.senderFrame.url !== `${origin}/next`
      )
        throw new Error("无效的本地权限请求。");
      return fn(...(args as never[]));
    });
  handle("next:select", async (kind: string) => {
    if (kind !== "folder" && kind !== "files")
      throw new Error("请选择文件或文件夹。");
    const result = await dialog.showOpenDialog(window!, {
      title: "选择这件事需要的材料 · 只读查看",
      properties:
        kind === "folder" ? ["openDirectory"] : ["openFile", "multiSelections"],
    });
    return result.canceled ? null : local.select(result.filePaths);
  });
  handle("next:revoke", (id: string) => local.revoke(id));
  handle("next:inspect", (id: string, goal: string) => {
    if (typeof goal !== "string" || goal.length > 8000)
      throw new Error("目标文字过长，请缩短后重试。");
    return local.inspect(id, goal);
  });
  handle("next:preview", (id: string, proposal: string) =>
    local.preview(id, proposal),
  );
  handle("next:execute", (id: string, confirmed: boolean) =>
    local.execute(id, confirmed),
  );
  handle("next:receipts", () => local.receipts());
  handle("next:open-receipt", async (id: string) => {
    const error = await shell.openPath(await local.receiptFolder(id));
    if (error) throw new Error("系统未能打开收据文件夹。");
  });
  handle(
    "next:answer",
    (
      goal: string,
      settings: ProviderSettings,
      id?: string,
      share?: boolean,
    ) => {
      if (typeof goal !== "string" || goal.length > 8000)
        throw new Error("目标文字过长。");
      if (id && share !== true) throw new Error("请先确认本次要发送的摘录。");
      return answer(goal, settings, id ? local.inspection(id) : undefined);
    },
  );
  // The decision layer sees a bounded context — never paths, never excerpts.
  handle(
    "next:first-move",
    (rawContext: MoveContext, settings: ProviderSettings) => {
      const context = sanitizeMoveContext(rawContext);
      return decide(context, settings);
    },
  );
  handle("next:provider-state", (settings: ProviderSettings) =>
    providerState(settings),
  );
  // System inspection: the bridge passes tool names; the main process maps
  // them mechanically against the closed allowlist and runs product-fixed
  // probes. Arguments are never accepted across this boundary (§15/§16/§35).
  handle("next:probe", (tools: unknown) => probeSystem(tools as never));
  handle("next:intelligence-status", (settings: ProviderSettings) =>
    intelligenceStatus(settings),
  );
  // ED-1 executive loop. The manager enforces: explicit connection only,
  // read-only workspace authority via the native picker, one redelegation
  // max, model-propagation STOP, honest stop/provenance.
  handle(
    "next:delegate-start",
    (
      goal: string,
      settings: ProviderSettings,
      ownerWording?: string,
      authority?: string,
    ) => {
      if (typeof goal !== "string" || goal.length > 8000)
        throw new Error("目标文字过长，请缩短后重试。");
      if (authority !== undefined && authority !== "read-only" && authority !== "workspace-write")
        throw new Error("未知的执行权限。");
      try {
        fs.appendFileSync(
          path.join(ROOT, ".p0-local", "ed1-debug-ipc.log"),
          JSON.stringify({ goal, ownerWording, authority }) + "\n",
        );
      } catch {}
      return delegation.start(
        goal,
        settings,
        ownerWording,
        authority === "workspace-write" ? "workspace-write" : "read-only",
      );
    },
  );
  handle("next:delegate-state", () => delegation.publicState());
  handle("next:delegate-stop", () => delegation.stop());
  handle("next:delegate-answer", (choice: string) => {
    if (choice !== "A" && choice !== "B") throw new Error("请选择一个选项。");
    return delegation.answerGate(choice);
  });
  handle("next:delegate-dismiss", () => delegation.dismiss());
  // AR-0: restore the authorized folder to the recorded baseline. The
  // manager refuses anything that is not a finished write-mode run with a
  // verified reversible baseline.
  handle("next:delegate-revert", () => delegation.revert());
  // AR-1b: open the authorized folder / the produced artifact. The manager
  // resolves and validates the path; the shell call never receives a
  // renderer-supplied path.
  handle("next:delegate-open", async (target: string) => {
    if (target !== "folder" && target !== "artifact")
      throw new Error("未知的打开目标。");
    const resolved = delegation.openTarget(target);
    if (!resolved.ok) throw new Error(resolved.reason);
    const error = await shell.openPath(resolved.path);
    if (error) throw new Error("系统未能打开这个位置。");
  });
  // AR-1b: record the Owner's acceptance of the produced result. This is
  // the only "accepted" the product ever records (§14).
  handle("next:delegate-accept", () => delegation.accept());
  // GS-0 goal stewardship. The goal record lives here, not in the renderer:
  // the original Owner wording is written once (§22), decisions and outcomes
  // are recorded with their guard notes, and restore never resumes work.
  handle("next:goal-state", () => goalStore.current());
  handle("next:goal-begin", (text: string, firstMove?: unknown) => {
    if (typeof text !== "string" || !text.trim())
      throw new Error("先说一说想做成什么。");
    if (text.length > 8000) throw new Error("输入过长，请缩短后重试。");
    const move =
      firstMove && typeof firstMove === "object"
        ? (firstMove as {
            move?: unknown;
            understoodGoal?: unknown;
            response?: unknown;
            settlesGoal?: unknown;
            humanQuestion?: unknown;
            materialRequest?: unknown;
          })
        : undefined;
    return goalStore.begin(
      text,
      move && typeof move.move === "string"
        ? {
            move: move.move,
            understoodGoal:
              typeof move.understoodGoal === "string" ? move.understoodGoal : "",
            response: typeof move.response === "string" ? move.response : "",
            settlesGoal: move.settlesGoal === true ? true : move.settlesGoal === false ? false : undefined,
            humanQuestion:
              typeof move.humanQuestion === "string" ? move.humanQuestion : undefined,
            materialRequest:
              move.materialRequest &&
              typeof move.materialRequest === "object" &&
              typeof (move.materialRequest as { reason?: unknown }).reason === "string"
                ? { reason: (move.materialRequest as { reason: string }).reason }
                : undefined,
          }
        : undefined,
    );
  });
  handle("next:goal-clear", () => goalStore.clear());
  handle(
    "next:steward-outcome",
    (
      settings: ProviderSettings,
      rawOutcome: GoalMoveOutcome,
      opts: { newEpisode?: boolean; materialAttached?: boolean },
    ) => {
      const outcome = sanitizeOutcome(rawOutcome);
      if (!outcome) throw new Error("这一步的结果没有记录成功，请重试。");
      return decideSteward(goalStore, settings, outcome, {
        newEpisode: opts?.newEpisode === true,
        materialAttached: opts?.materialAttached === true,
      });
    },
  );
}
async function ready(url: string): Promise<void> {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (r.ok) return;
    } catch {
      /* server booting */
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error("本地页面启动超时。请关闭其他开发实例后重试。");
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    window?.restore();
    window?.focus();
  });
  void app
    .whenReady()
    .then(async () => {
      const p = await port();
      origin = `http://${HOST}:${p}`;
      // Same practical local Next runtime as legacy, independent page and bridge.
      const production = fs.existsSync(path.join(ROOT, ".next", "BUILD_ID"));
      server = spawn(
        process.platform === "win32" ? "node.exe" : "node",
        [
          path.join(ROOT, "node_modules/next/dist/bin/next"),
          production ? "start" : "dev",
          "--hostname",
          HOST,
          "--port",
          String(p),
        ],
        { cwd: ROOT, windowsHide: true, stdio: "ignore" },
      );
      server.on("error", () => {
        dialog.showErrorBox(
          "Prompter Next P0",
          "无法启动本地服务，请确认 Node.js 可用。",
        );
        app.quit();
      });
      server.on("exit", () => {
        if (!closing) {
          dialog.showErrorBox(
            "Prompter Next P0",
            "本地服务已停止，请重新启动。",
          );
          app.quit();
        }
      });
      await ready(`${origin}/next`);
      register();
      Menu.setApplicationMenu(
        Menu.buildFromTemplate([
          {
            label: "编辑",
            submenu: [
              { role: "undo" },
              { role: "redo" },
              { role: "cut" },
              { role: "copy" },
              { role: "paste" },
              { role: "selectAll" },
            ],
          },
          {
            label: "显示",
            submenu: [
              { role: "resetZoom" },
              { role: "zoomIn" },
              { role: "zoomOut" },
              { role: "toggleDevTools" },
            ],
          },
        ]),
      );
      window = new BrowserWindow({
        width: 1160,
        height: 850,
        minWidth: 600,
        minHeight: 620,
        title: "Prompter Next AR-0",
        backgroundColor: "#f7f6f2",
        webPreferences: {
          preload: path.join(__dirname, "next-preload.js"),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          webSecurity: true,
        },
      });
      window.webContents.setWindowOpenHandler(({ url }) => {
        // Renderer links can open only the offline direct-answer allowlist.
        if (url === "https://www.deepseek.com/") void shell.openExternal(url);
        return { action: "deny" };
      });
      window.webContents.on("will-navigate", (event, url) => {
        if (url !== `${origin}/next`) event.preventDefault();
      });
      window.webContents.session.setPermissionRequestHandler(
        (_web, _permission, callback) => callback(false),
      );
      await window.loadURL(`${origin}/next`);
    })
    .catch(() => {
      dialog.showErrorBox(
        "Prompter Next P0",
        "启动没有完成。请确认依赖已安装，并运行 npm run build 后重试。",
      );
      app.quit();
    });
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", () => {
    closing = true;
    // §16: quitting the app must never leave an invisible worker running.
    delegation.stop();
    if (server?.pid && process.platform === "win32")
      execFile(
        "taskkill",
        ["/pid", String(server.pid), "/T", "/F"],
        { windowsHide: true },
        () => {},
      );
    else server?.kill();
  });
}
