import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { LocalMaterials, within } from "../../src/next/local";
import { sensitiveText } from "../../src/next/inspection";

let temp: string, source: string, output: string, local: LocalMaterials;
const fixture = path.resolve("tests/next/fixtures/mess");
async function census(root: string): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const name of await fs.readdir(root)) {
    const target = path.join(root, name);
    const stat = await fs.lstat(target);
    result[name] = stat.isFile()
      ? createHash("sha256")
          .update(await fs.readFile(target))
          .digest("hex")
      : "directory";
  }
  return result;
}
beforeEach(async () => {
  const testRoot = path.resolve(".p0-local");
  await fs.mkdir(testRoot, { recursive: true });
  temp = await fs.mkdtemp(path.join(testRoot, "prompter-p0-test-"));
  source = path.join(temp, "chosen");
  output = path.join(temp, "receipts");
  await fs.cp(fixture, source, { recursive: true });
  local = new LocalMaterials(output);
});
afterEach(async () => {
  if (
    temp.startsWith(path.join(path.resolve(".p0-local"), "prompter-p0-test-"))
  )
    await fs.rm(temp, { recursive: true, force: true });
});
async function inspect() {
  const scope = await local.select([source]);
  return local.inspect(scope.id, "这个文件夹太乱了，帮我看看并整理一下。");
}
async function preview() {
  const i = await inspect();
  return local.preview(i.scope.id, i.proposals[0].id);
}

describe("picker scope and read-only evidence", () => {
  it("denies ambient access, traversal, revoked grants and receipt-root overlap", async () => {
    expect(within(source, path.join(source, "..", "outside"))).toBe(false);
    await expect(local.inspect(source, "看看")).rejects.toThrow("权限");
    await expect(local.select([temp])).rejects.toThrow("收据目录");
    const scope = await local.select([source]);
    local.revoke(scope.id);
    await expect(local.inspect(scope.id, "看看")).rejects.toThrow("权限");
  });
  it("inspects before asking, derives all counts and supports keep, duplicates, relations and inference", async () => {
    const before = await census(source);
    const i = await inspect();
    expect(i.counts).toEqual({
      total: 7,
      read: 5,
      sealed: 1,
      unsupported: 1,
      deferred: 0,
    });
    expect(i.materials.map((m) => m.id).length).toBe(
      new Set(i.materials.map((m) => m.id)).size,
    );
    expect(i.counts.total).toBe(
      Object.values(i.counts)
        .slice(1)
        .reduce((a, b) => a + b, 0),
    );
    expect(i.proposals).toHaveLength(1);
    expect(i.proposals[0].to).toBe("春季活动安排.md");
    expect(i.proposals[0].reason.state).toBe("observed");
    expect(i.proposals[0].reason.sources[0].quote).toBe("# 春季活动安排");
    expect(i.keep).toContain("活动预算.md");
    expect(
      i.findings.some(
        (f) => f.state === "observed" && f.text.includes("逐字节相同"),
      ),
    ).toBe(true);
    expect(
      i.findings.some(
        (f) => f.state === "observed" && f.text.includes("提到了"),
      ),
    ).toBe(true);
    expect(i.findings.some((f) => f.state === "inferred")).toBe(true);
    expect(i.findings.some((f) => f.state === "unknown")).toBe(true);
    for (const f of i.findings.filter((f) => f.state === "observed"))
      expect(f.sources.length).toBeGreaterThan(0);
    expect(await census(source)).toEqual(before);
    await expect(fs.access(output)).rejects.toThrow();
  });
  it("seals name, middle-of-file credential, invalid decoding and opaque material before any semantic output", async () => {
    const synthetic = "sk-" + "X".repeat(28);
    await fs.writeFile(
      path.join(source, "ordinary.md"),
      "# Notes\n" + "a".repeat(90_000) + synthetic + "z".repeat(90_000),
    );
    await fs.writeFile(
      path.join(source, "invalid.txt"),
      Buffer.from([0xff, 0, 0xfe]),
    );
    const i = await inspect();
    expect(i.counts.sealed).toBe(3);
    expect(JSON.stringify(i)).not.toContain(synthetic);
    expect(JSON.stringify(i)).not.toContain("ordinary.md");
    expect(JSON.stringify(i)).not.toContain("Synthetic fixture");
    expect(
      i.materials
        .filter((m) => m.state !== "read")
        .every((m) => !m.excerpt && !m.title),
    ).toBe(true);
    expect(sensitiveText("password = 'example-value' ")).toBe(true);
  });
  it("refuses symlink/junction escape and bounds large/deep files", async () => {
    const outside = path.join(temp, "outside");
    await fs.mkdir(outside);
    await fs.writeFile(path.join(outside, "private.md"), "DO NOT READ");
    await fs.symlink(outside, path.join(source, "linked"), "junction");
    await fs.writeFile(
      path.join(source, "large.txt"),
      "a".repeat(256 * 1024 + 1),
    );
    const deep = path.join(source, "a", "b", "c");
    await fs.mkdir(deep, { recursive: true });
    await fs.writeFile(path.join(deep, "hidden.txt"), "NOT IN SCOPE");
    const i = await inspect();
    expect(i.counts.deferred).toBe(3);
    expect(JSON.stringify(i)).not.toContain("DO NOT READ");
    expect(JSON.stringify(i)).not.toContain("NOT IN SCOPE");
  });
  it("declares censored counts when the entry limit is reached", async () => {
    await Promise.all(
      Array.from({ length: 402 }, (_, n) =>
        fs.writeFile(path.join(source, `opaque-${n}.bin`), ""),
      ),
    );
    const i = await inspect();
    expect(i.counts.total).toBe(400);
    expect(i.limitations.join(" ")).toContain("其余数量未知");
  }, 15_000);
});

