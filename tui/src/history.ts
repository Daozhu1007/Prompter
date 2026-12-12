import fs from "node:fs";
import path from "node:path";

import { legacyPaths, workspacePaths } from "./workspace.ts";

export type RunStatus = "compiled" | "failed" | "compiling" | "unknown";

export interface RunEntry {
  runId: string;
  startedAt: string;
  requestSha: string;
  requestFirstLine: string;
  status: RunStatus;
  woPath: string | null;
  dir: string;
  legacy: boolean;
}

interface MetaShape {
  runId?: string;
  state?: string;
  requestSha?: string;
  requestFirstLine?: string;
  woPath?: string | null;
  startedAt?: string;
  error?: string | null;
}

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

function firstLineOfRequest(dir: string): string {
  const file = path.join(dir, "request.txt");
  try {
    if (!fs.existsSync(file)) return "";
    const line = fs.readFileSync(file, "utf8").split(/\r?\n/)[0] ?? "";
    return line.trim();
  } catch {
    return "";
  }
}

function statusOf(state: string | undefined, error: string | null | undefined): RunStatus {
  if (error) return "failed";
  if (state === "PLAN_REVIEW" || state === "DONE") return "compiled";
  if (state === "FAILED") return "failed";
  if (state === "COMPILING" || state === "EVIDENCE" || state === "INTAKE" || state === "VERIFYING") {
    return "compiling";
  }
  return "unknown";
}

function scanRunDir(dir: string, legacy: boolean): RunEntry[] {
  if (!fs.existsSync(dir)) return [];
  const entries: RunEntry[] = [];
  for (const name of fs.readdirSync(dir)) {
    const runDir = path.join(dir, name);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(runDir);
    } catch {
      continue;
    }
    if (!stat.isDirectory()) continue;
    const meta = readJson<MetaShape>(path.join(runDir, "meta.json"));
    if (!meta) continue;
    const requestFirstLine =
      (meta.requestFirstLine ?? "").trim() || firstLineOfRequest(runDir);
    entries.push({
      runId: meta.runId ?? name,
      startedAt: meta.startedAt ?? stat.mtime.toISOString(),
      requestSha: meta.requestSha ?? "",
      requestFirstLine,
      status: statusOf(meta.state, meta.error),
      woPath: meta.woPath ?? null,
      dir: runDir,
      legacy,
    });
  }
  return entries;
}

function scanWorkorders(dir: string, legacy: boolean): RunEntry[] {
  if (!fs.existsSync(dir)) return [];
  const entries: RunEntry[] = [];
  for (const name of fs.readdirSync(dir)) {
    if (!/^WO-.*\.md$/i.test(name)) continue;
    const file = path.join(dir, name);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(file);
    } catch {
      continue;
    }
    const id = /-([0-9a-f]{8})\.md$/i.exec(name)?.[1]?.toLowerCase() ?? "";
    if (!id) continue;
    entries.push({
      runId: `${new Date(stat.mtimeMs).toISOString().replace(/[-:]/g, "").slice(0, 15)}-${id}`,
      startedAt: new Date(stat.mtimeMs).toISOString(),
      requestSha: id,
      requestFirstLine: name,
      status: "compiled",
      woPath: file,
      dir: path.dirname(file),
      legacy,
    });
  }
  return entries;
}

export function listRunEntries(workspace: string): RunEntry[] {
  const paths = workspacePaths(workspace);
  const all: RunEntry[] = [
    ...scanRunDir(paths.runs, false),
  ];

  const legacy = legacyPaths(workspace);
  if (legacy) {
    all.push(...scanRunDir(legacy.runs, true));
  }

  // A repository with only work orders (no run metadata) still gets a
  // browsable history; new workspaces always have runs.
  if (all.length === 0) {
    all.push(...scanWorkorders(paths.workorders, false));
    if (legacy) all.push(...scanWorkorders(legacy.workorders, true));
  }

  const seen = new Set<string>();
  return all
    .filter((entry) => {
      const key = entry.woPath ?? entry.dir;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}

export function findRunEntry(workspace: string, id: string | undefined): RunEntry | null {
  const entries = listRunEntries(workspace);
  if (entries.length === 0) return null;
  if (!id || id === "latest" || id === "last") return entries[0] ?? null;
  const needle = id.toLowerCase();
  return (
    entries.find((entry) => entry.runId.toLowerCase() === needle) ??
    entries.find((entry) => entry.runId.toLowerCase().includes(needle)) ??
    entries.find((entry) => entry.requestSha.toLowerCase().startsWith(needle)) ??
    entries.find((entry) => entry.woPath?.toLowerCase().includes(needle)) ??
    null
  );
}
