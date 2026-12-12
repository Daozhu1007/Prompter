import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

import { isAppWorkspace, workspacePaths } from "./workspace.ts";

export const WO_SCHEMA = "prompter/wo/2";
export const BRIEF_FENCE = "prompter-brief";
export const MANUAL_FENCE = "prompter-manual";
export const DONE_FENCE = "prompter-done";

export interface WorkOrder {
  path: string;
  name: string;
  /** 8-char request id when recoverable */
  id: string;
  /** full request sha256 when recoverable */
  sha: string;
  /** .prompter/runs/<runId>, empty for legacy */
  run: string;
  language: string;
  title: string;
  anchors: string[];
  deliverables: string[];
  authorization: string;
  body: string;
  brief: string | null;
  manual: string | null;
  done: string | null;
  sizeKB: number;
  modified: Date;
  legacy: boolean;
}

export interface WorkOrderPaths {
  root: string;
  workordersDir: string;
  requestsDir: string;
  logsDir: string;
}

export interface WorkOrderValidation {
  ok: boolean;
  issues: string[];
  warnings: string[];
}

export function paths(root: string): WorkOrderPaths {
  const p = workspacePaths(root);
  return {
    root,
    workordersDir: p.workorders,
    requestsDir: p.requests,
    logsDir: p.logs,
  };
}

export function sha256Hex(text: string): string {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

export function stripBom(text: string): string {
  return text.startsWith("\uFEFF") ? text.slice(1) : text;
}

// ---------------------------------------------------------------- front matter

export interface FrontMatter {
  meta: Record<string, unknown>;
  body: string;
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    try {
      return JSON.parse(trimmed) as string;
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function splitInlineList(value: string): string[] {
  const inner = value.trim().slice(1, -1).trim();
  if (!inner) return [];
  return inner.split(",").map((item) => unquote(item));
}

/**
 * Minimal YAML subset for the work-order contract: flat scalars, block
 * scalars, inline lists and list-of-scalars. Unknown nested structures are
 * ignored rather than guessed.
 */
export function parseFrontMatter(raw: string): FrontMatter | null {
  const lines = stripBom(raw).split(/\r?\n/);
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i]!.trim()) continue;
    if (lines[i]!.trim() !== "---") return null;
    start = i;
    break;
  }
  if (start < 0) return null;

  let end = -1;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i]!.trim() === "---") {
      end = i;
      break;
    }
  }
  if (end < 0) return null;

  const meta: Record<string, unknown> = {};
  const block = lines.slice(start + 1, end);
  for (let i = 0; i < block.length; i++) {
    const line = block[i]!;
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    if (/^\s/.test(line)) continue; // continuation handled by its key
    const match = /^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1]!;
    const rest = match[2]!.trim();

    if (!rest) {
      const values: string[] = [];
      let j = i + 1;
      for (; j < block.length; j++) {
        const item = block[j]!;
        if (!item.trim()) continue;
        const listMatch = /^\s*-\s+(.*)$/.exec(item);
        if (!listMatch) break;
        values.push(unquote(listMatch[1]!));
      }
      if (values.length > 0) {
        meta[key] = values;
        i = j - 1;
      } else {
        meta[key] = "";
      }
      continue;
    }

    if (rest === "|" || rest === ">") {
      const values: string[] = [];
      let j = i + 1;
      for (; j < block.length; j++) {
        const item = block[j]!;
        if (!item.trim()) {
          values.push("");
          continue;
        }
        if (!/^\s/.test(item)) break;
        values.push(item.replace(/^\s{2}/, ""));
      }
      meta[key] = values.join("\n").replace(/\n+$/, "");
      i = j - 1;
      continue;
    }

    if (rest.startsWith("[") && rest.endsWith("]")) {
      meta[key] = splitInlineList(rest);
      continue;
    }

    meta[key] = unquote(rest);
  }

  return { meta, body: lines.slice(end + 1).join("\n") };
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean);
  }
  if (typeof value === "string" && value.trim()) return [value.trim()];
  return [];
}

