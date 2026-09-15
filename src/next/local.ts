import fs from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { documentFormat, extractDocument } from "./documents";
import {
  sensitiveName,
  sensitiveText,
  summarize,
  type ReadMaterial,
} from "./inspection";
import type { Inspection, Preview, Receipt, Scope } from "./types";

const TEXT = new Set([
  ".txt",
  ".md",
  ".markdown",
  ".log",
  ".json",
  ".csv",
  ".tsv",
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".py",
  ".html",
  ".css",
  ".yaml",
  ".yml",
  ".xml",
  ".toml",
  ".ini",
]);
const MAX_FILE = 256 * 1024;
const MAX_TOTAL = 2 * 1024 * 1024;
// Document bounds (P0.6 §10): richer formats get their own, larger budgets —
// real course PDFs dwarf text files. Per-document page/slide/character caps
// live in documents.ts; these bound raw bytes per inspection.
const MAX_DOC_FILE = 32 * 1024 * 1024;
const MAX_DOC_TOTAL = 64 * 1024 * 1024;
const hash = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
const fail = (message: string): never => {
  throw new Error(message);
};
export function within(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return (
    relative === "" ||
    (!relative.startsWith(`..${path.sep}`) &&
      relative !== ".." &&
      !path.isAbsolute(relative))
  );
}
async function exists(target: string): Promise<boolean> {
  try {
    await fs.lstat(target);
    return true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw e;
  }
}
// Re-check every ancestor: symlinks/junctions must not widen a picker grant.
async function assertPlainPath(target: string): Promise<void> {
  let current = path.resolve(target);
  while (true) {
    const stat = await fs.lstat(current);
    if (stat.isSymbolicLink())
      fail("路径包含链接或联接点，未读取。请选择实际文件夹。");
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
}
async function readBounded(
  target: string,
  maxBytes: number = MAX_FILE,
): Promise<{ bytes: Buffer; digest: string }> {
  await assertPlainPath(target);
  const handle = await fs.open(
    target,
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
  );
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size > maxBytes)
      fail("文件超出读取范围，请重新查看。");
    const buffer = Buffer.alloc(maxBytes + 1);
    let size = 0;
    while (size < buffer.length) {
      const read = await handle.read(buffer, size, buffer.length - size, size);
      if (!read.bytesRead) break;
      size += read.bytesRead;
    }
    const after = await handle.stat();
    const named = await fs.lstat(target);
    await assertPlainPath(target);
    if (
      size > maxBytes ||
      before.size !== after.size ||
      before.mtimeMs !== after.mtimeMs ||
      before.ino !== named.ino ||
      before.dev !== named.dev
    )
      fail("文件在查看时发生变化，请重新查看。");
    const bytes = buffer.subarray(0, size);
    return { bytes, digest: hash(bytes) };
  } finally {
    await handle.close();
  }
}
function decode(bytes: Buffer): string | null {
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? "utf-16le"
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? "utf-16be"
        : "utf-8";
  try {
    const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
    return text.includes("\0") ? null : text;
  } catch {
    try {
      const text = new TextDecoder("gb18030", { fatal: true }).decode(bytes);
      return text.includes("\0") ? null : text;
    } catch {
      return null;
    }
  }
}
type Grant = {
  scope: Scope;
  files: Map<string, { path: string; digest: string }>;
  inspection?: Inspection;
  busy: boolean;
  completed: Set<string>;
};
type StoredPreview = {
  preview: Preview;
  source: string;
  grant: Grant;
  used: boolean;
};

/** Only the trusted main process can mint grants, from native picker results.
 * No renderer-supplied path is used as a read or write capability. */
export class LocalMaterials {
  private grants = new Map<string, Grant>();
  private previews = new Map<string, StoredPreview>();
  constructor(private readonly outputRoot: string) {}

