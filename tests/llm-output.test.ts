import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
// endpoint, exercising schema injection, JSON extraction, and the repair retry.
// ---------------------------------------------------------------------------

interface RecordedRequest {
  messages: Array<{ role: string; content: unknown }>;
  response_format?: unknown;
}

let server: http.Server;
let baseUrl = "";
let requests: RecordedRequest[];
let modelOutput: string;

/** Default: valid JSON wrapped in a markdown fence with chatty prose. */
const FENCED_JSON =
  'Here you go:\n```json\n{"intent":{"goal":"a study tool"},"understanding":{"workingTheory":"The user wants a study tool and has already established its direction.","decisionFrontier":[]},"gaps":{"sufficientlyClear":true}}\n```';

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const parsed = JSON.parse(body) as RecordedRequest;
      requests.push(parsed);
      // Once the repair marker is seen, return a clean parseable response.
      const isRepair = JSON.stringify(parsed.messages).includes("could not be parsed");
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
              message: {
                role: "assistant",
                content: isRepair
                  ? '{"intent":{},"understanding":{"workingTheory":"The task direction still needs one user decision.","decisionFrontier":[{"id":"direction","decision":"Choose the primary direction","whyItMatters":"It changes the result.","competingDirections":["Direction A","Direction B"]}]},"gaps":{"sufficientlyClear":false,"remainingGaps":["x"]}}'
                  : modelOutput,
              },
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

const IDEA = "Build a tool that helps students manage study materials.";

describe("real structured output over openai-compatible", () => {
  it("sends the wire schema in the prompt and parses fenced JSON output", async () => {
    requests = [];
    modelOutput = FENCED_JSON;

    const result = await runLlmOperation("analyzeIdea", { idea: IDEA }, fakeConfig());

    expect(result.intent.goal).toBe("a study tool");
    expect(requests).toHaveLength(1);
    expect(requests[0].response_format).toEqual({ type: "json_object" });
    const userMessage = requests[0].messages.find((m) => m.role === "user");
    expect(String(userMessage?.content)).toContain("required JSON schema");
    expect(String(userMessage?.content)).toContain('"sufficientlyClear"');
  });

  it("repairs with a retry when the first response is unparseable", async () => {
    requests = [];
    modelOutput = "Sorry, I cannot help with that.";

    const result = await runLlmOperation("analyzeIdea", { idea: IDEA }, fakeConfig());

    expect(result.gaps.sufficientlyClear).toBe(false);
    expect(requests).toHaveLength(2);
    const secondPrompt = String(requests[1].messages.find((m) => m.role === "user")?.content);
    expect(secondPrompt).toContain("could not be parsed");
    // The repair prompt keeps the schema so the retry can actually conform.
    expect(secondPrompt).toContain("required JSON schema");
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
    modelOutput = QUESTION_MODEL_OUTPUT;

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
    modelOutput = QUESTION_MODEL_OUTPUT;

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
});
