"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_IDEA_IMAGES } from "@/lib/constants";
import { newAttachmentId } from "@/lib/sources/attachmentIds";
import { downscaleImage, estimateDataUrlBytes, assertImageBudget, ImageTooLargeError } from "@/lib/sources/imageUtils";
import { isImageStorageAvailable, putIdeaImage, ImageStoreUnavailableError } from "@/lib/sources/imageStore";
import { isHttpUrl, extractUrls } from "@/lib/sources/urls";
import type { IdeaAttachment } from "@/lib/sources/refs";
import { TargetIcon } from "./icons";

const EXAMPLES = [
  "I want to build a tool that helps students manage their study materials.",
  "I want to add dark mode to my website.",
  "I want to automate downloading my class files.",
  "I want to build an AI assistant for my project.",
];

interface PendingImage {
  id: string;
  label: string;
  blob: Blob;
  thumbnailUrl: string;
}

/**
 * Home view (V4): centered heading, a slim single-row input bar with the send
 * action inline, and horizontal example pills. The bar auto-grows with the
 * text; Ctrl/Cmd+Enter starts, exactly as before.
 *
 * v0.5 rich input: images attach to the IDEA only (file picker, paste,
 * drag-drop; max MAX_IDEA_IMAGES, client-downscaled, bytes into IndexedDB)
 * and links attach via the explicit "Add link" chip input — http(s) URLs
 * typed in the idea text are detected automatically at start. Attach-time
 * problems surface as a local notice and never block starting.
 */
