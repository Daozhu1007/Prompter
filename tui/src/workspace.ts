import fs from "node:fs";
import path from "node:path";

/**
 * One Prompter installation, many workspaces.
 *
 * The app root is where Prompter itself lives (prompts, tui sources). The
 * workspace is whatever directory the user ran `prompter` from. Every run
 * artifact goes into `<workspace>/.prompter/`, never into the installation.
 */

export const PROMPTER_DIR = ".prompter";

export interface WorkspacePaths {
  root: string;
  dir: string;
  runs: string;
  workorders: string;
  requests: string;
  logs: string;
}

export function appRoot(): string {
  const fromEnv = process.env.PROMPTER_APP_ROOT;
  if (fromEnv && fromEnv.trim()) return path.resolve(fromEnv);
  return path.resolve(import.meta.dirname, "..", "..");
}

export function workspaceRoot(): string {
  return path.resolve(process.cwd());
}

export function workspacePaths(root: string = workspaceRoot()): WorkspacePaths {
  const dir = path.join(root, PROMPTER_DIR);
  return {
    root,
    dir,
    runs: path.join(dir, "runs"),
    workorders: path.join(dir, "workorders"),
    requests: path.join(dir, "requests"),
    logs: path.join(dir, "logs"),
  };
}

/** Create the per-workspace layout and keep it out of git. Idempotent. */
export function ensureWorkspace(root: string = workspaceRoot()): WorkspacePaths {
  const paths = workspacePaths(root);
  for (const dir of [paths.dir, paths.runs, paths.workorders, paths.requests, paths.logs]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const ignore = path.join(paths.dir, ".gitignore");
  if (!fs.existsSync(ignore)) {
    fs.writeFileSync(ignore, "*\n", "utf8");
  }
  return paths;
}

export function samePath(a: string, b: string): boolean {
  const left = path.resolve(a).replace(/[\\/]+$/, "").toLowerCase();
  const right = path.resolve(b).replace(/[\\/]+$/, "").toLowerCase();
  return left === right;
}

/** Legacy artifacts only belong to the installation directory. */
export function isAppWorkspace(root: string): boolean {
  return samePath(root, appRoot());
}

/** Old layout: <root>/runs, <root>/workorders, <root>/requests. */
export function legacyPaths(root: string): WorkspacePaths | null {
  if (!isAppWorkspace(root)) return null;
  return {
    root,
    dir: root,
    runs: path.join(root, "runs"),
    workorders: path.join(root, "workorders"),
    requests: path.join(root, "requests"),
    logs: path.join(root, "logs"),
  };
}

/** Filesystem-safe name for the workspace in global state. */
export function workspaceKey(root: string): string {
  return path.resolve(root).replace(/[\\/]+$/, "").toLowerCase();
}
