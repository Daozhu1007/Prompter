import { execFile } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import type { WorkspaceChanges, WorkspaceIntegrity } from "./types";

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

// ---------------------------------------------------------------------------
// AR-0 write-mode bookkeeping: a reversible baseline is the precondition for
// letting a worker change anything. Empty folder → the product runs `git init`
// itself (recorded); clean repo → HEAD is the baseline; anything else is
// refused honestly instead of pretending revert would be safe.
// ---------------------------------------------------------------------------

export type WritePreparation =
  | { ok: true; mode: "clean-repo" | "initialized-repo"; head: string | null }
  | { ok: false; reason: string };

function dirIsEmpty(workspace: string): boolean {
  try {
    return readdirSync(workspace).filter((n) => n !== "." && n !== "..").length === 0;
  } catch {
    return false;
  }
}

/** True only when the workspace ITSELF is a repo root. `git rev-parse`
 * walks up the directory tree, so a bare `-C workspace` probe would happily
 * report some ancestor repo (and its dirty state) as this folder's story —
 * every write-mode decision must be scoped to the authorized folder only. */
async function isRepoRoot(workspace: string): Promise<boolean> {
  const raw = await git(workspace, "rev-parse --show-toplevel");
  if (!raw) return false;
  const top = path.resolve(raw.trim());
  return top.toLowerCase() === path.resolve(workspace).toLowerCase();
}

/** Prepares the workspace for a write-mode run and returns the baseline the
 * product can always restore to. Never throws; refusals carry owner-facing
 * reasons. */
export async function prepareWriteWorkspace(
  workspace: string,
): Promise<WritePreparation> {
  if (await isRepoRoot(workspace)) {
    const head = (await git(workspace, "rev-parse HEAD"))?.trim() ?? null;
    const porcelain = (await git(workspace, "status --porcelain")) ?? "";
    if (porcelain.trim())
      return {
        ok: false,
        reason:
          "这个文件夹是 git 仓库，但工作区里有未提交的改动。为了能一键恢复到你现在的状态，我不能在无法回退的基础上动手；请先提交或暂存（stash）你自己的改动，再让我继续。",
      };
    return { ok: true, mode: "clean-repo", head };
  }
  if (!dirIsEmpty(workspace))
    return {
      ok: false,
      reason:
        "这个文件夹不是 git 仓库，里面也不是空的——没有可靠的「回到开始前」的办法。请选择一个干净的 git 仓库，或者一个空文件夹（我会为它建立版本记录，保证一切可恢复）。",
    };
  const created = await git(workspace, "init");
  if (created === null)
    return { ok: false, reason: "无法在这个文件夹里建立版本记录（git init 失败），写入无法安全开始。" };
  return { ok: true, mode: "initialized-repo", head: null };
}

/** Captures what the worker actually changed, mechanically, from git. */
export async function captureChanges(
  workspace: string,
): Promise<WorkspaceChanges | null> {
  const porcelain = (await git(workspace, "status --porcelain")) ?? "";
  if (!porcelain.trim()) return { files: [], diffstat: null };
  const files = porcelain
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.replace(/^(\?\?|.[MDAU])\s+/, ""))
    .filter(Boolean);
  const diffstat = await git(workspace, "diff --stat HEAD");
  return { files: files.slice(0, 40), diffstat: diffstat?.trim() ?? null };
}

export type RevertResult = { ok: boolean; note: string };

/** Restores the workspace to the recorded baseline. Only legal from a
 * prepared write-mode baseline (clean repo or product-initialized repo);
 * refuses if HEAD moved (the worker was told never to commit — a moved HEAD
 * means something unexpected happened and blind reset would be wrong). */
export async function revertToBaseline(
  workspace: string,
  baseline: { head: string | null; initializedRepo: boolean },
): Promise<RevertResult> {
  const head = (await git(workspace, "rev-parse HEAD"))?.trim() ?? null;
  if (baseline.head && head && head !== baseline.head)
    return {
      ok: false,
      note: "这个文件夹的版本记录在执行之后发生了变化（出现了新的提交），机械恢复已经不安全；需要你先确认现状，我没有擅自回退。",
    };
  const reset = await git(workspace, `reset --hard ${baseline.head ?? ""}`.trim());
  if (reset === null)
    return { ok: false, note: "恢复没有完成（git reset 失败）；工作区保持原样，请稍后重试。" };
  const clean = await git(workspace, "clean -fd");
  if (clean === null)
    return {
      ok: false,
      note: "已恢复已跟踪的文件，但清理新建文件时失败；请检查工作区里是否有残留的新文件。",
    };
  return { ok: true, note: "已恢复到执行开始前的状态。" };
}
