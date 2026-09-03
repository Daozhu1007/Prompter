import { beforeEach, describe, expect, it } from "vitest";
import {
  loadPinnedWorkspaces,
  savePinnedWorkspaces,
} from "@/lib/config";
import {
  endSessionRun,
  interruptSessionRun,
  isMeaningfulSession,
  loadSessionsStore,
  patchSessionMeta,
  saveSessionsStore,
  upsertSession,
} from "@/lib/persistence/storage";
import { emptySessionsStore } from "@/lib/schemas";
import { emptySession } from "@/lib/types";

/**
 * v0.6 session↔workspace anchoring (S2) and run bookkeeping (S6). The
 * migration contract is "undefined ok": a pre-v0.6 store entry must keep
 * loading unchanged, and the new fields must round-trip through the real
 * localStorage document.
 */

const STORE_KEY = "intent-compiler.sessions.v1";
const CONFIG_KEY = "intent-compiler.config.v1";

class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
}

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  (globalThis as { window?: unknown }).window = { localStorage: storage };
});

function meaningfulState() {
  const state = emptySession();
  state.originalIdea = "Build a todo app";
  state.phase = "done";
  return state;
}

describe("stored session schema — workspacePath/run migration", () => {
  it("loads a pre-v0.6 entry with both new fields undefined", () => {
    const doc = emptySessionsStore();
    doc.sessions = [
      {
        id: "legacy-1",
        createdAt: "2026-09-01T10:00:00.000Z",
        updatedAt: "2026-09-01T10:00:00.000Z",
        state: { ...meaningfulState(), phase: "waitingForUser" },
      },
    ];
    storage.setItem(STORE_KEY, JSON.stringify(doc));

    const { store } = loadSessionsStore();
    expect(store.sessions).toHaveLength(1);
    expect(store.sessions[0].workspacePath).toBeUndefined();
    expect(store.sessions[0].run).toBeUndefined();
    expect(store.sessions[0].state.phase).toBe("waitingForUser");
  });

  it("round-trips workspacePath and run through the persisted document", () => {
    const { store } = loadSessionsStore();
    const next = patchSessionMeta(upsertSession(store, "s-1", meaningfulState()), "s-1", {
      workspacePath: "C:/Users/dev/Prompter/Workspaces/todo-app-20260903",
      run: { harnessId: "opencode", status: "running", startedAt: "2026-09-03T07:00:00.000Z" },
    });
    saveSessionsStore(next);

    const reloaded = loadSessionsStore().store;
    expect(reloaded.sessions[0].workspacePath).toBe(
      "C:/Users/dev/Prompter/Workspaces/todo-app-20260903",
    );
    expect(reloaded.sessions[0].run).toEqual({
      harnessId: "opencode",
      status: "running",
      startedAt: "2026-09-03T07:00:00.000Z",
    });
  });

  it("rejects an invalid run harness id instead of corrupting the store", () => {
    const doc = emptySessionsStore();
    doc.sessions = [
      {
        id: "s-1",
        createdAt: "2026-09-03T07:00:00.000Z",
        updatedAt: "2026-09-03T07:00:00.000Z",
        state: meaningfulState(),
        // @ts-expect-error deliberately invalid harness id from an older bug
        run: { harnessId: "codex", status: "running", startedAt: "x" },
      },
    ];
    storage.setItem(STORE_KEY, JSON.stringify(doc));
    // Corrupt entries are dropped (start clean) — never crash the sidebar.
    const { store, migrated } = loadSessionsStore();
    expect(migrated).toBe(false);
    expect(store.sessions).toHaveLength(0);
  });
});

