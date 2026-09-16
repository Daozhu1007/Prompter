import { generateText } from "ai";
import { resolveModel } from "../../lib/llm/provider";
import type { LlmConfig } from "../../lib/schemas";

/**
 * The executive layer's own model calls (contract formation, executive
 * review). They run ONLY on the explicit in-app connection (P0.6.1) with
 * thinking off, exactly like the first-move decision — same authority, same
 * budget discipline. One format-repair retry, then an honest failure.
 */
export async function executiveCall<T>(
  config: LlmConfig,
  options: {
    system: string;
    payload: unknown;
    maxOutputTokens: number;
    timeoutMs: number;
    parse: (text: string) => T;
  },
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await generateText({
        model: resolveModel({ ...config, thinkingMode: "off" }),
        system: attempt
          ? `${options.system}\n上一次输出不符合约定格式。这次只输出一个符合约定的 JSON 对象，不要任何其他文字。`
          : options.system,
        prompt: JSON.stringify(options.payload),
        maxOutputTokens: options.maxOutputTokens,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(options.timeoutMs),
      });
      return options.parse(result.text);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("executive call failed");
}

/** Shared tolerant JSON extraction for executive outputs. */
export function extractJsonObject(raw: string): unknown {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/, "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no JSON object");
  return JSON.parse(text.slice(start, end + 1));
}
