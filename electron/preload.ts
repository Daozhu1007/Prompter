import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";

/*
 * v0.6 preload (S1): the ONLY bridge between the Next renderer and the main
 * process. Exposed as window.__PROMPTER_DESKTOP__; its absence is how the
 * web build detects web mode (S1 — web stays working unchanged).
 */

const DESKTOP_API = {
  bootstrap: () => ipcRenderer.invoke("prompter:bootstrap"),
  defaultWorkspacePath: (slug: string) => ipcRenderer.invoke("prompter:default-workspace", slug),
  pickFolder: () => ipcRenderer.invoke("prompter:pick-folder"),
  // v0.6.1 sidebar v3 (A2): openDirectory-only picker for known workspaces.
  pickWorkspaceFolder: () => ipcRenderer.invoke("prompter:pick-workspace-folder"),
  detectHarnesses: () => ipcRenderer.invoke("prompter:detect-harnesses"),
  spawnHarness: (request: unknown) => ipcRenderer.invoke("prompter:spawn-harness", request),
  killHarness: (sessionId: string) => ipcRenderer.invoke("prompter:kill-harness", sessionId),
  runningHarnesses: () => ipcRenderer.invoke("prompter:running-harnesses"),
  openPath: (target: string) => ipcRenderer.invoke("prompter:open-path", target),
  openPreview: (sessionId: string, url?: string | null) =>
    ipcRenderer.invoke("prompter:open-preview", { sessionId, url }),
  // v0.9 desktop polish: the renderer reports the resolved theme so the
  // native window background always matches (fire-and-forget).
  setTheme: (theme: "light" | "dark") => ipcRenderer.send("prompter:set-theme", theme),
  onTheaterEvent: (callback: (payload: unknown) => void) => {
    const listener = (_event: IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on("theater:event", listener);
    return () => ipcRenderer.removeListener("theater:event", listener);
  },
  onTheaterExit: (callback: (payload: unknown) => void) => {
    const listener = (_event: IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on("theater:exit", listener);
    return () => ipcRenderer.removeListener("theater:exit", listener);
  },
};

contextBridge.exposeInMainWorld("__PROMPTER_DESKTOP__", DESKTOP_API);
