import type { HarnessId } from "../schemas";
import type { LlmConfig } from "../types";
import type { TheaterEvent } from "./theater";

/*
 * v0.6 harness adapters — the BRIDGE ONLY. We spawn the harness binary with
 * the compiled artifact as the task, translate its stdout protocol into
 * TheaterEvents, and kill it. We never implement or orchestrate the agent
 * loop itself (S3/Forbidden).
 *
 * Recon pinned on this machine (2026-09-03):
 * - zcode/claude family (Claude-Code-lineage CLIs): `-p --output-format
 *   stream-json --verbose --include-partial-messages`; JSONL envelope
 *   {type:"system"/"assistant"/"user"/"stream_event"/"result"} verified live
 *   against claude 2.1.239. Env: ANTHROPIC_AUTH_TOKEN/ANTHROPIC_BASE_URL.
 * - opencode 1.18.11: `run <msg> --format json --auto`; JSONL events
 *   {type:"step_start"|"text"|"step_finish"|"error", part:{type,...}}
 *   verified live against a local mock OpenAI-compatible server. Provider
 *   config injected wholesale via the OPENCODE_CONFIG_CONTENT env var.
 * - codex: deferred to v0.7 (custom baseURL needs -c model_providers chains;
 *   exec --json event shape not pinned cheaply).
 */

export type { HarnessId };

/** Sidebar/UI order: detection preference puts ZCode first (S3). */
export const HARNESS_IDS: readonly HarnessId[] = ["zcode", "opencode", "claude"];

/**
 * opencode takes the task as an argv message and Windows cmd shims cap the
 * command line at 8191 chars; beyond this the caller writes a task file into
 * the workspace and passes a pointer message instead.
 */
export const OPENCODE_ARGV_CHAR_LIMIT = 6000;

export type SpawnInput = {
  /** The rendered artifact markdown — the task the harness executes. */
  artifactText: string;
  /** Absolute workspace path; the spawn cwd. */
  workspace: string;
  /** BYOK config; null → harness runs on its own preconfigured auth. */
  config: LlmConfig | null;
  slug: string;
  /** Set by the caller for oversize tasks (opencode argv limit). */
  taskFile?: string;
};

export type SpawnPlan = {
  command: string;
  args: string[];
  /** ONLY the injected keys; the main process merges over process.env. */
  env: Record<string, string>;
  cwd: string;
  /** zcode/claude read the task from stdin (no argv length limits). */
  stdin?: string;
};

export type HarnessParser = {
  parseLine(line: string): TheaterEvent[];
};

export type HarnessAdapter = {
  id: HarnessId;
  label: string;
  /** PATH lookup name; Windows resolves the .cmd shim next to it. */
  binary: string;
  buildSpawn(input: SpawnInput): SpawnPlan;
  createParser(): HarnessParser;
};

const now = () => Date.now();

