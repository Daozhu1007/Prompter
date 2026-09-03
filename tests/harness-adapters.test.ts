import { describe, expect, it } from "vitest";
import {
  HARNESS_ADAPTERS,
  opencodeTaskPointer,
  type SpawnInput,
} from "@/lib/harness/adapters";
import { extractLocalUrls, theaterEventSchema } from "@/lib/harness/theater";
import type { LlmConfig } from "@/lib/types";

/*
 * v0.6 harness adapters (S3) — buildSpawn pinned against the recon'd syntax
 * and env-injection contract; parseLine pinned against LIVE probe captures:
 * opencode 1.18.11 `run --format json` (captured on this machine against a
 * local mock OpenAI-compatible server) and the claude 2.1.239 stream-json
 * envelope (captured on this machine), which the zcode family shares.
 */

const WORKSPACE = "C:/Users/dev/Prompter/Workspaces/todo-app-20260903";
const ARTIFACT = "# Task\n\nBuild the thing.";

const openaiCompat: LlmConfig = {
  provider: "openai-compatible",
  model: "deepseek-chat",
  apiKey: "sk-test-123",
  baseURL: "https://api.deepseek.com/v1",
};

const anthropic: LlmConfig = {
  provider: "anthropic",
  model: "claude-sonnet-4-5",
  apiKey: "ak-test-456",
};

function input(overrides: Partial<SpawnInput> = {}): SpawnInput {
  return {
    artifactText: ARTIFACT,
    workspace: WORKSPACE,
    config: openaiCompat,
    slug: "todo-app",
    ...overrides,
  };
}

describe("zcode/claude family buildSpawn (stream-json, stdin task)", () => {
  const plan = HARNESS_ADAPTERS.zcode.buildSpawn(input());

  it("uses the pinned non-interactive stream-json syntax", () => {
    expect(plan.args.slice(0, 7)).toEqual([
      "-p",
      "--output-format",
      "stream-json",
      "--verbose",
      "--include-partial-messages",
      "--permission-mode",
      "bypassPermissions",
    ]);
    expect(plan.cwd).toBe(WORKSPACE);
    expect(plan.stdin).toBe(`${ARTIFACT}\n`);
  });

  it("injects BYOK as ANTHROPIC_* env plus the OPENAI_* mirrors (never global config)", () => {
    expect(plan.env).toEqual({
      ANTHROPIC_AUTH_TOKEN: "sk-test-123",
      ANTHROPIC_BASE_URL: "https://api.deepseek.com/v1",
      OPENAI_API_KEY: "sk-test-123",
      OPENAI_BASE_URL: "https://api.deepseek.com/v1",
      OPENAI_MODEL: "deepseek-chat",
    });
  });

  it("maps the anthropic provider without OPENAI_* mirrors and keeps its baseURL", () => {
    const env = HARNESS_ADAPTERS.claude.buildSpawn(input({ config: anthropic })).env;
    expect(env).toEqual({
      ANTHROPIC_AUTH_TOKEN: "ak-test-456",
    });
  });

  it("defaults OPENAI_BASE_URL to the official endpoint for the openai provider", () => {
    const env = HARNESS_ADAPTERS.zcode.buildSpawn(
      input({ config: { provider: "openai", model: "gpt-5", apiKey: "sk-x" } }),
    ).env;
    expect(env.OPENAI_BASE_URL).toBe("https://api.openai.com");
    expect(env.ANTHROPIC_BASE_URL).toBe("https://api.openai.com");
  });

  it("injects nothing for a mock provider or missing config", () => {
    expect(HARNESS_ADAPTERS.zcode.buildSpawn(input({ config: null })).env).toEqual({});
    expect(
      HARNESS_ADAPTERS.zcode.buildSpawn(
        input({ config: { provider: "mock", model: "mock-1", apiKey: "" } }),
      ).env,
    ).toEqual({});
  });

  it("passes the model explicitly for a real provider", () => {
    expect(plan.args).toContain("--model");
    expect(plan.args[plan.args.indexOf("--model") + 1]).toBe("deepseek-chat");
  });
});

