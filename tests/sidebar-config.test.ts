import { beforeEach, describe, expect, it } from "vitest";
import {
  loadKnownWorkspaces,
  loadSidebarCollapsed,
  loadSidebarView,
  saveKnownWorkspaces,
  saveSidebarCollapsed,
  saveSidebarView,
} from "@/lib/config";

/**
 * v0.6.1 sidebar v3: the three new raw-top-level keys of the EXISTING
 * intent-compiler.config.v1 document (`sidebarView` / `sidebarCollapsed` /
 * `knownWorkspaces`). Lenient like pinnedWorkspaces and ui.theme: missing or
 * garbage values resolve to defaults and never invalidate the rest of the
 * stored config.
 */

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

describe("sidebarView", () => {
  it("defaults to projects when the key or the document is missing", () => {
    expect(loadSidebarView()).toBe("projects");
    storage.setItem(CONFIG_KEY, JSON.stringify({ provider: "mock", model: "m", apiKey: "k" }));
    expect(loadSidebarView()).toBe("projects");
  });

  it("round-trips grouped/projects and preserves unrelated keys", () => {
    saveSidebarView("grouped");
    expect(loadSidebarView()).toBe("grouped");
    saveSidebarView("projects");
    expect(loadSidebarView()).toBe("projects");

    storage.setItem(
      CONFIG_KEY,
      JSON.stringify({ provider: "openai", model: "gpt", apiKey: "k", ui: { theme: "dark" } }),
    );
    saveSidebarView("grouped");
    const doc = JSON.parse(storage.getItem(CONFIG_KEY) ?? "{}") as Record<string, unknown>;
    expect(doc.provider).toBe("openai");
    expect(doc.ui).toEqual({ theme: "dark" });
    expect(loadSidebarView()).toBe("grouped");
  });

  it("treats unrecognized values as projects", () => {
    storage.setItem(CONFIG_KEY, JSON.stringify({ sidebarView: "timeline" }));
    expect(loadSidebarView()).toBe("projects");
  });
});

describe("sidebarCollapsed", () => {
  it("defaults to false and round-trips the rail preference", () => {
    expect(loadSidebarCollapsed()).toBe(false);
    saveSidebarCollapsed(true);
    expect(loadSidebarCollapsed()).toBe(true);
    saveSidebarCollapsed(false);
    expect(loadSidebarCollapsed()).toBe(false);
  });

  it("treats non-boolean values as false", () => {
    storage.setItem(CONFIG_KEY, JSON.stringify({ sidebarCollapsed: "yes" }));
    expect(loadSidebarCollapsed()).toBe(false);
  });
});

describe("knownWorkspaces", () => {
  it("defaults to an empty array and round-trips registered folders", () => {
    expect(loadKnownWorkspaces()).toEqual([]);
    saveKnownWorkspaces(["D:\\code\\a", "D:/code/b"]);
    expect(loadKnownWorkspaces()).toEqual(["D:\\code\\a", "D:/code/b"]);
  });

  it("drops non-string entries; corrupt documents resolve to []", () => {
    storage.setItem(CONFIG_KEY, JSON.stringify({ knownWorkspaces: ["D:/ok", 42, null, ""] }));
    expect(loadKnownWorkspaces()).toEqual(["D:/ok"]);
    storage.setItem(CONFIG_KEY, "{corrupt");
    expect(loadKnownWorkspaces()).toEqual([]);
    storage.setItem(CONFIG_KEY, JSON.stringify({ knownWorkspaces: "D:/not-an-array" }));
    expect(loadKnownWorkspaces()).toEqual([]);
  });

  it("overwrites on save while preserving the other config keys", () => {
    storage.setItem(
      CONFIG_KEY,
      JSON.stringify({ pinnedWorkspaces: ["ws:D:/pinned"], sidebarCollapsed: true }),
    );
    saveKnownWorkspaces(["D:/new"]);
    const doc = JSON.parse(storage.getItem(CONFIG_KEY) ?? "{}") as Record<string, unknown>;
    expect(doc.pinnedWorkspaces).toEqual(["ws:D:/pinned"]);
    expect(doc.sidebarCollapsed).toBe(true);
    expect(loadKnownWorkspaces()).toEqual(["D:/new"]);
  });
});
