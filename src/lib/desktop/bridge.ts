import type { HarnessId } from "@/lib/schemas";
import type { TheaterEvent } from "@/lib/harness/theater";
import type { LlmConfig } from "@/lib/types";

/*
 * v0.6 renderer-side desktop bridge (S1). The typed view of
 * window.__PROMPTER_DESKTOP__ (installed by electron/preload.ts). In web mode
 * the global is absent and getDesktopBridge() returns null — every ignite
 * affordance must treat null as "requires desktop" (tooltip / hidden), never
 * as an error, so the web build keeps working unchanged.
 */

export type HarnessDetection = {
  id: HarnessId;
  label: string;
  binary: string;
  found: boolean;
  version: string;
};

export type SpawnHarnessRequest = {
  sessionId: string;
  harnessId: HarnessId;
  artifactText: string;
  slug: string;
  /** Chosen folder (S5 checkbox gate happens in the UI before this call). */
  workspacePath?: string | null;
  /** BYOK config rides along; main uses it ONLY for the child's env (S3). */
  llmConfig: LlmConfig | null;
};

export type SpawnHarnessResult =
  | { ok: true; workspacePath: string }
  | { ok: false; code: "busy" | "harness-not-found" | "io-error" | "bad-request"; message?: string };

export type TheaterEventPayload = { sessionId: string; event: TheaterEvent };
export type TheaterExitPayload = { sessionId: string; code: number | null; signal: string | null };

export type DesktopBridge = {
  bootstrap: () => Promise<{ platform: string; version: string; homeDir: string }>;
  defaultWorkspacePath: (slug: string) => Promise<string>;
  pickFolder: () => Promise<string | null>;
  /**
   * v0.6.1 sidebar v3 (A2): native folder picker for [Add workspace → Open
   * existing workspace…] — openDirectory only, never creates a folder.
   */
  pickWorkspaceFolder: () => Promise<string | null>;
  detectHarnesses: () => Promise<HarnessDetection[]>;
  spawnHarness: (request: SpawnHarnessRequest) => Promise<SpawnHarnessResult>;
  killHarness: (sessionId: string) => Promise<{ ok: boolean }>;
  runningHarnesses: () => Promise<string[]>;
  openPath: (target: string) => Promise<boolean>;
  openPreview: (sessionId: string, url?: string | null) => Promise<boolean>;
  /**
   * v0.9 desktop polish: keep the native window background in step with the
   * resolved app theme (no wrong-tone flash before first paint).
   */
  setTheme: (theme: "light" | "dark") => void;
  onTheaterEvent: (callback: (payload: TheaterEventPayload) => void) => () => void;
  onTheaterExit: (callback: (payload: TheaterExitPayload) => void) => () => void;
};

declare global {
  interface Window {
    __PROMPTER_DESKTOP__?: DesktopBridge;
  }
}

/** Null in web mode — the signal for "requires desktop", never an error. */
export function getDesktopBridge(): DesktopBridge | null {
  if (typeof window === "undefined") return null;
  return window.__PROMPTER_DESKTOP__ ?? null;
}
