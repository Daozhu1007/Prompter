/**
 * Manual RPC smoke test. Costs two small model calls and is not part of `npm test`.
 *   node test/engine-smoke.ts
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PiEngine } from "../src/engine.ts";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const SOURCE_AGENT = path.join(ROOT, "agent");
const MODEL = process.env.PROMPTER_MODEL ?? "openkodo/deepseek-v4.1-flash-economy";

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "prompter-engine-"));
const agentDir = path.join(temp, "agent");
const logsDir = path.join(temp, "logs");
fs.mkdirSync(agentDir, { recursive: true });
fs.mkdirSync(logsDir, { recursive: true });
for (const file of ["auth.json", "models.json", "models-store.json"]) {
  const source = path.join(SOURCE_AGENT, file);
  if (fs.existsSync(source)) fs.copyFileSync(source, path.join(agentDir, file));
}

const engine = new PiEngine({
  root: ROOT,
  agentDir,
  model: MODEL,
  logsDir,
  tools: [],
  extraArgs: [
    "--system-prompt",
    "You are a protocol test. Reply exactly with what the user asks for. Do not use tools.",
  ],
});

const seen: string[] = [];
const off = engine.onEvent((event) => {
  if (event.type !== "message_update") seen.push(event.type);
});

try {
  console.log("engine: new_session #1");
  await engine.newSession();
  const first = await engine.prompt("Remember the secret word BANANA. Reply exactly: OK");
  console.log("first:", JSON.stringify(first.text.trim()));
  assert.equal(first.aborted, false);
  assert.match(first.text, /OK/i);

  console.log("engine: new_session #2");
  await engine.newSession();
  const second = await engine.prompt(
    "What is the secret word? If you do not know it, reply exactly UNKNOWN.",
  );
  console.log("second:", JSON.stringify(second.text.trim()));
  assert.doesNotMatch(second.text, /BANANA/i);

  console.log("events:", seen.join(", "));
  assert.ok(seen.includes("agent_start"));
  assert.ok(seen.includes("message_start"));
  assert.ok(seen.includes("message_end"));
  assert.ok(seen.includes("agent_settled"));
  console.log("ENGINE_SMOKE_OK");
} finally {
  off();
  engine.dispose();
  fs.rmSync(temp, { recursive: true, force: true });
}
