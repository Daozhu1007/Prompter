import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { prompterHome } from "./config.ts";
import { workspaceKey } from "./workspace.ts";

function draftsDir(): string {
  return path.join(prompterHome(), "drafts");
}

function draftPath(workspace: string): string {
  const hash = crypto.createHash("sha256").update(workspaceKey(workspace)).digest("hex").slice(0, 16);
  return path.join(draftsDir(), `${hash}.txt`);
}

export function loadDraft(workspace: string): string {
  const file = draftPath(workspace);
  try {
    return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  } catch {
    return "";
  }
}

export function saveDraft(workspace: string, text: string): void {
  try {
    fs.mkdirSync(draftsDir(), { recursive: true });
    if (!text.trim()) {
      clearDraft(workspace);
      return;
    }
    fs.writeFileSync(draftPath(workspace), text, "utf8");
  } catch {
    // drafts are best-effort; never break the editor
  }
}

export function clearDraft(workspace: string): void {
  try {
    fs.rmSync(draftPath(workspace), { force: true });
  } catch {
    // ignore
  }
}