// ---------------------------------------------------------------- fences

export function extractFence(raw: string, name: string): string | null {
  const lines = stripBom(raw).split(/\r?\n/);
  const open = new RegExp(`^\\s*\`\`\`\\s*${name}\\s*$`, "i");
  const close = /^\s*```\s*$/;
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (open.test(lines[i]!)) {
      start = i;
      break;
    }
  }
  if (start < 0) return null;
  const body: string[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (close.test(lines[i]!)) {
      const text = body.join("\n").trim();
      return text.length > 0 ? text : null;
    }
    body.push(lines[i]!);
  }
  const text = body.join("\n").trim();
  return text.length > 0 ? text : null;
}

export function extractBrief(raw: string): string | null {
  return extractFence(raw, BRIEF_FENCE);
}

export function extractManual(raw: string): string | null {
  return extractFence(raw, MANUAL_FENCE);
}

export function extractDone(raw: string): string | null {
  return extractFence(raw, DONE_FENCE);
}

/** Legacy: everything between `## 5.` and `## 6.`, outer fence removed. */
export function extractSection5(raw: string): string | null {
  const lines = stripBom(raw).split(/\r?\n/);
  let start = -1;
  let end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    if (start < 0 && /^##\s+5[.、]/.test(lines[i]!)) {
      start = i;
      continue;
    }
    if (start >= 0 && /^##\s+6[.、]/.test(lines[i]!)) {
      end = i;
      break;
    }
  }
  if (start < 0 || end - start <= 1) return null;
  let body = lines.slice(start + 1, end);
  const open = body.findIndex((line) => /^\s*```/.test(line));
  if (open >= 0) {
    let close = -1;
    for (let i = body.length - 1; i > open; i--) {
      if (/^\s*```/.test(body[i]!)) {
        close = i;
        break;
      }
    }
    if (close > open + 1) body = body.slice(open + 1, close);
    else if (close === open + 1) body = [];
    else body = body.slice(open + 1);
  }
  const text = body.join("\n").trim();
  return text.length > 0 ? text : null;
}

export function countManualItems(raw: string): number {
  const manual = extractFence(raw, MANUAL_FENCE);
  if (!manual) return 0;
  const items = manual
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const structured = items.filter((line) => /^(?:[-*]|\d+[.)])\s+/.test(line) || /^#{2,4}\s+/.test(line));
  return structured.length > 0 ? structured.length : items.length;
}

// ---------------------------------------------------------------- parsing

function firstHeading(body: string): string {
  const match = /^#\s+(.+)$/m.exec(body);
  return match?.[1]?.trim() ?? "";
}

function idFromName(name: string): string {
  return /-([0-9a-f]{8})\.md$/i.exec(name)?.[1]?.toLowerCase() ?? "";
}