export function IdeaInput({
  onStart,
  disabled,
}: {
  onStart: (idea: string, attachments: IdeaAttachment[]) => void;
  disabled?: boolean;
}) {
  const [idea, setIdea] = useState("");
  const [images, setImages] = useState<PendingImage[]>([]);
  const [linkChips, setLinkChips] = useState<string[]>([]);
  const [linkDraft, setLinkDraft] = useState("");
  const [attachError, setAttachError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canStart = idea.trim().length > 0 && !disabled;

  // Auto-grow the single-row input with its content (presentation only).
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [idea]);

  // Revoke object URLs on unmount so the last session's thumbnails do not leak.
  useEffect(() => {
    return () => {
      for (const image of images) URL.revokeObjectURL(image.thumbnailUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addImageFiles = async (files: Iterable<File>) => {
    setAttachError(null);
    for (const file of files) {
      if (!file.type.startsWith("image/")) continue;
      if (images.length >= MAX_IDEA_IMAGES) {
        setAttachError(`Only ${MAX_IDEA_IMAGES} images can be attached.`);
        break;
      }
      try {
        const blob = await downscaleImage(file);
        assertImageBudget(
          images.reduce((total, image) => total + estimateDataUrlBytes(image.blob), 0),
          blob,
        );
        const id = newAttachmentId("img");
        await putIdeaImage(id, blob);
        setImages((current) => [
          ...current,
          { id, label: file.name || "Pasted image", blob, thumbnailUrl: URL.createObjectURL(blob) },
        ]);
      } catch (error) {
        setAttachError(
          error instanceof ImageStoreUnavailableError
            ? "Image storage is unavailable in this browser — images cannot be attached."
            : error instanceof ImageTooLargeError
              ? error.message
              : "That image could not be processed.",
        );
      }
    }
  };

  const removeImage = (id: string) => {
    setImages((current) => {
      const target = current.find((image) => image.id === id);
      if (target) URL.revokeObjectURL(target.thumbnailUrl);
      return current.filter((image) => image.id !== id);
    });
  };

  const addLink = () => {
    const candidate = linkDraft.trim();
    setAttachError(null);
    if (!candidate) return;
    if (!isHttpUrl(candidate)) {
      setAttachError("Links must be absolute http(s) URLs.");
      return;
    }
    if (!linkChips.includes(candidate)) setLinkChips((current) => [...current, candidate]);
    setLinkDraft("");
  };

  const start = () => {
    if (!canStart) return;
    // Auto-detected idea URLs join the explicit chips (deduped); both paths
    // produce identical url SourceRefs.
    const attachments: IdeaAttachment[] = [
      ...images.map((image) => ({ id: image.id, kind: "image" as const, label: image.label })),
      ...[...new Set([...linkChips, ...extractUrls(idea)])].map((url) => ({
        id: newAttachmentId("url"),
        kind: "url" as const,
        label: url,
      })),
    ];
    onStart(idea.trim(), attachments);
  };

  return (
    <section className="hero">
      <div className="home-kicker">
        <TargetIcon className="brand-mark" width={15} height={15} />
        <span className="kicker">Prompter · Intent Workbench</span>
      </div>
      <h1 className="start-title">Tell Prompter what you want.</h1>
      <p className="start-sub">
        You don&apos;t need to know how to ask an AI correctly — rough is fine. Attach
        screenshots or paste links if that explains it faster. Prompter asks a few sharp
        questions and compiles a task any agent can execute.
      </p>
      <div
        className="input-bar"
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes("Files")) event.preventDefault();
        }}
        onDrop={(event) => {
          if (!event.dataTransfer.files.length) return;
          event.preventDefault();
          void addImageFiles(event.dataTransfer.files);
        }}
      >
        <textarea
          ref={inputRef}
          className="idea-input"
          value={idea}
          onChange={(event) => setIdea(event.target.value)}
          onPaste={(event) => {
            const imageFiles = Array.from(event.clipboardData.files).filter((file) =>
              file.type.startsWith("image/"),
            );
            if (imageFiles.length > 0) {
              event.preventDefault();
              void addImageFiles(imageFiles);
            }
          }}
          placeholder="I want to…"
          rows={1}
          aria-label="Your idea"
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
              start();
            }
          }}
        />
        <div className="input-bar-actions">
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Attach images"
            title={`Attach images (max ${MAX_IDEA_IMAGES})`}
            disabled={disabled}
            onClick={() => fileInputRef.current?.click()}
          >
            <PaperclipIcon />
          </button>
          <button type="button" className="btn btn-primary" disabled={!canStart} onClick={start}>
            Start clarifying
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(event) => {
            void addImageFiles(event.target.files ?? []);
            event.target.value = "";
          }}
        />
      </div>

      {(images.length > 0 || linkChips.length > 0) && (
        <div className="attach-strip">
          {images.map((image) => (
            <figure key={image.id} className="attach-thumb" title={image.label}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image.thumbnailUrl} alt={image.label} />
              <button
                type="button"
                className="attach-thumb-remove"
                aria-label={`Remove ${image.label}`}
                onClick={() => removeImage(image.id)}
              >
                ×
              </button>
            </figure>
          ))}
          {linkChips.map((url) => (
            <span key={url} className="attach-chip" title={url}>
              <span className="attach-chip-label">{url}</span>
              <button
                type="button"
                className="attach-chip-remove"
                aria-label={`Remove link ${url}`}
                onClick={() => setLinkChips((current) => current.filter((chip) => chip !== url))}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="link-row">
        <input
          className="link-input"
          value={linkDraft}
          onChange={(event) => setLinkDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              addLink();
            }
          }}
          placeholder="Add a link (GitHub repo, docs) — optional"
          aria-label="Add a link"
        />
        <button type="button" className="btn btn-secondary" onClick={addLink}>
          Add link
        </button>
      </div>

      {attachError && (
        <p className="attach-error" role="alert">
          {attachError}
        </p>
      )}
      {disabled && <p className="start-hint">Configure a model provider first (gear icon, top right).</p>}
      <div className="examples">
        <span className="examples-label">Try:</span>
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            className="example-chip"
            onClick={() => setIdea(example)}
          >
            {example}
          </button>
        ))}
      </div>

      {/* The workbench shape as a quiet identity line — what this session
          becomes, in order. Not an onboarding wall. */}
      <div className="pipeline" aria-hidden="true">
        <span className="pipeline-step current">Idea</span>
        <span className="pipeline-sep" />
        <span className="pipeline-step">Understanding</span>
        <span className="pipeline-sep" />
        <span className="pipeline-step">Research</span>
        <span className="pipeline-sep" />
        <span className="pipeline-step">Decisions</span>
        <span className="pipeline-sep" />
        <span className="pipeline-step">Artifact</span>
      </div>
    </section>
  );
}

function PaperclipIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
    </svg>
  );
}