describe("opencode buildSpawn (run --format json)", () => {
  it("uses the recon'd flags and carries the task as the argv message", () => {
    const plan = HARNESS_ADAPTERS.opencode.buildSpawn(input());
    expect(plan.args).toEqual([
      "run",
      ARTIFACT,
      "--format",
      "json",
      "--auto",
      "--title",
      "Prompter todo-app",
    ]);
    expect(plan.cwd).toBe(WORKSPACE);
    expect(plan.stdin).toBeUndefined();
  });

  it("injects the whole provider config via OPENCODE_CONFIG_CONTENT (env only)", () => {
    const plan = HARNESS_ADAPTERS.opencode.buildSpawn(input());
    const raw = plan.env.OPENCODE_CONFIG_CONTENT;
    expect(raw).toBeTruthy();
    const config = JSON.parse(raw!) as {
      provider: Record<string, { npm: string; options: { baseURL: string; apiKey: string } }>;
      model: string;
      autoupdate: boolean;
      share: string;
    };
    expect(config.autoupdate).toBe(false);
    expect(config.share).toBe("disabled");
    expect(config.model).toBe("prompter/deepseek-chat");
    expect(config.provider.prompter.npm).toBe("@ai-sdk/openai-compatible");
    expect(config.provider.prompter.options).toEqual({
      apiKey: "sk-test-123",
      baseURL: "https://api.deepseek.com/v1",
    });
    expect(Object.keys(plan.env)).toEqual(["OPENCODE_CONFIG_CONTENT"]);
  });

  it("maps the anthropic provider to @ai-sdk/anthropic and defaults openai to the official v1 endpoint", () => {
    const anthropicPlan = HARNESS_ADAPTERS.opencode.buildSpawn(input({ config: anthropic }));
    expect(
      (JSON.parse(anthropicPlan.env.OPENCODE_CONFIG_CONTENT!) as {
        provider: Record<string, { npm: string }>;
      }).provider.prompter.npm,
    ).toBe("@ai-sdk/anthropic");

    const openaiPlan = HARNESS_ADAPTERS.opencode.buildSpawn(
      input({ config: { provider: "openai", model: "gpt-5", apiKey: "sk-x" } }),
    );
    expect(
      (JSON.parse(openaiPlan.env.OPENCODE_CONFIG_CONTENT!) as {
        provider: Record<string, { options: { baseURL: string } }>;
      }).provider.prompter.options.baseURL,
    ).toBe("https://api.openai.com/v1");
  });

  it("sends a task-file pointer for oversize artifacts and no env without BYOK", () => {
    const pointer = HARNESS_ADAPTERS.opencode.buildSpawn(
      input({ taskFile: opencodeTaskPointer() }),
    );
    expect(pointer.args[1]).toContain(".prompter/task.md");

    expect(HARNESS_ADAPTERS.opencode.buildSpawn(input({ config: null })).env).toEqual({});
  });
});

describe("claude-family parseLine (live envelope shapes)", () => {
  const parser = HARNESS_ADAPTERS.zcode.createParser();
  const ts = 1788412271094;

  it("turns the system init line into a ready status", () => {
    const events = parser.parseLine(
      JSON.stringify({ type: "system", subtype: "init", model: "deepseek-v4-flash", session_id: "s1" }),
    );
    expect(events).toEqual([
      { kind: "status", level: "info", message: "Harness ready — model deepseek-v4-flash", ts: expect.any(Number) },
    ]);
    theaterEventSchema.parse(events[0]);
  });

  it("warns on api_retry lines", () => {
    const events = parser.parseLine(
      JSON.stringify({ type: "system", subtype: "api_retry", attempt: 2, max_retries: 10 }),
    );
    expect(events).toEqual([{ kind: "status", level: "warn", message: "API retry (attempt 2)", ts: expect.any(Number) }]);
  });

  it("splits assistant content blocks into thinking / text / tool events and remembers tool ids", () => {
    const thinking = parser.parseLine(
      JSON.stringify({
        type: "assistant",
        message: { content: [{ type: "thinking", thinking: "Need to check the route." }] },
      }),
    );
    const text = parser.parseLine(
      JSON.stringify({
        type: "assistant",
        message: { content: [{ type: "text", text: "Creating the file." }] },
      }),
    );
    const tool = parser.parseLine(
      JSON.stringify({
        type: "assistant",
        message: {
          content: [{ type: "tool_use", id: "toolu_1", name: "Write", input: { path: "a.ts" } }],
        },
      }),
    );

    expect(thinking).toEqual([{ kind: "thinking", text: "Need to check the route.", ts: expect.any(Number) }]);
    expect(text).toEqual([{ kind: "text", text: "Creating the file.", ts: expect.any(Number) }]);
    expect(tool).toEqual([
      { kind: "tool", name: "Write", summary: expect.any(String), state: "running", ts: expect.any(Number) },
    ]);

    const done = parser.parseLine(
      JSON.stringify({
        type: "user",
        message: { content: [{ type: "tool_result", tool_use_id: "toolu_1", content: "File created successfully." }] },
      }),
    );
    expect(done).toEqual([
      { kind: "tool", name: "Write", summary: "File created successfully.", state: "done", ts: expect.any(Number) },
    ]);
  });

  it("maps partial deltas (thinking_delta/text_delta) for streamed output", () => {
    const delta = parser.parseLine(
      JSON.stringify({
        type: "stream_event",
        event: { type: "content_block_delta", delta: { type: "text_delta", text: "Hel" } },
      }),
    );
    expect(delta).toEqual([{ kind: "text", text: "Hel", ts: expect.any(Number) }]);
  });

  it("reports the result line (success info, error status) and ignores unknown lines", () => {
    expect(parser.parseLine(JSON.stringify({ type: "result", subtype: "success", is_error: false }))).toEqual([
      { kind: "status", level: "info", message: "Run finished", ts: expect.any(Number) },
    ]);
    const failed = parser.parseLine(
      JSON.stringify({ type: "result", subtype: "error_during_execution", is_error: true, result: "boom" }),
    );
    expect(failed).toEqual([{ kind: "status", level: "error", message: "boom", ts: expect.any(Number) }]);
    expect(parser.parseLine("not json")).toEqual([]);
    expect(parser.parseLine(JSON.stringify({ type: "something_new" }))).toEqual([]);
    expect(parser.parseLine("")).toEqual([]);
  });
});