describe("patchSessionMeta / endSessionRun (S6)", () => {
  it("attaches meta without touching the state machine", () => {
    const doc = emptySessionsStore();
    doc.sessions = [{ id: "s-1", createdAt: "t", updatedAt: "t", state: meaningfulState() }];
    const next = patchSessionMeta(doc, "s-1", { workspacePath: "D:/ws/proj" });
    expect(next.sessions[0].workspacePath).toBe("D:/ws/proj");
    expect(next.sessions[0].state).toBe(doc.sessions[0].state);
    expect(patchSessionMeta(doc, "missing", { workspacePath: "D:/ws/proj" })).toEqual(doc);
  });

  it("records a natural exit but preserves an explicit user Stop", () => {
    const doc = emptySessionsStore();
    doc.sessions = [
      {
        id: "s-1",
        createdAt: "t",
        updatedAt: "t",
        state: meaningfulState(),
        run: { harnessId: "zcode", status: "running", startedAt: "t0" },
      },
    ];
    const exited = endSessionRun(doc, "s-1", "t1");
    expect(exited.sessions[0].run).toEqual({
      harnessId: "zcode",
      status: "exit",
      startedAt: "t0",
      endedAt: "t1",
    });

    const stopped = patchSessionMeta(doc, "s-1", {
      run: { harnessId: "zcode", status: "stopped", startedAt: "t0" },
    });
    const keptStopped = endSessionRun(stopped, "s-1", "t1");
    expect(keptStopped.sessions[0].run).toEqual({
      harnessId: "zcode",
      status: "stopped",
      startedAt: "t0",
    });
    expect(endSessionRun(doc, "missing", "t1")).toEqual(doc);
  });

  it("flips a stale running run to interrupted on restart, touching nothing else", () => {
    const doc = emptySessionsStore();
    doc.sessions = [
      {
        id: "s-run",
        createdAt: "t",
        updatedAt: "t",
        state: meaningfulState(),
        run: { harnessId: "opencode", status: "running", startedAt: "t0" },
      },
      {
        id: "s-stop",
        createdAt: "t",
        updatedAt: "t",
        state: meaningfulState(),
        run: { harnessId: "zcode", status: "stopped", startedAt: "t0" },
      },
    ];
    const next = interruptSessionRun(doc, "s-run");
    expect(next.sessions[0].run).toEqual({
      harnessId: "opencode",
      status: "interrupted",
      startedAt: "t0",
    });
    expect(next.sessions[1].run?.status).toBe("stopped");
    expect(interruptSessionRun(doc, "missing")).toEqual(doc);
  });

  it("keeps isMeaningfulSession semantics untouched by the new fields", () => {
    expect(isMeaningfulSession(meaningfulState())).toBe(true);
    expect(isMeaningfulSession(emptySession())).toBe(false);
  });
});

describe("pinnedWorkspaces config round-trip (S7)", () => {
  it("saves and loads pinned keys inside the existing config document", () => {
    savePinnedWorkspaces(["ws:C:/work/a", "default"]);
    expect(loadPinnedWorkspaces()).toEqual(["ws:C:/work/a", "default"]);
    // Raw document must carry it at the top level.
    expect(JSON.parse(storage.getItem(CONFIG_KEY)!).pinnedWorkspaces).toEqual([
      "ws:C:/work/a",
      "default",
    ]);
  });

  it("keeps unknown/non-string values non-fatal and preserves other config keys", () => {
    storage.setItem(
      CONFIG_KEY,
      JSON.stringify({ provider: "openai", model: "gpt-5", apiKey: "k", pinnedWorkspaces: "junk" }),
    );
    expect(loadPinnedWorkspaces()).toEqual([]);

    savePinnedWorkspaces(["ws:C:/work/a"]);
    const doc = JSON.parse(storage.getItem(CONFIG_KEY)!) as Record<string, unknown>;
    expect(doc.provider).toBe("openai");
    expect(doc.model).toBe("gpt-5");
  });

  it("resolves to empty without any stored config or window", () => {
    savePinnedWorkspaces([]);
    expect(loadPinnedWorkspaces()).toEqual([]);
    const bare = loadPinnedWorkspaces;
    (globalThis as { window?: unknown }).window = undefined;
    expect(bare()).toEqual([]);
    (globalThis as { window?: unknown }).window = { localStorage: storage };
  });
});
