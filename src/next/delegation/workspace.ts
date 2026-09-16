import { execFile } from "node:child_process";
import path from "node:path";
import type { WorkspaceIntegrity } from "./types";

/**
 * Read-only workspace bookkeeping: what the authorized folder looked like
 * before the worker ran, and whether it is byte-for-byte the same story
 * afterwards. Every git invocation is read-only and scoped with `-C`.
 */

function git(
  workspace: string,
  args: string,
  timeoutMs = 30_000,
): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      "git",
      ["-C", workspace, ...args.split(/\s+/)],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 32 * 1024 * 1024 },
      (error, stdout) => resolve(error ? null : String(stdout)),
    );
  });
}

export type GitBaseline = {
  isRepo: boolean;
  head: string | null;
  porcelain: string;
  untracked: number | null;
  tracked: string[] | null;
};

export async function captureBaseline(
  workspace: string,
): Promise<GitBaseline> {
  const head = (await git(workspace, "rev-parse HEAD"))?.trim() ?? null;
  if (!head) return { isRepo: false, head: null, porcelain: "", untracked: null, tracked: null };
  const porcelain = (await git(workspace, "status --porcelain")) ?? "";
  const untrackedStr = await git(workspace, "ls-files --others --exclude-standard");
  const trackedStr = await git(workspace, "ls-files");
  return {
    isRepo: true,
    head,
    porcelain,
    untracked: untrackedStr === null ? null : untrackedStr.split("\n").filter((l) => l.trim()).length,
    tracked: trackedStr === null ? null : trackedStr.split("\n").filter((l) => l.trim()),
  };
}

export async function captureIntegrity(
  workspace: string,
  before: GitBaseline,
): Promise<WorkspaceIntegrity> {
  if (!before.isRepo)
    return {
      isRepo: false,
      headBefore: null,
      headAfter: null,
      headUnchanged: null,
      porcelainBefore: "",
      porcelainAfter: "",
      trackedUnchanged: null,
      untrackedBefore: null,
      untrackedAfter: null,
    };
  const headAfter = (await git(workspace, "rev-parse HEAD"))?.trim() ?? null;
  const porcelainAfter = (await git(workspace, "status --porcelain")) ?? "";
  const untrackedStr = await git(workspace, "ls-files --others --exclude-standard");
  const trackedStr = await git(workspace, "ls-files");
  const trackedAfter = trackedStr === null ? null : trackedStr.split("\n").filter((l) => l.trim());
  const trackedUnchanged =
    before.tracked !== null &&
    trackedAfter !== null &&
    before.tracked.length === trackedAfter.length &&
    before.tracked.every((f, i) => f === trackedAfter[i]);
  return {
    isRepo: true,
    headBefore: before.head,
    headAfter,
    headUnchanged: before.head !== null && before.head === headAfter,
    porcelainBefore: before.porcelain,
    porcelainAfter,
    trackedUnchanged,
    untrackedBefore: before.untracked,
    untrackedAfter: untrackedStr === null ? null : untrackedStr.split("\n").filter((l) => l.trim()).length,
  };
}

/** The folder name the Owner picked — the only workspace identity the main
 * UI needs; the canonical path lives in the contract and provenance. */
export function workspaceName(workspace: string): string {
  return path.basename(workspace) || workspace;
}
