import type { SourceRef } from "../schemas";

/**
 * SourceRef assembly (v0.5, F3): sources are an INFORMATIONAL provenance
 * class — "cited background". They never join the two normative classes
 * (user-confirmed / Prompter-recommended); expert-default rationales MAY cite
 * them ("per README [1]").
 *
 * `buildSourceRefs` is shared by the real path (finalizeOperationResult) and
 * the mock provider so both produce the exact same envelope shape.
 */

/** Analyze-payload source ref as sent by the client (before/after fetching). */
export interface AnalyzeSourceRef {
  id: string;
  kind: "image" | "url";
  label: string;
  /** Fetched page/README text for url sources (server-side only). */
  text?: string | null;
  /** Fetch failure reason for url sources (server-side only). */
  failure?: string | null;
}

/** A model-returned note for one source id. */
export interface SourceNote {
  id: string;
  note: string;
}

/** Fallback note for a fetched-but-unsummarized source: honest excerpt, not invention. */
const EXCERPT_MAX_CHARS = 160;

function excerpt(text: string): string {
  return text.length > EXCERPT_MAX_CHARS ? `${text.slice(0, EXCERPT_MAX_CHARS)}…` : text;
}

export function buildSourceRefs(
  sources: readonly AnalyzeSourceRef[] | null | undefined,
  images: readonly string[] | null | undefined,
  notes: readonly SourceNote[] | null | undefined,
): SourceRef[] {
  if (!sources || sources.length === 0) return [];
  const noteById = new Map(
    (notes ?? [])
      .filter((n) => n.id && typeof n.note === "string" && n.note.trim().length > 0)
      .map((n) => [n.id, n.note as string]),
  );
  let imageIndex = 0;

  return sources.map((source) => {
    if (source.kind === "image") {
      const hasBytes = Array.isArray(images) && imageIndex < images.length;
      imageIndex += 1;
      if (!hasBytes) {
        return {
          id: source.id,
          kind: "image",
          label: source.label,
          status: "failed",
          reason: "No image data accompanied the analysis (vision unsupported or disabled).",
        };
      }
      const note = noteById.get(source.id);
      return {
        id: source.id,
        kind: "image",
        label: source.label,
        status: "ok",
        ...(note ? { note } : {}),
      };
    }

    // URL source: a fetch failure is authoritative — the model's note for it
    // is ignored so no content can ever be invented for an unread source.
    if (source.failure) {
      return {
        id: source.id,
        kind: "url",
        label: source.label,
        status: "failed",
        reason: source.failure,
      };
    }
    if (typeof source.text === "string" && source.text.length > 0) {
      const modelNote = noteById.get(source.id);
      const note = modelNote ?? excerpt(source.text);
      return { id: source.id, kind: "url", label: source.label, status: "ok", note };
    }
    return {
      id: source.id,
      kind: "url",
      label: source.label,
      status: "failed",
      reason: "The source was not fetched before analysis.",
    };
  });
}

/**
 * Vision gating (F4): which image SourceRefs actually ship as image parts.
 * openai-compatible with the toggle off (or any not-capable config) yields []
 * — the analyze call goes out TEXT-ONLY and buildSourceRefs marks the image
 * refs failed. Never blocks the start.
 */
export function selectAnalyzeImageIds(
  sources: readonly SourceRef[] | undefined,
  visionCapable: boolean,
): string[] {
  if (!visionCapable || !sources) return [];
  return sources.filter((s) => s.kind === "image" && s.status !== "failed").map((s) => s.id);
}

/** Notes-only projection for the later operations (small payloads, F3). */
export function sourceNotesForCompile(
  sources: readonly SourceRef[] | undefined,
): Array<{ id: string; label: string; note: string }> {
  return (sources ?? [])
    .filter((s) => typeof s.note === "string" && s.note.length > 0)
    .map((s) => ({ id: s.id, label: s.label, note: s.note as string }));
}

/**
 * Client-side attachment produced by the IdeaInput (id + label only — the
 * image bytes already sit in IndexedDB under the same id). `start` turns
 * these into the session's initial SourceRefs.
 */
export interface IdeaAttachment {
  id: string;
  kind: "image" | "url";
  label: string;
}

/**
 * Initial session refs: images on a vision-incapable provider start as
 * failed (visible reason, never blocking); everything else starts ok and is
 * refined by the analyze result.
 */
export function initialSourceRefs(
  attachments: readonly IdeaAttachment[],
  visionCapable: boolean,
): SourceRef[] {
  return attachments.map((attachment) =>
    attachment.kind === "image" && !visionCapable
      ? {
          id: attachment.id,
          kind: attachment.kind,
          label: attachment.label,
          status: "failed" as const,
          reason: "The configured model does not support images.",
        }
      : { id: attachment.id, kind: attachment.kind, label: attachment.label, status: "ok" as const },
  );
}
