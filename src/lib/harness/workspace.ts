/*
 * v0.6 workspace anchor (S2) — pure rules shared by the web bundle (labels,
 * sidebar grouping) and the Electron main process (path resolution). The
 * main process owns all real filesystem work; these functions only compute.
 *
 * Paths are built with forward slashes (valid on Windows for every Node FS
 * call); the main process normalizes with path.normalize before displaying
 * or shelling out.
 */

/**
 * Workspace slug from an idea: first line, lowercased, latin alphanumerics
 * collapsed to single dashes, ≤32 chars. CJK and other non-latin scripts have
 * no ascii-fold, so an idea of only such characters yields "workspace".
 */
export function workspaceSlug(idea: string): string {
  const firstLine = idea.split("\n")[0].trim().toLowerCase();
  const slug = firstLine
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32)
    .replace(/-+$/g, "");
  return slug.length > 0 ? slug : "workspace";
}

/** Default workspace root: ~/Prompter/Workspaces (home injected, never probed). */
export function defaultWorkspaceRoot(home: string): string {
  return `${home.replace(/[\\/]+$/, "")}/Prompter/Workspaces`;
}

/**
 * Default workspace for one ignite: <root>/<slug>-<YYYYMMDD> (S2). Same-day
 * sessions with the same slug deliberately share the folder.
 */
export function defaultWorkspacePath(home: string, slug: string, yyyymmdd: string): string {
  return `${defaultWorkspaceRoot(home)}/${slug}-${yyyymmdd}`;
}

/**
 * Sidebar node label (S7): the folder name of a resolved workspace; a session
 * that never ignited (and the default node) shows the fixed default label.
 * v0.6.1: shortened to "Default workspace" (the "Prompter 默认工作区" prefix
 * read like a slug in the v3 group header).
 */
export const DEFAULT_WORKSPACE_LABEL = "Default workspace";

export function workspaceDisplayName(workspacePath: string | null | undefined): string {
  if (!workspacePath) return DEFAULT_WORKSPACE_LABEL;
  const parts = workspacePath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || DEFAULT_WORKSPACE_LABEL;
}

/** YYYYMMDD stamp in LOCAL time (the folder name is for the human, locally). */
export function yyyymmdd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}
