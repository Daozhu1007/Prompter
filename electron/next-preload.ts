import { contextBridge, ipcRenderer } from "electron";
import type {
  GoalBeginMove,
  GoalMoveOutcome,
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
  delegateStart: (
    goal: string,
    settings: ProviderSettings,
    ownerWording?: string,
    authority?: "read-only" | "workspace-write",
  ) =>
    ipcRenderer.invoke(
      "next:delegate-start",
      goal,
      settings,
      ownerWording,
      authority,
    ),
  delegateState: () => ipcRenderer.invoke("next:delegate-state"),
  delegateStop: () => ipcRenderer.invoke("next:delegate-stop"),
  delegateAnswer: (choice: "A" | "B") =>
    ipcRenderer.invoke("next:delegate-answer", choice),
  delegateDismiss: () => ipcRenderer.invoke("next:delegate-dismiss"),
  delegateRevert: () => ipcRenderer.invoke("next:delegate-revert"),
  delegateOpen: (target: "folder" | "artifact") =>
    ipcRenderer.invoke("next:delegate-open", target),
  delegateAccept: () => ipcRenderer.invoke("next:delegate-accept"),
  goalState: () => ipcRenderer.invoke("next:goal-state"),
  goalBegin: (text: string, firstMove?: GoalBeginMove) =>
    ipcRenderer.invoke("next:goal-begin", text, firstMove),
  goalClear: () => ipcRenderer.invoke("next:goal-clear"),
  stewardOutcome: (
    settings: ProviderSettings,
    outcome: GoalMoveOutcome,
    opts: { newEpisode: boolean; materialAttached: boolean },
  ) => ipcRenderer.invoke("next:steward-outcome", settings, outcome, opts),
};
contextBridge.exposeInMainWorld("prompterNext", bridge);