describe("preview -> explicit confirmation -> copy -> independent verification", () => {
  it("never creates source or output writes before confirmation", async () => {
    const before = await census(source);
    const p = await preview();
    await expect(local.execute(p.id, false)).rejects.toThrow("确认");
    await expect(local.execute("forged-id", true)).rejects.toThrow("失效");
    expect(await census(source)).toEqual(before);
    await expect(fs.access(output)).rejects.toThrow();
  });
  it("matches preview exactly, records residue and persists proof across app restart", async () => {
    const before = await census(source);
    const p = await preview();
    const r = await local.execute(p.id, true);
    expect(r).toMatchObject({
      status: "verified",
      proposed: 1,
      executed: 1,
      verified: 1,
      from: p.proposal.from,
      to: p.proposal.to,
      sourceUnchanged: true,
      output: p.output,
      digest: p.digest,
      residue: 6,
    });
    expect(await fs.readFile(r.output)).toEqual(
      await fs.readFile(path.join(source, "001.md")),
    );
    expect(await census(source)).toEqual(before);
    const reopened = new LocalMaterials(output);
    expect((await reopened.receipts())[0]).toMatchObject({
      id: r.id,
      verified: 1,
    });
    await expect(local.execute(p.id, true)).rejects.toThrow("已使用");
    const prepared = JSON.parse(await fs.readFile(r.path, "utf8"));
    expect(prepared.status).toBe("prepared");
    const continued = await local.inspect(p.scopeId, "继续整理这批材料");
    expect(continued.proposals).toHaveLength(0);
    expect(continued.next).toContain("不再重复生成");
  });
  it("stops on case-insensitive collision at preview and again at execution", async () => {
    let i = await inspect();
    await fs.writeFile(path.join(source, "春季活动安排.md"), "other material");
    await expect(local.preview(i.scope.id, i.proposals[0].id)).rejects.toThrow(
      "同名",
    );
    await fs.unlink(path.join(source, "春季活动安排.md"));
    const p = await preview();
    await fs.writeFile(
      path.join(source, p.proposal.to),
      "collision after preview",
    );
    await expect(local.execute(p.id, true)).rejects.toThrow("停止");
    expect(await fs.readFile(path.join(source, p.proposal.to), "utf8")).toBe(
      "collision after preview",
    );
    await expect(fs.access(output)).rejects.toThrow();
  });
  it("stops stale previews, revoked previews, sealed proposals and changed sources", async () => {
    const p = await preview();
    await fs.appendFile(path.join(source, "001.md"), "\nchanged");
    await expect(local.execute(p.id, true)).rejects.toThrow("停止");
    const next = await preview();
    await local.inspect(next.scopeId, "重新查看");
    await expect(local.execute(next.id, true)).rejects.toThrow("失效");
    const i = await inspect();
    const sealed = i.materials.find((m) => m.state === "sealed")!;
    await expect(
      local.preview(i.scope.id, `copy-${sealed.id}`),
    ).rejects.toThrow("失效");
    const last = await preview();
    local.revoke(last.scopeId);
    await expect(local.execute(last.id, true)).rejects.toThrow("失效");
  });
  it("does not overwrite an existing destination directory or concurrent click", async () => {
    const p = await preview();
    await fs.mkdir(path.dirname(p.output), { recursive: true });
    await fs.writeFile(p.output, "must survive");
    await expect(local.execute(p.id, true)).rejects.toThrow("停止");
    expect(await fs.readFile(p.output, "utf8")).toBe("must survive");
    const p2 = await preview();
    const r = await Promise.allSettled([
      local.execute(p2.id, true),
      local.execute(p2.id, true),
    ]);
    expect(r.filter((v) => v.status === "fulfilled")).toHaveLength(1);
  });
  it("never presents a changed or missing output as currently verified", async () => {
    const p = await preview();
    const r = await local.execute(p.id, true);
    await fs.writeFile(r.output, "changed by someone else");
    expect((await local.receipts())[0]).toMatchObject({
      status: "incomplete",
      verified: 0,
    });
    await fs.unlink(r.output);
    expect((await local.receipts())[0]).toMatchObject({
      status: "incomplete",
      verified: 0,
    });
  });
  it("retains interrupted prepared receipts without claiming success", async () => {
    const p = await preview();
    const r = await local.execute(p.id, true);
    await fs.unlink(path.join(path.dirname(r.path), "result.json"));
    expect((await new LocalMaterials(output).receipts())[0]).toMatchObject({
      status: "prepared",
      verified: 0,
    });
  });

  it("rejects corrupt or path-forged receipts without reading outside its own output", async () => {
    const p = await preview();
    const r = await local.execute(p.id, true);
    const final = path.join(path.dirname(r.path), "result.json");
    await fs.writeFile(
      final,
      JSON.stringify({
        ...r,
        to: "../../outside.txt",
        output: path.join(output, "outside.txt"),
      }),
    );
    expect((await local.receipts())[0]).toMatchObject({
      status: "incomplete",
      verified: 0,
      to: "记录已损坏或不可读",
    });
    expect(await local.receiptFolder(r.id)).toBe(path.dirname(r.path));
    await fs.writeFile(final, "broken json");
    expect((await local.receipts())[0].status).toBe("incomplete");
  });

  it("keeps individually chosen names unambiguous and never fabricates a reference target", async () => {
    const other = path.join(temp, "other");
    await fs.mkdir(other);
    await fs.writeFile(path.join(other, "活动预算.md"), "# Another budget\n");
    const scope = await local.select([
      path.join(source, "活动预算.md"),
      path.join(other, "活动预算.md"),
      path.join(source, "001.md"),
    ]);
    const i = await local.inspect(scope.id, "查看引用");
    expect(new Set(i.materials.map((m) => m.name)).size).toBe(3);
    expect(i.findings.some((f) => f.text.includes("提到了"))).toBe(false);
  });

  it("blocks case-folded collisions and journal-reserved output names", async () => {
    await fs.writeFile(path.join(source, "001.md"), "# Event Plan\n");
    await fs.writeFile(path.join(source, "event plan.MD"), "existing");
    const i = await inspect();
    await expect(local.preview(i.scope.id, i.proposals[0].id)).rejects.toThrow(
      "同名",
    );
    await fs.writeFile(path.join(source, "002.json"), "# result\n");
    const j = await inspect();
    const proposal = j.proposals.find((p) => p.to === "result.json")!;
    await expect(local.preview(j.scope.id, proposal.id)).rejects.toThrow(
      "不安全",
    );
  });
});
