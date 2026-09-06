import type { AnswerRecord, UserAnswer } from "@/lib/schemas";
import { CheckIcon } from "./icons";

/**
 * v0.9 decision log: committed Q&A turns render as compact log rows — the
 * question (muted) above the chosen answer (ink, check-marked). History
 * reads as a record of decisions, not as dialogue.
 */
export function DecisionLog({ entries }: { entries: AnswerRecord[] }) {
  if (entries.length === 0) return null;
  return (
    <>
      {entries.map((entry) => (
        <div className="log-turn" key={`${entry.questionId}-${entry.answeredAt}`}>
          <span className="log-turn-mark" aria-hidden="true" />
          <div className="log-turn-body">
            <p className="log-q">{entry.questionText}</p>
            <p className="log-a">
              <CheckIcon className="log-a-check" />
              <span>{entry.answer.text}</span>
            </p>
          </div>
        </div>
      ))}
    </>
  );
}

/**
 * v0.7.5 pending clarification turn: while an answer is in flight (and
 * through its error/retry round-trip) the question stays glued to the answer
 * it belongs to, in the exact form a committed log turn takes — one visible
 * unit, directly above the working card. `updateOk` replaces this with the
 * identical history entry, so the turn never renders twice.
 */
export function PendingLogTurn({
  questionText,
  answer,
}: {
  questionText: string;
  answer: UserAnswer;
}) {
  return (
    <div className="log-turn pending">
      <span className="log-turn-mark" aria-hidden="true" />
      <div className="log-turn-body">
        <p className="log-q">{questionText}</p>
        <p className="log-a">
          <CheckIcon className="log-a-check" />
          <span>{answer.text}</span>
        </p>
      </div>
    </div>
  );
}
