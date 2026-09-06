"use client";

import type { ReactNode } from "react";
import type {
  AgentReadyArtifact,
  AnswerRecord,
  ClarificationQuestion,
  LlmErrorInfo,
  Phase,
  SourceRef,
  UnderstandingState,
  UserAnswer,
} from "@/lib/schemas";
import { deriveActivityNotices, deriveResearchReceipt } from "@/lib/activity";
import { ActivityRow } from "./ActivityRow";
import { ArtifactView } from "./ArtifactView";
import { ClarificationView } from "./ClarificationView";
import { DecisionLog, PendingLogTurn } from "./DecisionLog";
import { ErrorView } from "./ErrorView";
import { IdeaBlock } from "./IdeaBlock";
import { ProgressCard } from "./ProgressCard";
import { ResearchReceiptCard } from "./ResearchReceipt";
import { UnderstandingCard } from "./UnderstandingCard";

type Props = {
  phase: Phase;
  originalIdea: string | null;
  /** v0.5: cited-background source refs shown with the idea block. */
  sources: SourceRef[];
  /** v0.9: the working understanding (null on a fresh/old session — no card). */
  understanding: UnderstandingState | null;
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
  /** v0.9 activity timeline inputs: the research lifecycle + system notices. */
  researchStatus: "none" | "ok" | "failed";
  researchEvidence: Array<{
    title: string | null;
    url: string;
    snippet: string;
    provider: "exa" | "parallel";
    query: string;
  }>;
  /** The model's semantic research decision (drives the live research row). */
  researchNeed: {
    needed: boolean;
    reason: string | null;
    queries: string[];
    freshness: "current" | "recent" | "stable" | null;
  } | null;
  notice: string | null;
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
  /** v0.9: opens the details drawer (understanding / intent inspector). */
  onOpenDetails: () => void;
};

/**
 * The session as an Intent Workbench (v0.9): the idea block, the committed
 * decision log, the current-state stack (understanding card, web research
 * receipt, system notices — all derived from real state, never fabricated),
 * and the live tail: pending turn, live phase row, the decision panel, the
 * artifact milestone, or the error card.
 */
export function ThreadView({
  phase,
  originalIdea,
  sources,
  understanding,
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
  researchStatus,
  researchEvidence,
  researchNeed,
  notice,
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
  onOpenDetails,
}: Props) {
  const busyPhase =
    phase === "analyzing" ||
    phase === "researching" ||
    phase === "questionGenerating" ||
    phase === "updatingIntent" ||
    phase === "compiling";

  // v0.9 timeline derivation — read-only over the persisted lifecycle fields.
  const receipt =
    researchStatus === "ok" || researchStatus === "failed"
      ? deriveResearchReceipt({ phase, researchStatus, researchEvidence, notice })
      : deriveResearchReceipt({ phase, researchStatus: "none", researchEvidence: [], notice });
  const notices = deriveActivityNotices({ phase, researchStatus, researchEvidence, notice });

  return (
    <div className="thread">
      {originalIdea && <IdeaBlock idea={originalIdea} sources={sources} />}

      <DecisionLog entries={history} />

      {/* v0.7.5 pending clarification turn: while the answer is in flight (and
          through its error/retry round-trip) the question stays glued to the
          answer it belongs to, in the exact form a committed log turn takes.
          The gate excludes `waitingForUser` — there the interactive question
          is the single rendering and `pendingAnswer` is always null anyway.
          `updateOk` replaces this block with the identical history entry, so
          the turn never shows twice. */}
      {currentQuestion && pendingAnswer && phase !== "waitingForUser" && (
        <PendingLogTurn questionText={currentQuestion.question} answer={pendingAnswer} />
      )}

      {/* Current-state stack: what Prompter thinks, what the web contributed,
          and any system events — between the past and the live tail. */}
      {understanding && <UnderstandingCard understanding={understanding} onOpenDetails={onOpenDetails} />}
      {receipt && receipt.kind !== "running" && <ResearchReceiptCard receipt={receipt} />}
      {notices.map((entry, index) => (
        <ActivityRow key={`${index}-${entry.text.slice(0, 24)}`} notice={entry} />
      ))}

      {busyPhase && (
        <ProgressCard
          phase={phase}
          reshuffling={phase === "questionGenerating" && currentQuestion !== null}
          thinking={thinking}
          researchQueries={phase === "researching" ? (researchNeed?.queries ?? undefined) : undefined}
          onStartOver={onStartOver}
        />
      )}

      {phase === "waitingForUser" && currentQuestion && (
        <ClarificationView
          /* Keyed per question so `back` (the one question change that keeps
              the phase stable) always mounts a clean view with the revision
              preselection applied. */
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
      )}

      {phase === "done" && artifact && (
        <ArtifactView
          artifact={artifact}
          markdown={artifactMarkdown ?? ""}
          onEdit={onEditArtifact}
          onRecompile={onRecompile}
          onNewSession={onNewSession}
        />
      )}

      {phase === "done" && artifact && ignite}

      {phase === "error" && error && (
        <ErrorView error={error} onRetry={onRetry} onReset={onStartOver} />
      )}
    </div>
  );
}