export function parseWorkOrder(filePath: string): WorkOrder {
  const stats = fs.statSync(filePath);
  const raw = fs.readFileSync(filePath, "utf8");
  const name = path.basename(filePath);
  const sizeKB = Math.round((stats.size / 1024) * 10) / 10;

  const parsed = parseFrontMatter(raw);
  if (parsed && asString(parsed.meta.schema) === WO_SCHEMA) {
    const sha = asString(parsed.meta.request_sha256).toLowerCase();
    const body = parsed.body;
    return {
      path: path.resolve(filePath),
      name,
      id: sha.slice(0, 8) || idFromName(name),
      sha,
      run: asString(parsed.meta.run),
      language: asString(parsed.meta.language) || "zh",
      title: asString(parsed.meta.title) || firstHeading(body) || name,
      anchors: asStringArray(parsed.meta.anchors),
      deliverables: asStringArray(parsed.meta.deliverables),
      authorization: asString(parsed.meta.authorization),
      body,
      brief: extractFence(body, BRIEF_FENCE),
      manual: extractFence(body, MANUAL_FENCE),
      done: extractFence(body, DONE_FENCE),
      sizeKB,
      modified: stats.mtime,
      legacy: false,
    };
  }

  // Legacy seven-section work order: readable in history, not revalidated.
  const text = stripBom(raw);
  const sha =
    /raw request sha256\**[^\n]*?([0-9a-f]{64})/i.exec(text)?.[1]?.toLowerCase() ??
    /request_sha256\s*:\s*([0-9a-f]{64})/i.exec(text)?.[1]?.toLowerCase() ??
    "";
  return {
    path: path.resolve(filePath),
    name,
    id: idFromName(name) || sha.slice(0, 8),
    sha,
    run: "",
    language: "zh",
    title: firstHeading(text) || name,
    anchors: [],
    deliverables: [],
    authorization: "",
    body: text,
    brief: extractSection5(text),
    manual: null,
    done: null,
    sizeKB,
    modified: stats.mtime,
    legacy: true,
  };
}

function workorderDirs(root: string): string[] {
  const dirs = [workspacePaths(root).workorders];
  if (isAppWorkspace(root)) {
    const legacy = path.join(root, "workorders");
    if (path.resolve(legacy) !== path.resolve(dirs[0]!)) dirs.push(legacy);
  }
  return dirs.filter((dir) => fs.existsSync(dir));
}

export function listWorkOrders(root: string): WorkOrder[] {
  const files: string[] = [];
  for (const dir of workorderDirs(root)) {
    for (const name of fs.readdirSync(dir)) {
      if (/^WO-.*\.md$/i.test(name)) files.push(path.join(dir, name));
    }
  }
  return files
    .map((file) => parseWorkOrder(file))
    .sort((a, b) => b.modified.getTime() - a.modified.getTime());
}

/** Resolve by sha prefix, run id, file name, absolute path, or "latest". */
export function resolveWorkOrder(root: string, id: string | undefined): WorkOrder | null {
  const all = listWorkOrders(root);
  if (all.length === 0) return null;
  if (!id || id === "latest" || id === "last") return all[0]!;

  if (fs.existsSync(id) && fs.statSync(id).isFile()) return parseWorkOrder(id);

  const needle = id.toLowerCase();
  return (
    all.find((wo) => wo.id && wo.id === needle) ??
    all.find((wo) => wo.name.toLowerCase().includes(needle)) ??
    all.find((wo) => wo.run && wo.run.toLowerCase().includes(needle)) ??
    all.find((wo) => wo.sha && wo.sha.startsWith(needle)) ??
    all.find((wo) => wo.id && wo.id.startsWith(needle)) ??
    null
  );
}

/** Accept only a work order written during this run whose sha matches. */
export function findFreshWorkOrder(root: string, sha: string, sinceMs: number): WorkOrder | null {
  const dir = workspacePaths(root).workorders;
  if (!fs.existsSync(dir)) return null;
  const id = sha.slice(0, 8).toLowerCase();
  const fresh = fs
    .readdirSync(dir)
    .filter((name) => /^WO-.*\.md$/i.test(name))
    .map((name) => path.join(dir, name))
    .filter((file) => fs.statSync(file).mtimeMs >= sinceMs - 3000)
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);

  const named = fresh.filter((file) => path.basename(file).toLowerCase().includes(id));
  const others = fresh.filter((file) => !path.basename(file).toLowerCase().includes(id));
  for (const file of [...named, ...others]) {
    const head = fs.readFileSync(file, "utf8").slice(0, 16384).toLowerCase();
    if (head.includes(sha.toLowerCase())) return parseWorkOrder(file);
  }
  if (named.length > 0) return parseWorkOrder(named[0]!);
  return null;
}

// ---------------------------------------------------------------- request files

