import { afterEach, describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SIDEBAR_DRAWER_MAX_WIDTH } from "@/lib/constants";
import { Sidebar } from "@/components/Sidebar";

/*
 * v0.7.4 sidebar UX cleanup, as component-level regression tests. Tests run
 * in vitest's node environment, so the Sidebar is rendered with
 * react-dom/server (static markup, no effects) against a fake window whose
 * matchMedia simulates a real viewport width: any `(max-width: Npx)` query
 * matches iff the simulated viewport is ≤ N px. The state initializers read
 * window.localStorage, so the persisted sidebarCollapsed preference is
 * planted the same way the app stores it.
 */

const CONFIG_KEY = "intent-compiler.config.v1";

/** "Narrow but not mobile": a tablet-ish width that the old code force-railed (≤900px). */
const NARROW_BUT_NOT_MOBILE_WIDTH = 720;
/** A genuinely small screen inside the drawer breakpoint. */
const MOBILE_WIDTH = 480;

class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
}

type Fixture = {
  html: string;
  queries: string[];
};

/**
 * Install a fake window simulating `viewportWidth` px, with the config
 * document pre-seeded from `config`. matchMedia answers every max-width query
 * against the simulated width, so a reintroduced 900px auto-rail query would
 * really match and flip the sidebar into rail mode (making these tests fail
 * again, as they should).
 */
function renderSidebarAt(viewportWidth: number, config: Record<string, unknown> = {}): Fixture {
  const queries: string[] = [];
  const storage = new MemoryStorage();
  if (Object.keys(config).length > 0) {
    storage.setItem(CONFIG_KEY, JSON.stringify(config));
  }
  (globalThis as { window?: unknown }).window = {
    localStorage: storage,
    matchMedia: (query: string) => {
      queries.push(query);
      const match = /max-width:\s*(\d+)px/.exec(query);
      const maxPx = match ? Number(match[1]) : null;
      return {
        matches: maxPx !== null && viewportWidth <= maxPx,
        media: query,
        addEventListener() {},
        removeEventListener() {},
      };
    },
  };

  const html = renderToStaticMarkup(
    createElement(Sidebar, {
      sessions: [],
      activeId: null,
      pinned: [],
      onNew: () => {},
      onOpenSettings: () => {},
      onOpen: () => {},
      onDelete: () => {},
      onTogglePin: () => {},
      onOpenFolder: () => {},
      onOpenPreview: () => {},
      previewUrlFor: () => null,
    }),
  );
  return { html, queries };
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe("sidebar viewport behavior (v0.7.4)", () => {
  it("desktop widths default to the expanded sidebar", () => {
    const { html, queries } = renderSidebarAt(1280);
    expect(html).toContain('class="sidebar"');
    expect(html).not.toContain("sidebar-rail");
    expect(html).toContain("New Idea");
    expect(html).toContain('aria-label="Collapse sidebar"');
    // Only the drawer breakpoint is ever queried.
    expect(queries).toEqual([`(max-width: ${SIDEBAR_DRAWER_MAX_WIDTH}px)`]);
  });

  it("narrow-but-not-mobile widths no longer force the rail", () => {
    const { html, queries } = renderSidebarAt(NARROW_BUT_NOT_MOBILE_WIDTH);
    // A 720px viewport would have matched the old (max-width: 900px) query and
    // force-collapsed; now it must render the full sidebar like any desktop.
    expect(html).toContain('class="sidebar"');
    expect(html).not.toContain("sidebar-rail");
    // The auto-rail breakpoint is gone outright — the 900px query is never made.
    expect(queries.some((query) => query.includes("900"))).toBe(false);
  });

  it("a user-collapsed sidebar still renders the rail, at any desktop width", () => {
    const { html } = renderSidebarAt(NARROW_BUT_NOT_MOBILE_WIDTH, { sidebarCollapsed: true });
    expect(html).toContain("sidebar sidebar-rail");
    // The full-sidebar affordances stay out of the rail.
    expect(html).not.toContain('aria-label="Collapse sidebar"');
  });

  it("the rail exposes an explicit Expand button (Ctrl+B stays a convenience)", () => {
    const { html } = renderSidebarAt(1280, { sidebarCollapsed: true });
    expect(html).toContain('aria-label="Expand sidebar"');
    expect(html).toContain("sidebar-rail-expand");
    // Tooltip may mention the shortcut, but the button itself is the affordance.
    expect(html).toContain("Expand sidebar (Ctrl+B)");
  });
});

describe("≤640px drawer behavior (unchanged)", () => {
  it("mobile widths render the full off-canvas sidebar, never the rail", () => {
    const { html, queries } = renderSidebarAt(MOBILE_WIDTH);
    expect(queries).toContain(`(max-width: ${SIDEBAR_DRAWER_MAX_WIDTH}px)`);
    expect(html).toContain('class="sidebar"');
    expect(html).not.toContain("sidebar-rail");
  });

  it("the drawer ignores the collapsed preference — no rail on small screens", () => {
    const { html } = renderSidebarAt(MOBILE_WIDTH, { sidebarCollapsed: true });
    expect(html).not.toContain("sidebar-rail");
    expect(html).toContain('class="sidebar"');
  });
});
