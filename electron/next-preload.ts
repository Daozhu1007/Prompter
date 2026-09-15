import { contextBridge, ipcRenderer } from "electron";
import type {
  MoveContext,
  NextBridge,
  ProviderSettings,
} from "../src/next/types";

const bridge: NextBridge = {
  select: (kind) => ipcRenderer.invoke("next:select", kind),
  revoke: (id) => ipcRenderer.invoke("next:revoke", id),
  inspect: (id, goal) => ipcRenderer.invoke("next:inspect", id, goal),
  preview: (id, proposal) => ipcRenderer.invoke("next:preview", id, proposal),
  execute: (id, confirmed) => ipcRenderer.invoke("next:execute", id, confirmed),
  receipts: () => ipcRenderer.invoke("next:receipts"),
  openReceipt: (id) => ipcRenderer.invoke("next:open-receipt", id),
  answer: (
    goal: string,
    settings: ProviderSettings,
    scopeId?: string,
    shareMaterial?: boolean,
  ) =>
    ipcRenderer.invoke("next:answer", goal, settings, scopeId, shareMaterial),
  firstMove: (context: MoveContext, settings: ProviderSettings) =>
    ipcRenderer.invoke("next:first-move", context, settings),
  providerState: (settings: ProviderSettings) =>
    ipcRenderer.invoke("next:provider-state", settings),
  probe: (tools: string[]) => ipcRenderer.invoke("next:probe", tools),
  intelligenceStatus: (settings: ProviderSettings) =>
    ipcRenderer.invoke("next:intelligence-status", settings),
};
contextBridge.exposeInMainWorld("prompterNext", bridge);