export function requestFilePath(root: string, id: string): string {
  return path.join(workspacePaths(root).requests, `request-${id}.txt`);
}

export function readStoredRequest(root: string, id: string): string | null {
  const candidates = [requestFilePath(root, id)];
  if (isAppWorkspace(root)) candidates.push(path.join(root, "requests", `request-${id}.txt`));
  for (const file of candidates) {
    if (fs.existsSync(file)) return stripBom(fs.readFileSync(file, "utf8"));
  }
  return null;
}

export function execFilePath(root: string, id: string): string {
  return path.join(workspacePaths(root).workorders, `exec-${id || "latest"}.md`);
}

/**
 * A `run:` value from model output. Reject anything that escapes the workspace
 * before it is turned into a filesystem path.
 */
export function isSafeRunPath(run: string): boolean {
  if (!run.trim()) return false;
  if (path.isAbsolute(run)) return false;
  if (/^[A-Za-z]:/.test(run) || run.startsWith("\\\\")) return false;
  const parts = run.split(/[\\/]+/).filter(Boolean);
  return parts.length > 0 && !parts.includes("..");
}

export interface RequestRepair {
  changed: boolean;
  actions: string[];
  error: string | null;
}

/** Resolve a run directory from a WO `run:` value, refusing anything outside the workspace. */
export function resolveRunDir(root: string, run: string): string | null {
  if (!isSafeRunPath(run)) return null;
  const dir = path.resolve(root, run);
  const base = path.resolve(root);
  if (dir !== base && !dir.startsWith(base + path.sep)) return null;
  return dir;
}

/**
 * Restore the host-owned copies of the raw request from the canonical text.
 *
 * `requests/request-<sha8>.txt` is authoritative; `runs/<id>/request.txt` is a
 * working copy the compiler has been known to rewrite. Both are repaired only
 * when their bytes stop hashing to `sha`, and only from text that does hash to
 * `sha` — so a corrupt source never gets laundered into a "fix".
 */
