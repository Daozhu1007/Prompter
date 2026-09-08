import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { auqTopicMatches, AUQ_GOLD_CASES } from "@/lib/eval/auq-eval";
import { runLlmOperation } from "@/lib/llm/operations";
import type { LlmConfig } from "@/lib/schemas";

/**
 * AUQ-3 Phase 10 — REAL-MODEL semantic smoke for the AUQ Ask Policy.
 * SKIPPED unless PROMPTER_LIVE_LLM=1 and a stored BYOK config exists next to
 * the test (`.live-config.tmp.json`, same contract as llm-live-restart-policy).
 * Never runs in CI; deliberately capped to three gold cases (or
 * PROMPTER_LLM_CASES=A,C,F) to keep spend minimal.
 *
 *   PROMPTER_LIVE_LLM=1 npx vitest run tests/auq-eval-live.test.ts
 *
 * For every run case it records provider, model, case, the emitted frontier
 * (id / decision / userMustDecideBecause), the first generated question, and
 * a policy classification, then writes `.auq-live-eval-results.md`. Without a
 * key this layer stays Unknown — the deterministic suite never pretends to
 * validate real-model semantics.
 */

const LIVE = process.env.PROMPTER_LIVE_LLM === "1";
const DEFAULT_CASES = ["A", "B", "F"];

interface StoredConfig {
  provider: LlmConfig["provider"];
  model: string;
  baseURL?: string;
  apiKey: string;
}

function loadStoredConfig(): LlmConfig | null {
  const path = ".live-config.tmp.json";
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as StoredConfig;
    if (!parsed.provider || !parsed.model || !parsed.apiKey) return null;
    return parsed as LlmConfig;
  } catch {
    return null;
  }
}

function selectedCaseIds(): string[] {
  const raw = process.env.PROMPTER_LLM_CASES;
  if (!raw) return DEFAULT_CASES;
  const ids = raw.split(",").map((id) => id.trim()).filter(Boolean);
  return ids.length > 0 ? ids : DEFAULT_CASES;
}

describe.skipIf(!LIVE)("AUQ live eval — real-model semantic smoke (manual)", () => {
  it(
    "records frontier/question behavior per gold case and writes a results report",
    { timeout: 600_000 },
    async () => {
      const config = loadStoredConfig();
      expect(config, "no stored config found next to the test").toBeTruthy();

      const lines: string[] = [
        "# AUQ-3 live eval results",
        "",
        `- provider: ${config!.provider}`,
        `- model: ${config!.model}`,
        `- date: ${new Date().toISOString()}`,
        "",
      ];
      const violations: string[] = [];

      for (const caseId of selectedCaseIds()) {
        const gold = AUQ_GOLD_CASES.find((c) => c.id === caseId);
        if (!gold) throw new Error(`unknown case id: ${caseId}`);

        const analysis = await runLlmOperation("analyzeIdea", { idea: gold.originalIdea }, config!);
        const frontier = analysis.understanding.decisionFrontier;

        lines.push(`## Case ${gold.id} — ${gold.category}`, "", `Idea: ${gold.originalIdea}`, "");
        if (frontier.length === 0) {
          lines.push("Frontier: (empty — no ask)", "");
        } else {
          lines.push("Frontier:", "");
          for (const candidate of frontier) {
            lines.push(
              `- ${candidate.id}: ${candidate.decision}` +
                (candidate.userMustDecideBecause
                  ? ` — because ${candidate.userMustDecideBecause}`
                  : " — (no userMustDecideBecause emitted)"),
            );
          }
          lines.push("");
        }

        let questionText = "(no question — frontier empty)";
        if (frontier.length > 0) {
          const { question } = await runLlmOperation(
            "generateQuestion",
            {
              originalIdea: gold.originalIdea,
              intent: analysis.intent,
              understanding: analysis.understanding,
              gaps: analysis.gaps,
              history: [],
              reshuffle: false,
            },
            config!,
          );
          questionText = question.question;
          lines.push(`Question: ${questionText}`, `Bound to: ${question.addressesDecision}`, "");
        }

        // Classification against the gold expectation.
        const bannedHits = frontier.filter((candidate) =>
          gold.expect.bannedAskTopics.some((topic) => auqTopicMatches(candidate.decision, topic)),
        );
        const askedCount = frontier.length > 0 ? 1 : 0;
        const countOk =
          askedCount >= gold.expect.minAsks && askedCount <= gold.expect.maxAsks;
        const result =
          bannedHits.length === 0 && countOk ? "PASS" : `FAIL (banned: ${bannedHits.map((c) => c.id).join(", ") || "none"}; asks=${askedCount})`;
        if (result !== "PASS") violations.push(`${gold.id}: ${result}`);
        lines.push(`Result: ${result}`, "", `Verdict: ${gold.expect.verdict}`, "");
      }

      const report = lines.join("\n");
      writeFileSync(".auq-live-eval-results.md", report, "utf8");
      console.log(`\n${report}\n`);
      expect(violations, violations.join("; ")).toHaveLength(0);
    },
  );
});
