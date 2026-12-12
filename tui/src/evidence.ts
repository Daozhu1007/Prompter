import fs from "node:fs";
import path from "node:path";
import { PiEngine, type RunEvent } from "./engine.ts";

/**
 * Read-only evidence collection. The explorer subprocess gets only
 * read, grep, find and ls — no write, no edit, no bash — so nothing it does
 * can change the workspace or reach the network. The TUI writes the file
 * itself from the assistant text, which also enforces a hard size cap.
 */

export interface EvidenceOptions {
  root: string;
  agentDir: string;
  /** Directory holding EXPLORER.md / SYSTEM.md (the installation's agent dir). */
  promptsDir: string;
  model: string;
  logsDir: string;
  runDir: string;
  raw: string;
  maxChars?: number;
  onEvent?: (event: RunEvent) => void;
  /** Receives the child engine so the UI can abort it. */
  onEngine?: (engine: PiEngine) => void;
}

export interface EvidenceResult {
  text: string;
  path: string;
  chars: number;
  aborted: boolean;
  stderr: string[];
}

export const EVIDENCE_MAX_CHARS = 14000;

/** Heuristic: only collect evidence when the request points at local material. */
export function shouldCollectEvidence(raw: string, forced = false): boolean {
  if (forced) return true;
  if (/[A-Za-z]:[\\/]/.test(raw)) return true;
  if (/(^|\s)(\.{0,2}\/|\.{0,2}\\)/.test(raw)) return true;
  if (/\b(src|tui|agent|workorders|experiments|runs|docs|tests?)\//i.test(raw)) return true;
  if (/\.(ts|tsx|js|mjs|cjs|py|cs|cpp|c|h|go|rs|java|md|json|ya?ml|toml|ps1|cmd|sh)\b/i.test(raw)) return true;
  return false;
}

export function buildExplorerPrompt(raw: string, outputPath: string): string {
  return [
    "You are the read-only evidence collector for a request compiler.",
    "",
    "You have only read, grep, find, ls. You cannot write, edit, or run commands.",
    "Do not answer the request. Do not plan the work. Collect evidence only.",
    "",
    "Produce a compact evidence pack with these sections:",
    "1. WORKSPACE FACTS — what this repository/project is, entry points, runtime, package manager, test commands, directory layout that matters.",
    "2. RELEVANT FILES — paths and one-line purpose each; quote only the smallest decisive fragments (imports, signatures, config keys), never whole files.",
    "3. CONSTRAINTS — versions, configs, feature flags, existing conventions that any work order must respect.",
    "4. UNKNOWNS — what you could not establish from the files.",
    "",
    "Rules:",
    "- Facts only. Every claim must come from a file you actually read or a search result you actually saw.",
    "- Cite paths as repo-relative. Keep total output under " +
      String(EVIDENCE_MAX_CHARS) +
      " characters.",
    "- If the request does not reference local material, say so in one line and stop.",
    "",
    `Evidence will be saved to: ${outputPath}`,
    "",
    "RAW REQUEST:",
    raw,
  ].join("\n");
}

export async function collectEvidence(options: EvidenceOptions): Promise<EvidenceResult> {
  const maxChars = options.maxChars ?? EVIDENCE_MAX_CHARS;
  const outputPath = path.join(options.runDir, "evidence.md");
  const engine = new PiEngine({
    root: options.root,
    agentDir: options.agentDir,
    model: options.model,
    logsDir: options.logsDir,
    tools: ["read", "grep", "find", "ls"],
    systemPrompt: path.join(options.promptsDir, "EXPLORER.md"),
  });

  options.onEngine?.(engine);

  try {
    const result = await engine.prompt(
      buildExplorerPrompt(options.raw, outputPath),
      options.onEvent,
    );
    let text = result.text.trim();
    if (text.length > maxChars) {
      text = text.slice(0, maxChars) + "\n\n[truncated at " + String(maxChars) + " chars]";
    }
    if (!text) {
      return {
        text: "",
        path: outputPath,
        chars: 0,
        aborted: result.aborted,
        stderr: engine.recentStderr,
      };
    }
    const header = "# Evidence Pack\n\n";
    fs.writeFileSync(outputPath, header + text + "\n", "utf8");
    return {
      text,
      path: outputPath,
      chars: text.length,
      aborted: result.aborted,
      stderr: engine.recentStderr,
    };
  } finally {
    engine.dispose();
  }
}
