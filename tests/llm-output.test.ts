import http from "node:http";
import type { AddressInfo } from "node:net";
import { NoObjectGeneratedError } from "ai";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isTimeoutAbort } from "@/lib/llm/abort";
import { extractJsonObject, runLlmOperation } from "@/lib/llm/operations";
import {
  clarificationQuestionSchema,
  normalizeQuestionResult,
  type LlmConfig,
} from "@/lib/schemas";

describe("extractJsonObject", () => {
  it("passes through plain JSON", () => {
    expect(extractJsonObject('{"a":1}')).toBe('{"a":1}');
  });

  it("extracts JSON from markdown fences", () => {
    expect(extractJsonObject('```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(extractJsonObject('```\n{"a":1}\n```')).toBe('{"a":1}');
  });

  it("strips a complete <think> block before the JSON", () => {
    expect(extractJsonObject('<think>hmm { what? }</think>\n{"a":1}')).toBe('{"a":1}');
  });

  it("keeps only content after an unterminated <think> tag", () => {
    expect(extractJsonObject('<think>reasoning without a closing tag... {"a":1}')).toBe('{"a":1}');
  });

  it("extracts the outermost object with prose around it", () => {
    expect(extractJsonObject('Here is the result:\n{"a":{"b":"c"}}\nHope that helps!')).toBe(
      '{"a":{"b":"c"}}',
    );
  });

  it("skips braces inside string values", () => {
    expect(extractJsonObject('{"text":"a } and { literal","a":1}')).toBe(
      '{"text":"a } and { literal","a":1}',
    );
  });

  it("returns null when no object is present", () => {
    expect(extractJsonObject("Sorry, I cannot help with that.")).toBeNull();
  });

  it("returns null for truncated JSON", () => {
    expect(extractJsonObject('{"a":{"b":1}')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Integration: the real (non-mock) path against a fake OpenAI-compatible
// endpoint, exercising schema injection, JSON extraction, and the v0.7.2
// transparent-recovery ladder (normal → targeted repair → clean regeneration),
// driven deterministically with per-request scripted responses.
// ---------------------------------------------------------------------------

interface RecordedRequest {
  messages: Array<{ role: string; content: unknown }>;
  response_format?: unknown;
}

let server: http.Server;
let baseUrl = "";
let requests: RecordedRequest[] = [];
/** Scripted assistant content per request; the last entry repeats for extras. */
let scriptedResponses: string[] = [];
/** Request indices answered with a stalled connection (never responds). */
let hangAt = new Set<number>();

beforeEach(() => {
  hangAt = new Set();
});

/** Default: valid JSON wrapped in a markdown fence with chatty prose. */
const FENCED_JSON =
  'Here you go:\n```json\n{"intent":{"goal":"a study tool"},"understanding":{"workingTheory":"The user wants a study tool and has already established its direction.","decisionFrontier":[]},"gaps":{"sufficientlyClear":true}}\n```';

/** A valid wire-envelope response for the repair attempts (ledger mirrors the frontier — UX-4). */
const REPAIR_VALID_JSON =
  '{"intent":{},"understanding":{"workingTheory":"The task direction still needs one user decision.","decisionFrontier":[{"id":"direction","decision":"Choose the primary direction","whyItMatters":"It changes the result.","competingDirections":["Direction A","Direction B"]}]},"gaps":{"sufficientlyClear":false,"remainingGaps":["x"]},"forkAssessment":[{"fork":"primary direction","route":"candidate","decisionId":"direction","because":"User-owned fork."}]}';

/** Valid JSON that violates the wire schema: intent.goal is a number, not a string. */
const SCHEMA_INVALID_JSON =
  '{"intent":{"goal":123},"understanding":{"workingTheory":"The user wants a study tool.","decisionFrontier":[]},"gaps":{"sufficientlyClear":true}}';

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const parsed = JSON.parse(body) as RecordedRequest;
      requests.push(parsed);
      if (hangAt.has(requests.length - 1)) return; // stalled provider: never responds
      const response = scriptedResponses[Math.min(requests.length - 1, scriptedResponses.length - 1)];
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          id: "chatcmpl-test",
          object: "chat.completion",
          created: 0,
          model: "test-model",
          choices: [
            {
              index: 0,
              message: { role: "assistant", content: response },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

function fakeConfig(): LlmConfig {
  return { provider: "openai-compatible", model: "test-model", apiKey: "test-key", baseURL: baseUrl };
}

function userPrompt(request: RecordedRequest): string {
  return String(request.messages.find((m) => m.role === "user")?.content);
}

const IDEA = "Build a tool that helps students manage study materials.";

describe("real structured output over openai-compatible", () => {
  it("sends the wire schema in the prompt and parses fenced JSON output", async () => {
    requests = [];
    scriptedResponses = [FENCED_JSON];

    const result = await runLlmOperation("analyzeIdea", { idea: IDEA }, fakeConfig());

    expect(result.intent.goal).toBe("a study tool");
    expect(requests).toHaveLength(1);
    expect(requests[0].response_format).toEqual({ type: "json_object" });
    expect(userPrompt(requests[0])).toContain("required JSON schema");
    expect(userPrompt(requests[0])).toContain('"sufficientlyClear"');
  });

  it("repairs unparseable output with a targeted prompt carrying the actual failure", async () => {
    requests = [];
    scriptedResponses = ["Sorry, I cannot help with that.", REPAIR_VALID_JSON];

    const result = await runLlmOperation("analyzeIdea", { idea: IDEA }, fakeConfig());

    expect(result.gaps.sufficientlyClear).toBe(false);
    expect(requests).toHaveLength(2);
    const repairPrompt = userPrompt(requests[1]);
    expect(repairPrompt).toContain("did not match the required JSON structure");
    expect(repairPrompt).toContain("Validation failure:");
    // The repair prompt keeps the schema so the retry can actually conform.
    expect(repairPrompt).toContain("required JSON schema");
  });

  it("repairs schema-invalid JSON with the condensed Zod issues", async () => {
    requests = [];
    scriptedResponses = [SCHEMA_INVALID_JSON, REPAIR_VALID_JSON];

    const result = await runLlmOperation("analyzeIdea", { idea: IDEA }, fakeConfig());

    expect(result.gaps.sufficientlyClear).toBe(false);
    expect(requests).toHaveLength(2);
    const repairPrompt = userPrompt(requests[1]);
    // The condensed Zod issue names the exact offending field.
    expect(repairPrompt).toContain("Validation failure:");
    expect(repairPrompt).toContain("intent.goal");
  });

  it("falls back to a clean regeneration from the original prompt after a failed repair", async () => {
    requests = [];
    scriptedResponses = ["no JSON at all", "still no JSON {", REPAIR_VALID_JSON];

    const result = await runLlmOperation("analyzeIdea", { idea: IDEA }, fakeConfig());

    expect(result.gaps.sufficientlyClear).toBe(false);
    expect(requests).toHaveLength(3);
    expect(userPrompt(requests[1])).toContain("Validation failure");
    // The third attempt is a clean regeneration: byte-identical to the
    // original prompt, with no bad-output baggage attached.
    expect(userPrompt(requests[2])).toBe(userPrompt(requests[0]));
  });

  it("surfaces NoObjectGeneratedError only after all three attempts fail", async () => {
    requests = [];
    scriptedResponses = ["nope 1", "nope 2", "nope 3"];

    await expect(
      runLlmOperation("analyzeIdea", { idea: IDEA }, fakeConfig()),
    ).rejects.toThrow(NoObjectGeneratedError);
    expect(requests).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// generateQuestion over the real path: the operation result must keep the
// `{ question }` envelope (OperationResultMap contract, same as the mock
// provider). Regression: the real path used to return a bare normalized
// ClarificationQuestion, so the browser's re-validation against
// wireQuestionResultSchema failed with `path: ["question"], expected object,
// received string` — the model output itself was valid.
// ---------------------------------------------------------------------------

/** A valid wire-envelope model response for generateQuestion. */
const QUESTION_MODEL_OUTPUT = JSON.stringify({
  question: {
    id: "q1",
    question: "What should this tool primarily help students do?",
    options: [
      { id: "organize", label: "Organize materials", description: "Collect and categorize." },
      { id: "search", label: "Find materials faster" },
      { id: "understand", label: "Understand materials" },
    ],
    recommendedOptionId: "organize",
    addressesGap: "Primary objective orientation",
  },
});

const QUESTION_PAYLOAD = {
  originalIdea: IDEA,
  intent: {
    schemaVersion: "1",
    goal: "A study-material manager for students",
    context: null,
    requirements: [],
    constraints: [],
    preferences: [],
    environment: null,
    integrations: [],
    acceptanceCriteria: [],
    decisions: [],
    unresolvedQuestions: ["Primary objective orientation"],
  },
  understanding: {
    workingTheory: "The user wants a study tool, but its primary learning outcome is unresolved.",
    decisionFrontier: [
      {
        id: "primary-outcome",
        decision: "Choose the primary learning outcome",
        whyItMatters: "It changes the product direction.",
        competingDirections: ["Organize material", "Retrieve material", "Understand material"],
      },
    ],
  },
  gaps: { sufficientlyClear: false, remainingGaps: ["Primary objective orientation"] },
  history: [],
  reshuffle: false,
};

describe("real generateQuestion keeps the { question } result envelope", () => {
  it("returns the envelope and re-validates through normalizeQuestionResult", async () => {
    requests = [];
    scriptedResponses = [QUESTION_MODEL_OUTPUT];

    const result = await runLlmOperation("generateQuestion", QUESTION_PAYLOAD, fakeConfig());

    // Envelope shape: exactly one `question` key holding the question object —
    // never a bare question and never a string.
    expect(Object.keys(result)).toEqual(["question"]);
    expect(typeof result.question).toBe("object");
    expect(typeof (result.question as { question?: unknown }).question).toBe("string");

    // The browser re-validates the /api/llm response with the wire schema and
    // unwraps it; this is the exact step that used to throw the reported error.
    const question = normalizeQuestionResult(result);

    // Final application-level contract: structured ClarificationQuestion.
    expect(clarificationQuestionSchema.parse(question)).toBeTruthy();
    expect(typeof question.question).toBe("string");
    expect(question.options.length).toBeGreaterThanOrEqual(2);
    expect(question.options.every((o) => typeof o.id === "string" && typeof o.label === "string")).toBe(true);
    expect(question.recommendedOptionId).toBeDefined();
    expect(question.options.some((o) => o.id === question.recommendedOptionId)).toBe(true);
  });

  it("sends the question wire schema in the prompt for openai-compatible providers", async () => {
    requests = [];
    scriptedResponses = [QUESTION_MODEL_OUTPUT];

    await runLlmOperation("generateQuestion", QUESTION_PAYLOAD, fakeConfig());

    const userMessage = String(requests[0].messages.find((m) => m.role === "user")?.content);
    expect(userMessage).toContain("required JSON schema");
    // The envelope nests the whole question object under `question`.
    expect(userMessage).toContain('"question"');
    expect(userMessage).toContain('"recommendedOptionId"');
  });
});

// ---------------------------------------------------------------------------
// Upstream timeout budget: a stalled provider must be aborted server-side
// (fast, structured 504 via isTimeoutAbort in the route) instead of hanging
// until the browser's 180s fetch timeout.
// ---------------------------------------------------------------------------

describe("isTimeoutAbort", () => {
  it("recognizes a bare TimeoutError DOMException", () => {
    expect(isTimeoutAbort(new DOMException("The operation timed out.", "TimeoutError"))).toBe(true);
  });

  it("recognizes a TimeoutError wrapped as an SDK error cause", () => {
    const inner = new DOMException("The operation timed out.", "TimeoutError");
    const outer = new Error("APICallError", { cause: inner });
    expect(isTimeoutAbort(outer)).toBe(true);
  });

  it("does not classify client aborts or regular errors as timeouts", () => {
    expect(isTimeoutAbort(new DOMException("Aborted.", "AbortError"))).toBe(false);
    expect(isTimeoutAbort(new Error("boom"))).toBe(false);
    expect(isTimeoutAbort(null)).toBe(false);
  });
});

describe("upstream timeout budget", () => {
  it("aborts a stalled provider with a TimeoutError", async () => {
    const stalled = http.createServer(() => {
      // Never respond — simulate a hung upstream gateway.
    });
    await new Promise<void>((resolve) => stalled.listen(0, "127.0.0.1", resolve));
    const stalledBaseUrl = `http://127.0.0.1:${(stalled.address() as AddressInfo).port}/v1`;

    try {
      const result = await runLlmOperation(
        "testConnection",
        {},
        { provider: "openai-compatible", model: "test-model", apiKey: "k", baseURL: stalledBaseUrl },
        undefined,
        { upstreamTimeoutMs: 500 },
      );
      // Unreachable — the call must reject.
      expect(result).toBeUndefined();
    } catch (error) {
      // The route maps this rejection to a retryable 504 upstream_timeout.
      expect(isTimeoutAbort(error)).toBe(true);
    } finally {
      // The stalled request never completes, so force-destroy its socket.
      stalled.closeAllConnections();
      await new Promise<void>((resolve) => stalled.close(() => resolve()));
    }
  });

  // -----------------------------------------------------------------------
  // v0.7.2 non-streaming timeout budget. There are no live reasoning/text
  // deltas to observe here, so each attempt carries a generous bounded
  // wall-clock cap within the shared operation ceiling, and a genuine stall
  // is retried at most once — never through the JSON-repair path.
  // -----------------------------------------------------------------------

  it("aborts a stalled provider at the operation ceiling without entering the repair ladder", async () => {
    let attempts = 0;
    const stalled = http.createServer(() => {
      attempts += 1; // Never respond — simulate a hung upstream gateway.
    });
    await new Promise<void>((resolve) => stalled.listen(0, "127.0.0.1", resolve));
    const stalledBaseUrl = `http://127.0.0.1:${(stalled.address() as AddressInfo).port}/v1`;

    const startedAt = Date.now();
    try {
      const outcome = await runLlmOperation(
        "analyzeIdea",
        { idea: "A study tool for students." },
        { provider: "openai-compatible", model: "test-model", apiKey: "k", baseURL: stalledBaseUrl },
        undefined,
        { upstreamTimeoutMs: 3000 },
      ).then(() => null, (error) => error);

      const elapsed = Date.now() - startedAt;
      expect(outcome).toBeInstanceOf(Error);
      // A stalled provider is a timeout, not a structured-output failure.
      expect(NoObjectGeneratedError.isInstance(outcome)).toBe(false);
      expect(isTimeoutAbort(outcome)).toBe(true);
      // The spent ceiling is the terminal decision: no retry was started and
      // no repair prompt was ever sent.
      expect(attempts).toBe(1);
      expect(elapsed).toBeGreaterThanOrEqual(2_900);
      expect(elapsed).toBeLessThan(10_000);
    } finally {
      stalled.closeAllConnections();
      await new Promise<void>((resolve) => stalled.close(() => resolve()));
    }
  }, 15_000);

  it("gives each non-streaming attempt a generous cap and retries a stall at most once", async () => {
    let attempts = 0;
    const stalled = http.createServer(() => {
      attempts += 1; // Never respond.
    });
    await new Promise<void>((resolve) => stalled.listen(0, "127.0.0.1", resolve));
    const stalledBaseUrl = `http://127.0.0.1:${(stalled.address() as AddressInfo).port}/v1`;

    const startedAt = Date.now();
    try {
      const outcome = await runLlmOperation(
        "analyzeIdea",
        { idea: "A study tool for students." },
        { provider: "openai-compatible", model: "test-model", apiKey: "k", baseURL: stalledBaseUrl },
        undefined,
        { upstreamTimeoutMs: 6_000, attemptTimeoutMs: 1_200 },
      ).then(() => null, (error) => error);

      const elapsed = Date.now() - startedAt;
      expect(isTimeoutAbort(outcome)).toBe(true);
      // Attempt 1 died at its own ~1.2s cap; the one justified clean retry
      // died at its own cap too — then the timeout surfaced (no repair).
      expect(attempts).toBe(2);
      expect(elapsed).toBeGreaterThanOrEqual(2_300);
      expect(elapsed).toBeLessThan(5_800);
    } finally {
      stalled.closeAllConnections();
      await new Promise<void>((resolve) => stalled.close(() => resolve()));
    }
  }, 15_000);

  it("recovers a stalled non-streaming attempt with one clean retry", async () => {
    requests = [];
    scriptedResponses = [FENCED_JSON];
    hangAt = new Set([0]);

    try {
      const result = await runLlmOperation("analyzeIdea", { idea: IDEA }, fakeConfig(), undefined, {
        upstreamTimeoutMs: 10_000,
        attemptTimeoutMs: 800,
      });

      expect(result.intent.goal).toBe("a study tool");
      // Attempt 1 stalled (progress is not observable on this path, so the
      // cap decided) → one clean retry from the original prompt — the retry
      // prompt carries no repair baggage.
      expect(requests).toHaveLength(2);
      expect(userPrompt(requests[1])).toBe(userPrompt(requests[0]));
      expect(userPrompt(requests[1])).not.toContain("Validation failure");
    } finally {
      hangAt = new Set();
    }
  }, 15_000);
});
