/**
 * Ids for idea attachments (v0.5): the same id keys the IndexedDB image blob
 * and the session's SourceRef, so a restored session can re-load its blobs.
 */
export function newAttachmentId(prefix: "img" | "url"): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      return `${prefix}-${crypto.randomUUID()}`;
    }
  } catch {
    // Fall through to the manual id below.
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