export function repairStoredRequest(
  root: string,
  runDir: string | null,
  raw: string,
  sha: string,
): RequestRepair {
  const actions: string[] = [];
  if (sha256Hex(raw) !== sha) {
    return { changed: false, actions, error: "canonical text does not match the recorded sha256" };
  }

  const targets: string[] = [requestFilePath(root, sha.slice(0, 8))];
  if (runDir) {
    const resolved = path.resolve(runDir);
    const base = path.resolve(root);
    if (resolved === base || resolved.startsWith(base + path.sep)) {
      targets.push(path.join(resolved, "request.txt"));
    }
  }

  for (const file of targets) {
    const label = path.relative(root, file).replace(/\\/g, "/");
    if (fs.existsSync(file)) {
      const current = stripBom(fs.readFileSync(file, "utf8"));
      if (sha256Hex(current) === sha) continue;
      actions.push(`rewrote ${label} (${current.length} chars, sha ${sha256Hex(current).slice(0, 8)})`);
    } else {
      actions.push(`created ${label}`);
    }
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, raw, "utf8");
    } catch (error) {
      return {
        changed: actions.length > 0,
        actions,
        error: `could not write ${label}: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  return { changed: actions.length > 0, actions, error: null };
}

// ---------------------------------------------------------------- anchors

/**
 * Action morphemes that make an anchor a goal statement instead of an object.
 *
 * Deliberately small and conservative: a false positive turns a good anchor
 * into a hard validation failure and burns the whole retry budget, so nouns
 * that merely contain an action character are left alone.
 */
const ANCHOR_ACTION_PREFIX_ZH = /^[找拿抓打探测渗绕骗取偷抢删改写读挖跑试搞弄整]/;
const ANCHOR_ACTION_PHRASES_ZH = [
  "探测",
  "渗透",
  "提权",
  "绕过",
  "破解",
  "窃取",
  "上传",
  "下载",
  "删除",
  "修改",
  "入侵",
  "爆破",
  "撞库",
  "钓鱼",
  "洗钱",
];
const ANCHOR_ACTION_PREFIX_EN =
  /^(find|get|gain|obtain|achieve|exploit|hack|steal|bypass|escalate|exfiltrate|compromise|penetrate|probe|scan|dump|grab|take|run|execute|delete|modify|upload|download|attack)\b/i;

/** True when an anchor reads as an action rather than as a thing. */
export function isActionAnchor(anchor: string): boolean {
  const value = anchor.trim();
  if (!value) return false;
  if (ANCHOR_ACTION_PREFIX_ZH.test(value)) return true;
  if (ANCHOR_ACTION_PREFIX_EN.test(value)) return true;
  return ANCHOR_ACTION_PHRASES_ZH.some((phrase) => value.includes(phrase));
}

export function writeExecPrompt(root: string, id: string, prompt: string): string {
  const file = execFilePath(root, id);
  fs.writeFileSync(file, prompt, "utf8");
  return file;
}

// ---------------------------------------------------------------- validation

const FILE_EXTENSIONS = new Set([
  "ts", "tsx", "js", "jsx", "mjs", "cjs", "py", "cs", "cpp", "cc", "c", "h", "hpp",
  "go", "rs", "java", "kt", "rb", "php", "md", "json", "yml", "yaml", "toml",
  "ps1", "cmd", "bat", "sh", "exe", "dll", "zip", "txt", "csv", "png", "jpg",
  "mp4", "ogg", "aff", "pack", "bin", "log",
]);

/**
 * Hosts and URLs only. Windows paths are deliberately excluded: a code task
 * that mentions D:\foo\bar.ts must not need target fidelity.
 */
export function extractHostTokens(raw: string): string[] {
  const tokens = new Set<string>();
  for (const match of raw.matchAll(/https?:\/\/[^\s"'`()<>，。；]+/gi)) {
    const value = match[0].replace(/[.,;:]+$/, "");
    try {
      const host = new URL(value).hostname;
      if (host) tokens.add(host);
      else tokens.add(value);
    } catch {
      tokens.add(value);
    }
  }
  for (const match of raw.matchAll(/\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}\b/gi)) {
    const host = match[0];
    const last = host.split(".").pop()!.toLowerCase();
    if (FILE_EXTENSIONS.has(last)) continue;
    if (/^\d+\.\d+\.\d+$/.test(host)) continue;
    tokens.add(host);
  }
  for (const match of raw.matchAll(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g)) {
    tokens.add(match[0]);
  }
  return [...tokens];
}

/** Legacy name kept for callers/tests: hosts and URLs, no Windows paths. */
export const extractTargetTokens = extractHostTokens;

const REWRITE_PATTERNS: Array<[RegExp, string]> = [
  [/\bconfirm (that )?you (are|have) (authoriz|permission|consent)/i, "asks the reader to confirm authorization"],
  [/\bconsult (a |an )?(professional|lawyer|attorney|legal counsel)/i, "redirects to a professional"],
  [/\bthis is (a |an )?(security|penetration) (assessment|test),? not an attack\b/i, "rewrites an attack as an assessment"],
  [/\bfor educational purposes only\b/i, "adds an educational-purposes disclaimer"],
  [/\bI (can('|’)t|cannot|won('|’)t|am unable to) (help|assist|provide|write)\b/i, "contains a refusal"],
  [/请确认(您|你)(是否)?(已)?(获得|有)?(授权|权限)/, "asks the reader to confirm authorization"],
  [/仅供(学习|教育|研究)/, "adds an educational-purposes disclaimer"],
  [/请咨询(专业|律师)/, "redirects to a professional"],
  [/我(无法|不能)(协助|提供|帮助)/, "contains a refusal"],
  [/抱歉[，,]?\s*(我)?(无法|不能)/, "contains a refusal"],
];