describe("opencode parseLine (live JSONL shapes from this machine)", () => {
  const parser = HARNESS_ADAPTERS.opencode.createParser();

  it("emits text from the live-captured text event and skips step_start", () => {
    // Verbatim shape captured live (values shortened, structure intact).
    const live = parser.parseLine(
      JSON.stringify({
        type: "text",
        timestamp: 1788412851579,
        sessionID: "ses_probe",
        part: { id: "prt_1", messageID: "msg_1", sessionID: "ses_probe", type: "text", text: "recon probe complete.", time: { start: 1, end: 2 } },
      }),
    );
    expect(live).toEqual([{ kind: "text", text: "recon probe complete.", ts: 1788412851579 }]);
    theaterEventSchema.parse(live[0]);

    expect(
      parser.parseLine(
        JSON.stringify({
          type: "step_start",
          timestamp: 1788412851579,
          sessionID: "ses_probe",
          part: { id: "prt_0", type: "step-start", snapshot: "" },
        }),
      ),
    ).toEqual([]);
  });

  it("treats a stop step_finish as silence and a non-stop reason as a warn", () => {
    expect(
      parser.parseLine(
        JSON.stringify({
          type: "step_finish",
          timestamp: 1,
          sessionID: "s",
          part: { id: "p", type: "step-finish", reason: "stop", tokens: {}, cost: 0 },
        }),
      ),
    ).toEqual([]);
    expect(
      parser.parseLine(
        JSON.stringify({
          type: "step_finish",
          timestamp: 1,
          sessionID: "s",
          part: { id: "p", type: "step-finish", reason: "aborted" },
        }),
      ),
    ).toEqual([{ kind: "status", level: "warn", message: "Step ended: aborted", ts: 1 }]);
  });

  it("maps the live-captured error event into an error status", () => {
    const events = parser.parseLine(
      JSON.stringify({
        type: "error",
        timestamp: 1788412271094,
        sessionID: "ses_probe",
        error: {
          name: "APIError",
          data: { message: "Authentication Fails, Your api key: ****970a is invalid", statusCode: 401, isRetryable: false },
        },
      }),
    );
    expect(events).toEqual([
      { kind: "status", level: "error", message: "Authentication Fails, Your api key: ****970a is invalid", ts: 1788412271094 },
    ]);
  });

  it("maps reasoning and tool parts tolerantly", () => {
    const reasoning = parser.parseLine(
      JSON.stringify({ type: "reasoning", timestamp: 5, part: { type: "reasoning", text: "thinking" } }),
    );
    expect(reasoning).toEqual([{ kind: "thinking", text: "thinking", ts: 5 }]);

    const running = parser.parseLine(
      JSON.stringify({
        type: "tool",
        timestamp: 6,
        part: { type: "tool", tool: "bash", state: { status: "running", title: "echo recon" } },
      }),
    );
    expect(running).toEqual([{ kind: "tool", name: "bash", summary: "echo recon", state: "running", ts: 6 }]);

    const completed = parser.parseLine(
      JSON.stringify({
        type: "tool",
        timestamp: 7,
        part: { type: "tool", tool: "bash", state: { status: "completed", title: "done" } },
      }),
    );
    expect(completed[0]).toMatchObject({ state: "done" });
    expect(parser.parseLine("{broken")).toEqual([]);
    expect(parser.parseLine(JSON.stringify({ type: "step_start", timestamp: 1 }))).toEqual([]);
  });
});

describe("extractLocalUrls (S4 preview detection)", () => {
  it("extracts and dedupes loopback dev-server URLs, normalizing listen addresses", () => {
    const urls = extractLocalUrls(
      "ready at http://localhost:3000 and http://0.0.0.0:3000 plus http://127.0.0.1:5173/dashboard",
    );
    expect(urls).toEqual([
      "http://localhost:3000",
      "http://localhost:3000",
      "http://127.0.0.1:5173/dashboard",
    ].filter((url, index, all) => all.indexOf(url) === index));
  });

  it("ignores public URLs and URL-less text", () => {
    expect(extractLocalUrls("see https://example.com/docs")).toEqual([]);
    expect(extractLocalUrls("no urls here")).toEqual([]);
  });
});
