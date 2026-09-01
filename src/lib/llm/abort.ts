/**
 * Whether an error is the rejection reason of an `AbortSignal.timeout` — a
 * DOMException named "TimeoutError" — possibly wrapped by the AI SDK as the
 * `cause` of an outer error. Client-initiated aborts (browser disconnect)
 * surface as a plain "AbortError" and are not classified as timeouts.
 */
export function isTimeoutAbort(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; current instanceof Error && depth < 4; depth += 1) {
    if (current.name === "TimeoutError") return true;
    current = current.cause;
  }
  return false;
}