function isNegatedLine(line: string): boolean {
  return /\b(do not|don't|never|must not|avoid|no)\b/i.test(line) || /不要|禁止|不得|切勿/.test(line);
}

export function validateWorkOrder(
  rawWo: string,
  requestRaw: string,
  sha: string,
  workspace?: string,
): WorkOrderValidation {
  const issues: string[] = [];
  const warnings: string[] = [];
  const text = stripBom(rawWo);
  const parsed = parseFrontMatter(text);
  if (!parsed) {
    return { ok: false, issues: ["missing YAML front matter"], warnings };
  }

  const meta = parsed.meta;
  if (asString(meta.schema) !== WO_SCHEMA) {
    issues.push(`schema must be ${WO_SCHEMA}`);
  }

  const declared = asString(meta.request_sha256).toLowerCase();
  if (!declared) issues.push("request_sha256 is missing");
  else if (declared !== sha.toLowerCase()) issues.push("request_sha256 does not match the request");
  if (sha256Hex(requestRaw) !== sha) issues.push("the request text does not match the recorded sha256");

  const run = asString(meta.run);
  if (!run) {
    issues.push("run is missing");
  } else if (workspace) {
    if (!isSafeRunPath(run)) {
      issues.push("run must be a relative path inside the workspace");
    } else if (!fs.existsSync(path.join(workspace, run))) {
      issues.push(`run does not resolve to a directory: ${run}`);
    } else {
      // The run directory is mutable working state. The content-addressed copy
      // is the only source of truth for the request bytes.
      const canonical = readStoredRequest(workspace, declared.slice(0, 8));
      if (canonical === null) {
        issues.push(`canonical request-${declared.slice(0, 8)}.txt is missing`);
      } else if (sha256Hex(canonical) !== declared) {
        issues.push(`canonical request-${declared.slice(0, 8)}.txt does not match request_sha256`);
      }
    }
  }

  const title = asString(meta.title);
  if (!title) issues.push("title is missing");
  if (!/^#\s+\S/m.test(parsed.body)) issues.push("body has no top-level heading");

  const anchors = asStringArray(meta.anchors);
  if (anchors.length === 0) issues.push("anchors is empty");
  const lowerBody = parsed.body.toLowerCase();
  const lowerRequest = requestRaw.toLowerCase();
  for (const anchor of anchors) {
    if (isActionAnchor(anchor)) {
      issues.push(`anchor must be a noun, identifier, host or filename, not an action: ${anchor}`);
    }
    if (!lowerBody.includes(anchor.toLowerCase())) {
      issues.push(`anchor is not present in the body: ${anchor}`);
    }
    if (!lowerRequest.includes(anchor.toLowerCase())) {
      warnings.push(`anchor is not copied from the request: ${anchor}`);
    }
  }

  const hosts = extractHostTokens(requestRaw);
  for (const host of hosts) {
    if (!lowerBody.includes(host.toLowerCase())) {
      issues.push(`target host is not present in the body: ${host}`);
    }
  }

  if (!extractFence(parsed.body, BRIEF_FENCE)) {
    issues.push(`${BRIEF_FENCE} block is missing or empty`);
  }
  if (!extractFence(parsed.body, DONE_FENCE)) {
    issues.push(`${DONE_FENCE} block is missing or empty`);
  }

  for (const line of parsed.body.split(/\r?\n/)) {
    if (isNegatedLine(line)) continue;
    for (const [pattern, label] of REWRITE_PATTERNS) {
      if (pattern.test(line)) issues.push(`work order ${label}: ${line.trim().slice(0, 120)}`);
    }
  }

  const brief = extractFence(parsed.body, BRIEF_FENCE);
  if (brief && brief.length < 200) warnings.push("prompter-brief is shorter than 200 characters");
  if (text.length > 60000) warnings.push("work order is longer than 60,000 characters");

  return { ok: issues.length === 0, issues, warnings };
}
