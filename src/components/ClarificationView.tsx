"use client";

import { useState } from "react";
import type {
  ClarificationOption,
  ClarificationQuestion,
  UserAnswer,
} from "@/lib/schemas";
import { ChevronIcon, PencilIcon, RefreshIcon, StarIcon } from "./icons";

type Props = {
  question: ClarificationQuestion;
  questionNumber: number;
  reshuffleCount: number;
  /**
   * v0.7.3 reversible clarification: the discarded answer surfaced by `back`,
   * shown so the user understands what they are revising. Matched option
   * cards also carry a badge; the custom path prefills from it.
   */
  previousAnswer: UserAnswer | null;
  /** Whether a revisable prior turn exists (hidden on the first question). */
  canBack: boolean;
  onSelectOption: (option: ClarificationOption) => void;
  onSubmitCustom: (text: string) => void;
  onReshuffle: () => void;
  onBack: () => void;
  onFinish: () => void;
  onStartOver: () => void;
};

/** Keep the revising note subtle even for long custom answers. */
const MAX_PREVIOUS_ANSWER_CHARS = 140;

function summarizePrevious(answer: UserAnswer): string {
  const text = answer.text.replace(/\s+/g, " ").trim();
  return text.length <= MAX_PREVIOUS_ANSWER_CHARS
    ? text
    : `${text.slice(0, MAX_PREVIOUS_ANSWER_CHARS).trimEnd()}…`;
}

/**
 * v0.9 decision-first clarification: while the workbench waits on the user,
 * this panel is the dominant object on the screen — strongest container,
 * largest type, choice-first options. Past turns stay compressed in the
 * decision log; this is the one thing that needs an answer now.
 */
export function ClarificationView({
  question,
  questionNumber,
  reshuffleCount,
  previousAnswer,
  canBack,
  onSelectOption,
  onSubmitCustom,
  onReshuffle,
  onBack,
  onFinish,
  onStartOver,
}: Props) {
  const [customOpen, setCustomOpen] = useState(false);
  // Revising a custom answer prefills the editor — the practical form of
  // preselection there (the view remounts per question, so this is stable).
  const [customText, setCustomText] = useState(
    previousAnswer?.kind === "custom" ? previousAnswer.text : "",
  );
  const hasRecommendation =
    question.recommendedOptionId != null &&
    question.options.some((option) => option.id === question.recommendedOptionId);
  const previousLabel = previousAnswer?.kind === "option" ? previousAnswer.optionLabel : undefined;
  const matchedPreviousId =
    (previousLabel &&
      question.options.find((option) => option.label === previousLabel)?.id) ||
    undefined;

  const submitCustom = () => {
    const text = customText.trim();
    if (!text) return;
    onSubmitCustom(text);
  };

  return (
    <section className="decision-panel" aria-label="Clarification decision">
      <div className="decision-kicker">
        <span className="decision-live-dot" aria-hidden="true" />
        <span className="kicker">Question {questionNumber}</span>
        {reshuffleCount > 0 && (
          <span className="wb-entry-meta">reshuffled ×{reshuffleCount}</span>
        )}
      </div>

      <h2 className="clarify-question">{question.question}</h2>

      {previousAnswer && (
        <p className="revise-note">
          <PencilIcon className="revise-icon" />
          <span>
            Revising — your previous answer “{summarizePrevious(previousAnswer)}” was
            discarded. Pick a replacement, or select it again to keep it.
          </span>
        </p>
      )}

      <div className="options">
        {question.options.map((option) => {
          const recommended = option.id === question.recommendedOptionId;
          const previous = option.id === matchedPreviousId;
          return (
            <button
              key={option.id}
              type="button"
              className={`option-card${recommended ? " option-recommended" : ""}`}
              onClick={() => onSelectOption(option)}
            >
              {recommended && (
                <span className="rec-badge">
                  <StarIcon className="rec-star" /> Suggested
                </span>
              )}
              {previous && (
                <span className="prev-badge">
                  <PencilIcon className="prev-pencil" /> Previous answer
                </span>
              )}
              <span className="option-label">{option.label}</span>
              {option.description && <span className="option-desc">{option.description}</span>}
              <ChevronIcon className="option-go" />
            </button>
          );
        })}

        {!customOpen && (
          <button
            type="button"
            className="option-card option-something-else"
            onClick={() => setCustomOpen(true)}
          >
            Something else…
          </button>
        )}

        {customOpen && (
          <div className="custom-answer">
            <textarea
              autoFocus
              rows={3}
              value={customText}
              onChange={(event) => setCustomText(event.target.value)}
              placeholder="Describe what you actually mean…"
              aria-label="Custom answer"
            />
            <div className="custom-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={!customText.trim()}
                onClick={submitCustom}
              >
                Submit answer
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setCustomOpen(false);
                  setCustomText(previousAnswer?.kind === "custom" ? previousAnswer.text : "");
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {hasRecommendation && (
        <p className="rec-note">The suggestion is generated by the AI — every option is equally valid.</p>
      )}

      <div className="clarify-footer">
        {canBack && (
          <button
            type="button"
            className="btn btn-ghost btn-back"
            onClick={onBack}
            title="Revise your previous answer"
          >
            ← Back
          </button>
        )}
        <button type="button" className="btn btn-secondary" onClick={onReshuffle}>
          <RefreshIcon /> Reshuffle
        </button>
        <button type="button" className="btn btn-secondary" onClick={onFinish}>
          Done — compile now
        </button>
        <button type="button" className="btn btn-ghost" onClick={onStartOver}>
          Start over
        </button>
      </div>
    </section>
  );
}
