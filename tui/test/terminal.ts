import path from "node:path";
import type { Terminal } from "@earendil-works/pi-tui";
import type { LoadedConfig } from "../src/config.ts";

export class FakeTerminal implements Terminal {
  columns: number;
  rows: number;
  readonly kittyProtocolActive = false;
  output = "";
  private input?: (data: string) => void;

  private onResize?: () => void;

  constructor(columns = 100, rows = 30) {
    this.columns = columns;
    this.rows = rows;
  }

  resize(columns: number, rows: number): void {
    this.columns = columns;
    this.rows = rows;
    this.onResize?.();
  }

  start(onInput: (data: string) => void, onResize: () => void): void {
    this.input = onInput;
    this.onResize = onResize;
  }
  stop(): void {}
  async drainInput(): Promise<void> {}
  write(data: string): void {
    this.output += data;
  }
  send(data: string): void {
    this.input?.(data);
  }
  moveBy(): void {}
  hideCursor(): void {}
  showCursor(): void {}
  clearLine(): void {}
  clearFromCursor(): void {}
  clearScreen(): void {}
  setTitle(): void {}
  setProgress(): void {}
  setProgramStatus(): void {}
}

export function makeConfig(workspace: string): LoadedConfig {
  return {
    workspace,
    appRoot: path.resolve(import.meta.dirname, ".."),
    home: workspace,
    configPath: path.join(workspace, "config.json"),
    workspaceConfigPath: path.join(workspace, "config.json"),
    agentDir: path.join(workspace, "agent"),
    modelsPath: path.join(workspace, "models.json"),
    prefs: {
      version: 2,
      providerId: "",
      modelId: "",
      language: "en",
      evidence: "auto",
      theme: "dark",
    },
    models: { providers: {} },
    model: "",
    language: "en",
    evidence: "auto",
  };
}
