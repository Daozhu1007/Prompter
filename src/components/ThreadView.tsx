"use client";

import { Fragment, type ReactNode } from "react";
import type {
  AgentReadyArtifact,
  AnswerRecord,
  ClarificationQuestion,
  LlmErrorInfo,
  Phase,
  UserAnswer,
} from "@/lib/schemas";
import { ArtifactView } from "./ArtifactView";
import { ClarificationView } from "./ClarificationView";
import { ErrorView } from "./ErrorView";
import { ProgressCard } from "./ProgressCard";
import { TargetIcon } from "./icons";
import { ThinkingPanel } from "./ThinkingPanel";

type Props = {
  phase: Phase;
  originalIdea: string | null;
  history: AnswerRecord[];
  /** Set during `updatingIntent`: the just-sent answer, not yet in history. */
  pendingAnswer: UserAnswer | null;
  thinking: string;
  reshuffleCount: number;
  artifact: AgentReadyArtifact | null;
  artifactMarkdown: string | null;
  currentQuestion: ClarificationQuestion | null;
  error: LlmErrorInfo | null;
  onSelectOption: (option: ClarificationQuestion["options"][number]) => void;
  onSubmitCustom: (text: string) => void;
  onReshuffle: () => void;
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
 * The session as a scrolling conversation thread (V3): the original idea is
 * the first user message, every past Q&A pair renders from session.history
 * (assistant question → user answer), and the live tail at the bottom is
 * whichever phase is current — working indicator, the open question, the
 * compiled artifact as the final assistant message, or an error card.
 */
export function ThreadView({
  phase,
  originalIdea,
  history,
  pendingAnswer,
  thinking,
  reshuffleCount,
  artifact,
  artifactMarkdown,
  currentQuestion,
  error,
  onSelectOption,
  onSubmitCustom,
  onReshuffle,
  onFinish,
  onStartOver,
  onEditArtifact,
  onRecompile,
  onNewSession,
  onRetry,
}: Props) {
  const busyPhase =
    phase === "analyzing" ||
    phase === "questionGenerating" ||
    phase === "updatingIntent" ||
    phase === "compiling";

  return (
    <div className="thread">
      {originalIdea && <div className="msg-user">{originalIdea}</div>}

      {history.map((entry) => (
        <Fragment key={`${entry.questionId}-${entry.answeredAt}`}>
          <AssistantEntry>
            <p className="msg-question">{entry.questionText}</p>
          </AssistantEntry>
          <div className="msg-user">{entry.answer.text}</div>
        </Fragment>
      ))}

      {phase === "updatingIntent" && pendingAnswer && (
        <div className="msg-user">{pendingAnswer.text}</div>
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
          <ClarificationView
            question={currentQuestion}
            questionNumber={history.length + 1}
            reshuffleCount={reshuffleCount}
            onSelectOption={onSelectOption}
            onSubmitCustom={onSubmitCustom}
            onReshuffle={onReshuffle}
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

      {phase === "error" && error && (
        <AssistantEntry>
          <ErrorView error={error} onRetry={onRetry} onReset={onStartOver} />
        </AssistantEntry>
      )}
    </div>
  );
}
