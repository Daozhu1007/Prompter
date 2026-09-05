"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import type {
  AgentReadyArtifact,
  AnswerRecord,
  ClarificationQuestion,
  LlmErrorInfo,
  Phase,
  SourceRef,
  UserAnswer,
} from "@/lib/schemas";
import { getIdeaImage } from "@/lib/sources/imageStore";
import { ArtifactView } from "./ArtifactView";
import { ClarificationView } from "./ClarificationView";
import { ErrorView } from "./ErrorView";
import { ProgressCard } from "./ProgressCard";
import { TargetIcon } from "./icons";
import { ThinkingPanel } from "./ThinkingPanel";

type Props = {
  phase: Phase;
  originalIdea: string | null;
  /** v0.5: cited-background source refs shown with the first user message. */
  sources: SourceRef[];
  history: AnswerRecord[];
  /**
   * The just-sent answer, not yet in history: set by `answer` (entering
   * `updatingIntent`) and preserved verbatim through the `error`/`retry`
   * round-trip until `updateOk` commits it into `history`.
   */
  pendingAnswer: UserAnswer | null;
  thinking: string;
  reshuffleCount: number;
  artifact: AgentReadyArtifact | null;
  artifactMarkdown: string | null;
  currentQuestion: ClarificationQuestion | null;
  /** v0.7.3: the discarded answer surfaced for revision, or null. */
  revisingAnswer: UserAnswer | null;
  /** v0.7.3: whether a revisable prior turn exists (a checkpoint is present). */
  canBack: boolean;
  error: LlmErrorInfo | null;
  /** v0.6: the Ignite (Pre-Agent dispatch) card, rendered after the artifact. */
  ignite?: ReactNode;
  onSelectOption: (option: ClarificationQuestion["options"][number]) => void;
  onSubmitCustom: (text: string) => void;
  onReshuffle: () => void;
  onBack: () => void;
  onFinish: () => void;
  onStartOver: () => void;
  onEditArtifact: (markdown: string) => void;
  onRecompile: () => void;
  onNewSession: () => void;
  onRetry: () => void;
};

/**
 * Assistant thread entry (V3): small avatar + full-bleed body — no floating
 * card, content sits directly on the canvas like the mainstream form.
 */
function AssistantEntry({ children }: { children: ReactNode }) {
  return (
    <div className="msg-assistant">
      <span className="msg-avatar" aria-hidden="true">
        <TargetIcon width={14} height={14} />
      </span>
      <div className="msg-body">{children}</div>
    </div>
  );
}

/**
 * v0.5: an attached image inside the first user message. Bytes live in
 * IndexedDB keyed by the SourceRef id — the thumb resolves on mount and
 * degrades to a labeled placeholder when the blob is gone.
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

/**
 * The session as a scrolling conversation thread (V3): the original idea is
 * the first user message, every past Q&A pair renders from session.history
 * (assistant question → user answer), and the live tail at the bottom is
 * whichever phase is current — working indicator, the open question, the
 * pending clarification turn (question + in-flight answer, one visible unit),
 * the compiled artifact as the final assistant message, or an error card.
 */
export function ThreadView({
  phase,
  originalIdea,
  sources,
  history,
  pendingAnswer,
  thinking,
  reshuffleCount,
  artifact,
  artifactMarkdown,
  currentQuestion,
  revisingAnswer,
  canBack,
  error,
  ignite,
  onSelectOption,
  onSubmitCustom,
  onReshuffle,
  onBack,
  onFinish,
  onStartOver,
  onEditArtifact,
  onRecompile,
  onNewSession,
  onRetry,
}: Props) {
  const busyPhase =
    phase === "analyzing" ||
    phase === "researching" ||
    phase === "questionGenerating" ||
    phase === "updatingIntent" ||
    phase === "compiling";

  const imageSources = sources.filter((source) => source.kind === "image");
  const urlSources = sources.filter((source) => source.kind === "url");

  return (
    <div className="thread">
      {originalIdea && (
        <div className="msg-user">
          {originalIdea}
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
      )}

      {history.map((entry) => (
        <Fragment key={`${entry.questionId}-${entry.answeredAt}`}>
          <AssistantEntry>
            <p className="msg-question">{entry.questionText}</p>
          </AssistantEntry>
          <div className="msg-user">{entry.answer.text}</div>
        </Fragment>
      ))}

      {/* v0.7.5 pending clarification turn: while the answer is in flight (and
          through its error/retry round-trip) the question stays glued to the
          answer it belongs to, in the exact form a committed turn takes. The
          gate excludes `waitingForUser` — there the interactive question is
          the single rendering and `pendingAnswer` is always null anyway.
          `updateOk` replaces this block with the identical history entry, so
          the turn never shows twice. */}
      {currentQuestion && pendingAnswer && phase !== "waitingForUser" && (
        <Fragment key={currentQuestion.id}>
          <AssistantEntry>
            <p className="msg-question">{currentQuestion.question}</p>
          </AssistantEntry>
          <div className="msg-user">{pendingAnswer.text}</div>
        </Fragment>
      )}

      {busyPhase && (
        <AssistantEntry>
          <ProgressCard
            phase={phase}
            reshuffling={phase === "questionGenerating" && currentQuestion !== null}
            onStartOver={onStartOver}
          />
          <ThinkingPanel thinking={thinking} />
        </AssistantEntry>
      )}

      {phase === "waitingForUser" && currentQuestion && (
        <AssistantEntry>
          {/* Keyed per question so `back` (the one question change that keeps
              the phase stable) always mounts a clean view with the revision
              preselection applied. */}
          <ClarificationView
            key={currentQuestion.id}
            question={currentQuestion}
            questionNumber={history.length + 1}
            reshuffleCount={reshuffleCount}
            previousAnswer={revisingAnswer}
            canBack={canBack}
            onSelectOption={onSelectOption}
            onSubmitCustom={onSubmitCustom}
            onReshuffle={onReshuffle}
            onBack={onBack}
            onFinish={onFinish}
            onStartOver={onStartOver}
          />
        </AssistantEntry>
      )}

      {phase === "done" && artifact && (
        <AssistantEntry>
          <ArtifactView
            artifact={artifact}
            markdown={artifactMarkdown ?? ""}
            onEdit={onEditArtifact}
            onRecompile={onRecompile}
            onNewSession={onNewSession}
          />
        </AssistantEntry>
      )}

      {phase === "done" && artifact && ignite}

      {phase === "error" && error && (
        <AssistantEntry>
          <ErrorView error={error} onRetry={onRetry} onReset={onStartOver} />
        </AssistantEntry>
      )}
    </div>
  );
}
