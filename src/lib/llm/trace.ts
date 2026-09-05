/**
 * v0.8.2 LLM trace — makes every LOGICAL operation and every PHYSICAL
 * upstream generation distinguishable, so an incident can be answered from
 * the server log: "for one user-visible Thinking phase, exactly how many
 * upstream model requests happened, and why?"
 *
 * - The client sends its logical run key (session:epoch:phase:attempt —
 *   non-sensitive internal ids) as the `x-prompter-run-key` header; the route
 *   threads it here as the logical id.
 * - One compact line per physical upstream request: attempt index, recovery
 *   reason (initial / structured_repair / structured_regeneration /
 *   timeout_retry / pre_output_retry), first-delta latency, whether any
 *   output streamed, and how the request ended (delivered / transport error /
 *   idle watchdog / operation ceiling / caller abort).
 * - Gated by PROMPTER_LLM_TRACE=1 (server-side env, off by default in
 *   production). NEVER logs API keys, prompts, payloads or model text.
 * - Independently of the gate, a failed operation's thrown error carries the
 *   physical request count, which the routes include in their always-on
 *   error log line.
 */

export interface LlmTraceContext {
  /** Client logical run key: `${sessionId}:${epoch}:${phase}:${attempt}`. */
  logicalId: string;
  operation: string;
  provider: string;
}

export interface LlmTraceFields {
  request?: number;
  attempt?: number;
  reason?: string;
  sawOutput?: boolean;
  firstDeltaMs?: number;
  durationMs?: number;
  finish?: string;
}

function traceEnabled(): boolean {
  return process.env.PROMPTER_LLM_TRACE === "1";
}

export function traceLlm(ctx: LlmTraceContext, fields: LlmTraceFields): void {
  if (!traceEnabled()) return;
  const flat = Object.entries(fields)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${value}`)
    .join(" ");
  console.log(
    `[llm-trace] logical=${ctx.logicalId} op=${ctx.operation} provider=${ctx.provider}${flat ? ` ${flat}` : ""}`,
  );
}

/** Stamps the physical upstream request count onto a thrown error. */
export function stampPhysicalRequests(error: unknown, count: number): void {
  if (error instanceof Error) {
    (error as Error & { physicalRequests?: number }).physicalRequests = count;
  }
}

/** Reads the stamped count (undefined when absent). */
export function readPhysicalRequests(error: unknown): number | undefined {
  return (error as { physicalRequests?: number } | undefined)?.physicalRequests;
}
