"use client";

import { useEffect, useState } from "react";
import type { SourceRef } from "@/lib/schemas";
import { getIdeaImage } from "@/lib/sources/imageStore";
import { TargetIcon } from "./icons";

/**
 * v0.9: the user idea is the session's first semantic object — rendered as a
 * full workbench entry (icon + full text), not a right-aligned chat bubble.
 * Attached images and links keep the v0.5 thumb/chip presentation.
 */
export function IdeaBlock({ idea, sources }: { idea: string; sources: SourceRef[] }) {
  const imageSources = sources.filter((source) => source.kind === "image");
  const urlSources = sources.filter((source) => source.kind === "url");

  return (
    <div className="wb-entry">
      <span className="wb-entry-icon" aria-hidden="true">
        <TargetIcon />
      </span>
      <div className="wb-entry-body">
        <span className="kicker">Idea</span>
        <p className="idea-block-text">{idea}</p>
        {imageSources.length > 0 && (
          <div className="msg-attachments">
            {imageSources.map((source) => (
              <ImageThumb
                key={source.id}
                id={source.id}
                label={source.label}
                failed={source.status === "failed"}
              />
            ))}
          </div>
        )}
        {urlSources.length > 0 && (
          <div className="msg-links">
            {urlSources.map((source) => (
              <a
                key={source.id}
                className={`link-chip${source.status === "failed" ? " link-chip-failed" : ""}`}
                href={source.status === "failed" ? undefined : source.label}
                target="_blank"
                rel="noreferrer"
                title={
                  source.status === "failed"
                    ? `${source.label} — ${source.reason ?? "unavailable"}`
                    : source.label
                }
              >
                {source.status === "failed" ? "⚠ " : ""}
                {source.label}
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * v0.5: an attached image inside the idea block. Bytes live in IndexedDB
 * keyed by the SourceRef id — the thumb resolves on mount and degrades to a
 * labeled placeholder when the blob is gone.
 */
function ImageThumb({ id, label, failed }: { id: string; label: string; failed: boolean }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let revoked = false;
    let objectUrl: string | null = null;
    void getIdeaImage(id)
      .then((blob) => {
        if (!blob || revoked) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => {});
    return () => {
      revoked = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);

  if (failed && !url) {
    return (
      <span className="msg-attachment-failed" title={label}>
        {label} — unavailable
      </span>
    );
  }
  if (!url) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="msg-attachment-thumb" src={url} alt={label} title={label} />
  );
}
