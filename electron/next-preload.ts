import { contextBridge, ipcRenderer } from "electron";
import type { NextBridge, ProviderSettings } from "../src/next/types";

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
};
contextBridge.exposeInMainWorld("prompterNext", bridge);
