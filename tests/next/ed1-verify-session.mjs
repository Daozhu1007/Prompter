#!/usr/bin/env node
/**
 * ED-1 independent execution-provenance verifier (§1/§17).
 *
 * A claimed worker session is not truth by itself — the fake ED-0 "mechanical
 * PASS" taught that. This tool checks a claimed OpenCode session against the
 * backend's OWN database on this machine, read-only, without involving
 * Prompter's code or any receipt:
 *
 *   node tests/next/ed1-verify-session.mjs <sessionID> [opencode.db]
 *
 * Exit 0 = session found (prints directory, title, model of every assistant
 * message, message/part counts). Exit 1 = not found => any run claiming this
 * session must be marked UNVERIFIED.
 */
import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import process from "node:process";

const sessionID = process.argv[2];
if (!sessionID) {
  console.error("usage: node tests/next/ed1-verify-session.mjs <sessionID> [opencode.db]");
  process.exit(1);
}
const dbPath =
  process.argv[3] ??
  path.join(os.homedir(), ".local", "share", "opencode", "opencode.db");
if (!existsSync(dbPath)) {
  console.error(`opencode database not found at ${dbPath}`);
  process.exit(1);
}

const db = new DatabaseSync(dbPath, { readOnly: true });
const session = db
  .prepare("SELECT id, directory, title, time_created, time_updated FROM session WHERE id = ?")
  .get(sessionID);
if (!session) {
  console.log(JSON.stringify({ sessionID, verified: false }, null, 2));
  process.exit(1);
}
const messages = db
  .prepare("SELECT data FROM message WHERE session_id = ?")
  .all(sessionID);
const models = new Set();
let assistantMessages = 0;
for (const { data } of messages) {
  const parsed = JSON.parse(data);
  if (parsed.role === "assistant") {
    assistantMessages += 1;
    models.add(`${parsed.providerID}/${parsed.modelID}`);
  }
}
const parts = db
  .prepare("SELECT COUNT(*) AS n FROM part WHERE session_id = ?")
  .get(sessionID);
const result = {
  sessionID,
  verified: true,
  directory: session.directory,
  title: session.title,
  created: new Date(Number(session.time_created)).toISOString(),
  updated: new Date(Number(session.time_updated)).toISOString(),
  messages: messages.length,
  assistantMessages,
  parts: parts.n,
  assistantModels: [...models],
};
console.log(JSON.stringify(result, null, 2));
db.close();