function truncate(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max).trimEnd()}…` : flat;
}

/**
 * Env injection for the zcode/claude family. The harness speaks the Anthropic
 * wire protocol, so BYOK endpoints must be mapped to ANTHROPIC_* — for the
 * openai-compatible provider this only works when the endpoint also exposes
 * an Anthropic-protocol surface (GLM/DeepSeek-compatible gateways do; a raw
 * chat-completions-only endpoint will surface its error in the Theater).
 * OPENAI_* mirrors are still exported for harnesses that read them.
 */
function claudeFamilyEnv(config: LlmConfig | null): Record<string, string> {
  if (!config || config.provider === "mock" || !config.apiKey) return {};
  const env: Record<string, string> = {
    ANTHROPIC_AUTH_TOKEN: config.apiKey,
  };
  const base =
    config.baseURL?.trim() ||
    (config.provider === "openai" ? "https://api.openai.com" : "");
  if (base) env.ANTHROPIC_BASE_URL = base;
  if (config.provider !== "anthropic") {
    env.OPENAI_API_KEY = config.apiKey;
    if (base) env.OPENAI_BASE_URL = base;
    env.OPENAI_MODEL = config.model;
  }
  return env;
}

function claudeFamilyModelArg(config: LlmConfig | null): string[] {
  if (!config || config.provider === "mock") return [];
  return ["--model", config.model];
}

/** Shared builder for the Claude-Code-lineage family (zcode, claude). */
function buildClaudeFamilySpawn(input: SpawnInput): SpawnPlan {
  return {
    command: "",
    args: [
      "-p",
      "--output-format",
      "stream-json",
      "--verbose",
      "--include-partial-messages",
      "--permission-mode",
      "bypassPermissions",
      ...claudeFamilyModelArg(input.config),
    ],
    env: claudeFamilyEnv(input.config),
    cwd: input.workspace,
    stdin: `${input.artifactText.trimEnd()}\n`,
  };
}

/**
 * Claude-Code-family stream-json parser. Line-level stateful: tool_use blocks
 * (tool running) are matched with their later tool_result via the tool id.
 * Unknown lines are ignored — the protocol is additive across CLI versions.
 */
function createClaudeFamilyParser(): HarnessParser {
  const toolNames = new Map<string, string>();
  return {
    parseLine(line) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("{")) return [];
      let obj: Record<string, unknown>;
      try {
        obj = JSON.parse(trimmed) as Record<string, unknown>;
      } catch {
        return [];
      }
      const ts = typeof obj.session_ts === "number" ? obj.session_ts : now();
      switch (obj.type) {
        case "system": {
          if (obj.subtype === "init") {
            const model = typeof obj.model === "string" ? obj.model : "";
            return [{ kind: "status", level: "info", message: `Harness ready${model ? ` — model ${model}` : ""}`, ts }];
          }
          if (obj.subtype === "api_retry") {
            const attempt = typeof obj.attempt === "number" ? String(obj.attempt) : "";
            return [{ kind: "status", level: "warn", message: `API retry${attempt ? ` (attempt ${attempt})` : ""}`, ts }];
          }
          return [];
        }
        case "stream_event": {
          const event = obj.event as Record<string, unknown> | undefined;
          const delta = event?.delta as Record<string, unknown> | undefined;
          if (!delta) return [];
          if (delta.type === "thinking_delta" && typeof delta.thinking === "string") {
            return [{ kind: "thinking", text: delta.thinking, ts }];
          }
          if (delta.type === "text_delta" && typeof delta.text === "string") {
            return [{ kind: "text", text: delta.text, ts }];
          }
          return [];
        }
        case "assistant": {
          const message = obj.message as Record<string, unknown> | undefined;
          const blocks = (message?.content ?? []) as Array<Record<string, unknown>>;
          const events: TheaterEvent[] = [];
          for (const block of blocks) {
            if (block.type === "thinking" && typeof block.thinking === "string") {
              events.push({ kind: "thinking", text: block.thinking, ts });
            } else if (block.type === "text" && typeof block.text === "string") {
              events.push({ kind: "text", text: block.text, ts });
            } else if (block.type === "tool_use" && typeof block.name === "string") {
              if (typeof block.id === "string") toolNames.set(block.id, block.name);
              events.push({
                kind: "tool",
                name: block.name,
                summary: truncate(JSON.stringify(block.input ?? {}), 160),
                state: "running",
                ts,
              });
            }
          }
          return events;
        }
        case "user": {
          const message = obj.message as Record<string, unknown> | undefined;
          const blocks = (message?.content ?? []) as Array<Record<string, unknown>>;
          const events: TheaterEvent[] = [];
          for (const block of blocks) {
            if (block.type === "tool_result" && typeof block.tool_use_id === "string") {
              const name = toolNames.get(block.tool_use_id) ?? "tool";
              const content = typeof block.content === "string" ? block.content : "";
              events.push({
                kind: "tool",
                name,
                summary: truncate(content, 160) || "done",
                state: "done",
                ts,
              });
            }
          }
          return events;
        }
        case "result": {
          if (obj.is_error === true) {
            return [{ kind: "status", level: "error", message: truncate(String(obj.result ?? "Run failed"), 300), ts }];
          }
          return [{ kind: "status", level: "info", message: "Run finished", ts }];
        }
        default:
          return [];
      }
    },
  };
}

function opencodeConfigContent(config: LlmConfig): string {
  const provider =
    config.provider === "anthropic"
      ? {
          npm: "@ai-sdk/anthropic",
          options: {
            apiKey: config.apiKey,
            ...(config.baseURL?.trim() ? { baseURL: config.baseURL.trim() } : {}),
          },
        }
      : {
          npm: "@ai-sdk/openai-compatible",
          options: {
            apiKey: config.apiKey,
            baseURL: config.baseURL?.trim() || "https://api.openai.com/v1",
          },
        };
  return JSON.stringify({
    autoupdate: false,
    share: "disabled",
    provider: {
      prompter: { ...provider, models: { [config.model]: { name: config.model } } },
    },
    model: `prompter/${config.model}`,
  });
}

function buildOpencodeSpawn(input: SpawnInput): SpawnPlan {
  const message =
    input.taskFile
      ? `Read the task file ${input.taskFile} inside this workspace and execute it exactly.`
      : input.artifactText.trimEnd();
  return {
    command: "",
    args: [
      "run",
      message,
      "--format",
      "json",
      "--auto",
      "--title",
      `Prompter ${input.slug}`,
    ],
    env:
      input.config && input.config.provider !== "mock" && input.config.apiKey
        ? { OPENCODE_CONFIG_CONTENT: opencodeConfigContent(input.config) }
        : {},
    cwd: input.workspace,
  };
}

/**
 * opencode `run --format json` parser. Emits one line per completed message
 * part (verified live; NOT a per-token stream). Tool parts carry
 * {tool, state:{status,title}} per source; mapped tolerantly.
 */
function createOpencodeParser(): HarnessParser {
  return {
    parseLine(line) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("{")) return [];
      let obj: Record<string, unknown>;
      try {
        obj = JSON.parse(trimmed) as Record<string, unknown>;
      } catch {
        return [];
      }
      const ts = typeof obj.timestamp === "number" ? obj.timestamp : now();
      if (obj.type === "error") {
        const error = obj.error as Record<string, unknown> | undefined;
        const data = error?.data as Record<string, unknown> | undefined;
        const message =
          (typeof data?.message === "string" && data.message) ||
          (typeof error?.message === "string" && error.message) ||
          "Unknown harness error";
        return [{ kind: "status", level: "error", message: truncate(message, 300), ts }];
      }
      const part = obj.part as Record<string, unknown> | undefined;
      if (!part) return [];
      switch (part.type) {
        case "text":
          return typeof part.text === "string" && part.text
            ? [{ kind: "text", text: part.text, ts }]
            : [];
        case "reasoning":
          return typeof part.text === "string" && part.text
            ? [{ kind: "thinking", text: part.text, ts }]
            : [];
        case "tool": {
          const state = part.state as Record<string, unknown> | undefined;
          const status = state?.status;
          return [
            {
              kind: "tool",
              name: typeof part.tool === "string" ? part.tool : "tool",
              summary: truncate(String(state?.title ?? ""), 160) || "running",
              state: status === "completed" || status === "error" ? "done" : "running",
              ts,
            },
          ];
        }
        case "step-finish":
          if (part.reason && part.reason !== "stop") {
            return [{ kind: "status", level: "warn", message: `Step ended: ${String(part.reason)}`, ts }];
          }
          return [];
        default:
          return [];
      }
    },
  };
}

function makeFamily(id: HarnessId, label: string, binary: string): HarnessAdapter {
  return {
    id,
    label,
    binary,
    buildSpawn: buildClaudeFamilySpawn,
    createParser: createClaudeFamilyParser,
  };
}

export const HARNESS_ADAPTERS: Record<HarnessId, HarnessAdapter> = {
  zcode: { ...makeFamily("zcode", "ZCode", "zcode") },
  claude: { ...makeFamily("claude", "Claude Code", "claude") },
  opencode: {
    id: "opencode",
    label: "OpenCode",
    binary: "opencode",
    buildSpawn: buildOpencodeSpawn,
    createParser: createOpencodeParser,
  },
};

export function adapterFor(id: HarnessId): HarnessAdapter {
  return HARNESS_ADAPTERS[id];
}

/** Message the caller writes into <workspace>/.prompter/task.md for oversize tasks. */
export function opencodeTaskPointer(): string {
  return ".prompter/task.md";
}