  async select(selected: string[]): Promise<Scope> {
    if (!selected.length || selected.length > 30)
      fail("一次请选择 1 到 30 个文件，或一个文件夹。");
    const roots = [...new Set(selected.map((p) => path.resolve(p)))];
    for (const root of roots) {
      await assertPlainPath(root);
      if (within(root, this.outputRoot) || within(this.outputRoot, root))
        fail("这个范围包含 Prompter 的本地收据目录。请选更具体的材料文件夹。");
    }
    const scope: Scope = {
      id: randomUUID(),
      label:
        roots.length === 1
          ? path.basename(roots[0]) || roots[0]
          : `${roots.length} 个选中的文件`,
      roots,
    };
    this.grants.set(scope.id, {
      scope,
      files: new Map(),
      busy: false,
      completed: new Set(),
    });
    return scope;
  }
  revoke(id: string): void {
    const grant = this.grants.get(id);
    if (grant?.busy) fail("当前操作尚未结束，请完成后移除范围。");
    this.grants.delete(id);
    for (const [key, p] of this.previews)
      if (p.preview.scopeId === id) this.previews.delete(key);
  }
  private grant(id: string): Grant {
    return this.grants.get(id) ?? fail("材料权限已失效，请重新选择。");
  }

  async inspect(id: string, goal: string): Promise<Inspection> {
    const grant = this.grant(id);
    if (grant.busy) fail("正在处理这份材料，请稍候。");
    grant.busy = true;
    try {
      grant.files.clear();
      grant.inspection = undefined;
      for (const [key, p] of this.previews)
        if (p.preview.scopeId === id) this.previews.delete(key);
      const materials: ReadMaterial[] = [];
      const limits: string[] = [];
      let budget = 0;
      let docBudget = 0;
      let stopped = false;
      const visit = async (
        target: string,
        root: string,
        depth: number,
      ): Promise<void> => {
        if (materials.length >= 400) {
          stopped = true;
          return;
        }
        const relative = path.relative(root, target) || path.basename(target);
        const selected = grant.scope.roots.findIndex(
          (r) => r === target || within(r, target),
        );
        const name =
          grant.scope.roots.length > 1
            ? `${selected + 1}/${relative}`
            : relative;
        const mid = randomUUID();
        const entry: ReadMaterial = {
          id: mid,
          name,
          state: "deferred",
          bytes: 0,
        };
        if (sensitiveName(target) || sensitiveText(path.basename(target))) {
          materials.push({
            ...entry,
            name: `已封存材料 ${materials.length + 1}`,
            state: "sealed",
            reason: "敏感名称或应用内部目录；未读取正文。",
          });
          return;
        }
        try {
          await assertPlainPath(target);
          const stat = await fs.lstat(target);
          if (stat.isDirectory()) {
            if (depth >= 3) {
              materials.push({
                ...entry,
                reason: "较深的子文件夹未展开；内部数量未知。",
              });
              return;
            }
            const dir = await fs.opendir(target);
            for await (const child of dir) {
              if (materials.length >= 400) {
                stopped = true;
                break;
              }
              await visit(path.join(target, child.name), root, depth + 1);
            }
            return;
          }
          entry.bytes = stat.size;
          if (!stat.isFile()) {
            materials.push({ ...entry, reason: "不是普通文件，未读取。" });
            return;
          }
          const format = documentFormat(target);
          if (!format && !TEXT.has(path.extname(target).toLowerCase())) {
            materials.push({
              ...entry,
              state: "unsupported",
              reason: "当前还不能可靠读取这种格式的正文。",
            });
            return;
          }
          const cap = format ? MAX_DOC_FILE : MAX_FILE;
          const totalCap = format ? MAX_DOC_TOTAL : MAX_TOTAL;
          const spent = format ? docBudget : budget;
          if (stat.size > cap || spent + stat.size > totalCap) {
            materials.push({
              ...entry,
              reason: format
                ? "超过本次文档读取上限（单个 32 MiB、全部文档共 64 MiB），正文未读。"
                : "超过本次读取上限，正文未读。",
            });
            return;
          }
          const { bytes, digest } = await readBounded(target, cap);
          if (format) docBudget += bytes.length;
          else budget += bytes.length;
          if (format) {
            // Rich local document eyes (P0.6 Capability A): extraction is
            // local and deterministic; the output passes the same sensitivity
            // gate as any other text before it becomes evidence.
            const extraction = await extractDocument(bytes, format);
            if (extraction.status === "unreadable") {
              materials.push({
                ...entry,
                state: "unsupported",
                reason: extraction.reason,
              });
              return;
            }
            if (sensitiveText(extraction.text)) {
              materials.push({
                ...entry,
                name: `已封存材料 ${materials.length + 1}`,
                state: "sealed",
                reason: "本地筛查在文档正文中发现敏感线索；内容未进入分析。",
              });
              return;
            }
            materials.push({
              ...entry,
              state: "read",
              text: extraction.text,
              digest,
              excerpt: extraction.text.slice(0, 2000),
              title: extraction.title,
              titleAt: extraction.titleAt,
              lineLocations: extraction.lineLocations,
            });
            limits.push(...extraction.notes);
            grant.files.set(mid, { path: target, digest });
            return;
          }
          const text = decode(bytes);
          if (text === null || sensitiveText(text)) {
            materials.push({
              ...entry,
              name: `已封存材料 ${materials.length + 1}`,
              state: "sealed",
              reason:
                text === null
                  ? "无法可靠解码，未进入内容分析。"
                  : "本地筛查发现敏感线索；内容未进入分析。",
            });
            return;
          }
          materials.push({
            ...entry,
            state: "read",
            text,
            digest,
            excerpt: text.slice(0, 2000),
          });
          grant.files.set(mid, { path: target, digest });
        } catch {
          materials.push({
            ...entry,
            reason: "无法安全读取：可能是权限、链接或文件发生变化。",
          });
        }
      };
      for (const root of grant.scope.roots) {
        const stat = await fs.lstat(root);
        await visit(root, stat.isDirectory() ? root : path.dirname(root), 0);
      }
      if (stopped)
        limits.push(
          "已达到 400 个可见项目上限，其余数量未知；以下计数不是整个文件夹的总数。",
        );
      limits.push(
        "最多展开 3 层。封存目录和未展开目录各计为 1 项，不包含内部文件数量。空目录不计数。",
      );
      grant.inspection = summarize(
        grant.scope,
        materials,
        goal.slice(0, 8000),
        limits,
      );
      const done = grant.inspection.proposals.filter((p) => {
        const file = grant.files.get(p.materialId);
        return file && grant.completed.has(`${file.path}\0${file.digest}`);
      });
      grant.inspection.proposals = grant.inspection.proposals.filter(
        (p) => !done.includes(p),
      );
      grant.inspection.keep.push(...done.map((p) => p.from));
      if (done.length && !grant.inspection.proposals.length)
        grant.inspection.next =
          "这次有依据的整理副本已经核验过，不再重复生成。其余材料先留着；可以补充新的线索，继续同一件事。";
      return grant.inspection;
    } finally {
      grant.busy = false;
    }
  }
  inspection(id: string): Inspection {
    const grant = this.grant(id);
    if (grant.busy) fail("材料正在重新查看，请稍后再试。");
    return grant.inspection ?? fail("请先只读查看材料。");
  }
  async preview(id: string, proposalId: string): Promise<Preview> {
    const grant = this.grant(id);
    const proposal =
      this.inspection(id).proposals.find((p) => p.id === proposalId) ??
      fail("建议已失效，请重新查看。");
    const file =
      grant.files.get(proposal.materialId) ??
      fail("这份材料不在可操作范围内。");
    const to = proposal.to;
    if (
      ["receipt.json", "result.json", "result.json.tmp"].includes(
        to.toLowerCase(),
      ) ||
      path.basename(to) !== to ||
      /[<>:"/\\|?*\x00-\x1f]/.test(to) ||
      /[. ]$/.test(to) ||
      /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(to) ||
      path.extname(to) !== path.extname(file.path)
    )
      fail("副本名称不安全，停止操作。");
    const siblings = await fs.readdir(path.dirname(file.path));
    if (siblings.some((n) => n.toLowerCase() === to.toLowerCase()))
      fail("原文件夹已有同名文件。为避免混淆，停止这项建议；未修改任何文件。");
    const current = await readBounded(file.path);
    if (current.digest !== file.digest)
      fail("原文件已变化，旧建议已失效。请重新查看。");
    const pid = randomUUID();
    const output = path.join(this.outputRoot, pid, to);
    if (output.length > 240 || grant.scope.roots.some((r) => within(r, output)))
      fail("副本路径不适合安全写入，已停止。");
    const preview: Preview = {
      id: pid,
      scopeId: id,
      proposal,
      output,
      digest: file.digest,
    };
    this.previews.set(pid, { preview, source: file.path, grant, used: false });
    return preview;
  }
  async execute(id: string, confirmed: boolean): Promise<Receipt> {
    if (confirmed !== true) fail("需要先预览并明确确认，尚未写入。");
    const stored = this.previews.get(id) ?? fail("预览已失效，请重新预览。");
    if (stored.used || stored.grant.busy)
      fail("这个预览正在处理或已使用，请重新预览。");
    this.grant(stored.preview.scopeId);
    stored.used = true;
    stored.grant.busy = true;
    const { preview, source, grant } = stored;
    const folder = path.dirname(preview.output);
    const receipt: Receipt = {
      id,
      at: new Date().toISOString(),
      scopeLabel: grant.scope.label,
      status: "prepared",
      proposed: 1,
      executed: 0,
      verified: 0,
      from: preview.proposal.from,
      to: preview.proposal.to,
      source,
      output: preview.output,
      digest: preview.digest,
      sourceUnchanged: false,
      path: path.join(folder, "receipt.json"),
      note: "操作已准备；尚未证明完成。",
      residue: (grant.inspection?.counts.total ?? 1) - 1,
    };
    try {
      // Revalidate at commit time; no source mutation primitive exists here.
      const before = await readBounded(source);
      if (before.digest !== preview.digest)
        fail("确认前原文件已变化，请重新查看。");
      const siblings = await fs.readdir(path.dirname(source));
      if (
        siblings.some(
          (n) => n.toLowerCase() === preview.proposal.to.toLowerCase(),
        )
      )
        fail("确认前出现同名文件，已停止。");
      await assertPlainPath(path.dirname(this.outputRoot));
      if (!(await exists(this.outputRoot))) await fs.mkdir(this.outputRoot);
      await assertPlainPath(this.outputRoot);
      if (await exists(folder)) fail("输出位置已存在，未覆盖任何文件。");
      await fs.mkdir(folder);
      await assertPlainPath(folder);
      await fs.writeFile(receipt.path, JSON.stringify(receipt, null, 2), {
        flag: "wx",
        mode: 0o600,
      });
      // Exclusive create from the bytes whose identity the preview displayed.
      const out = await fs.open(preview.output, "wx", 0o600);
      try {
        await out.writeFile(before.bytes);
        await out.sync();
      } finally {
        await out.close();
      }
      receipt.executed = 1;
      const after = await readBounded(source);
      const copied = await readBounded(preview.output);
      const census = await fs.readdir(folder);
      receipt.sourceUnchanged = after.digest === preview.digest;
      if (
        !receipt.sourceUnchanged ||
        copied.digest !== preview.digest ||
        census.length !== 2 ||
        !census.includes(preview.proposal.to)
      )
        fail("核验没有通过；保留现场，不能声称成功。");
      receipt.status = "verified";
      receipt.verified = 1;
      receipt.note =
        "整理副本与查看时原文的 SHA-256 一致；原路径内容再次核对一致。只核验了这一个文件，没有检查整个文件夹或文件能否被其他应用正常打开。";
      await this.finishReceipt(receipt);
      grant.completed.add(`${source}\0${preview.digest}`);
      return receipt;
    } catch {
      receipt.status = "incomplete";
      receipt.verified = 0;
      receipt.note =
        "未完成或核验未通过。可能是文件变化、名称冲突或写入失败。不要把留存副本视为完成结果；原文件未被本工具修改。请重新查看材料。";
      if (await exists(receipt.path)) {
        await this.finishReceipt(receipt);
        return receipt;
      }
      return fail(
        "操作已停止：文件变化、冲突或写入条件不满足。原文件未被本工具修改，请重新查看。",
      );
    } finally {
      grant.busy = false;
    }
  }
  private async finishReceipt(receipt: Receipt): Promise<void> {
    // Keep the prepared journal, publish a separate final record atomically.
    const final = path.join(path.dirname(receipt.path), "result.json");
    const temp = final + ".tmp";
    await fs.writeFile(temp, JSON.stringify(receipt, null, 2), {
      flag: "wx",
      mode: 0o600,
    });
    await fs.rename(temp, final);
  }
  async receipts(): Promise<Receipt[]> {
    if (!(await exists(this.outputRoot))) return [];
    await assertPlainPath(this.outputRoot);
    const result: Receipt[] = [];
    for (const name of await fs.readdir(this.outputRoot)) {
      if (!/^[0-9a-f-]{36}$/.test(name)) continue;
      const folder = path.join(this.outputRoot, name);
      try {
        await assertPlainPath(folder);
        const final = path.join(folder, "result.json");
        const journal = await readBounded(
          (await exists(final)) ? final : path.join(folder, "receipt.json"),
        );
        const record = JSON.parse(journal.bytes.toString("utf8")) as Receipt;
        if (
          record.id !== name ||
          typeof record.to !== "string" ||
          path.basename(record.to) !== record.to ||
          /[\\/]/.test(record.to) ||
          record.path !== path.join(folder, "receipt.json") ||
          record.output !== path.join(folder, record.to) ||
          !/^[0-9a-f]{64}$/.test(record.digest) ||
          !["prepared", "verified", "incomplete"].includes(record.status) ||
          record.proposed !== 1 ||
          ![0, 1].includes(record.executed) ||
          ![0, 1].includes(record.verified) ||
          record.verified > record.executed ||
          (record.status === "verified" &&
            (record.verified !== 1 || !record.sourceUnchanged)) ||
          typeof record.at !== "string"
        )
          throw new Error("Invalid receipt");
        // A saved receipt is historical, not proof that the current copy survived.
        if (record.status === "verified") {
          try {
            const copied = await readBounded(record.output);
            if (copied.digest !== record.digest) throw new Error("changed");
          } catch {
            record.status = "incomplete";
            record.verified = 0;
            record.note =
              "收据记录过完成，但当前副本已变化、缺失或不可读；现在不能确认它仍与当时一致。";
          }
        }
        result.push(record);
      } catch {
        result.push({
          id: name,
          scopeLabel: "无法读取的记录",
          at: "",
          status: "incomplete",
          proposed: 0,
          executed: 0,
          verified: 0,
          from: "未知",
          to: "记录已损坏或不可读",
          source: "",
          output: folder,
          digest: "",
          sourceUnchanged: false,
          path: path.join(folder, "receipt.json"),
          note: "无法验证这份操作记录。请查看保留的现场；不能据此声称已完成。",
          residue: 0,
        });
      }
    }
    return result.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30);
  }
  async receiptFolder(id: string): Promise<string> {
    const receipt =
      (await this.receipts()).find((r) => r.id === id) ??
      fail("收据不存在或已损坏。");
    const folder = path.join(this.outputRoot, receipt.id);
    await assertPlainPath(folder);
    return folder;
  }
}
