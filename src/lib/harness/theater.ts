import { z } from "zod";

/*
 * v0.6 Pre-Agent bridge — the Theater event contract. Adapters translate each
 * harness's stdout protocol into these events; the renderer renders them and
 * the Electron main process is their only other producer (file watcher).
 *
 * This module is shared by the web bundle (types only, for the UI) and the
 * Electron main process — it must stay dependency-free apart from zod.
 */

export const theaterEventSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("status"),
    level: z.enum(["info", "warn", "error"]),
    message: z.string(),
    ts: z.number(),
  }),
  z.object({
    kind: z.literal("thinking"),
    text: z.string(),
    ts: z.number(),
  }),
  z.object({
    kind: z.literal("text"),
    text: z.string(),
    ts: z.number(),
  }),
  z.object({
    kind: z.literal("tool"),
    name: z.string(),
    summary: z.string(),
    state: z.enum(["running", "done"]),
    ts: z.number(),
  }),
  z.object({
    kind: z.literal("file"),
    path: z.string(),
    change: z.enum(["add", "change", "unlink"]),
    ts: z.number(),
  }),
  z.object({
    kind: z.literal("url"),
    url: z.string(),
    ts: z.number(),
  }),
]);

export type TheaterEvent = z.infer<typeof theaterEventSchema>;

/**
 * Localhost preview URLs are extracted from every text/thinking/tool payload
 * the harness emits. Kept deliberately narrow: only loopback dev servers, so
 * an arbitrary public URL in the agent's output never opens a window.
 */
const LOCAL_URL_PATTERN =
  /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]):\d{1,5}(?:\/[^\s"'<>]*)?/gi;

/** Pure: extract unique loopback URLs (normalized to localhost) from text. */
export function extractLocalUrls(text: string): string[] {
  const matches = text.match(LOCAL_URL_PATTERN) ?? [];
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const match of matches) {
    // 0.0.0.0 and [::1] are listen addresses, not browseable ones.
    const url = match.replace("://0.0.0.0", "://localhost").replace("://[::1]", "://localhost");
    if (seen.has(url)) continue;
    seen.add(url);
    urls.push(url);
  }
  return urls;
}

/** Pure: scan a parsed event for embedded URLs; returns [] for non-text kinds. */
export function urlsInEvent(event: TheaterEvent): string[] {
  switch (event.kind) {
    case "text":
    case "thinking":
      return extractLocalUrls(event.text);
    case "tool":
      return extractLocalUrls(event.summary);
    default:
      return [];
  }
}
