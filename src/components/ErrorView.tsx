import type { LlmErrorInfo } from "@/lib/schemas";
import { AlertIcon } from "./icons";

/**
 * v0.9 error view: inline and contextual (never a full-page crash state) —
 * what failed, why, and the two honest ways forward.
 */
export function ErrorView({
  error,
  onRetry,
  onReset,
}: {
  error: LlmErrorInfo;
  onRetry: () => void;
  onReset: () => void;
}) {
  return (
    <section className="error-panel" role="alert">
      <div className="error-head">
        <span className="wb-entry-icon" aria-hidden="true">
          <AlertIcon className="error-icon" />
        </span>
        <div>
          <h1>Something went wrong</h1>
          <p className="error-message">{error.message}</p>
          <p className="error-code">Code: {error.code}</p>
        </div>
      </div>
      <div className="error-actions">
        {error.retryable && (
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            Retry
          </button>
        )}
        <button type="button" className="btn btn-secondary" onClick={onReset}>
          Start over
        </button>
      </div>
    </section>
  );
}
