import { describe, expect, it } from "vitest";
import { compileArtifactPayloadSchema } from "@/lib/schemas";
import { buildCompilationPrompt } from "@/lib/llm/prompts/compilation";
import { emptyIntent } from "@/lib/schemas";

/*
 * C5: the compile payload carries the current gap assessment so the
 * compilation prompt targets Expert Defaults at the dimensions the loop
 * judged uncovered. The extra fields are optional — old payloads stay valid.
 */

const intent = { ...emptyIntent(), goal: "A study-material manager" } as const;

describe("compileArtifact payload schema (C5)", () => {
  it("still accepts the old shape (intent only)", () => {
    const parsed = compileArtifactPayloadSchema.parse({ intent });
    expect(parsed.intent.goal).toBe("A study-material manager");
    expect(parsed.gaps).toBeUndefined();
    expect(parsed.originalIdea).toBeUndefined();
  });

  it("accepts gaps and originalIdea", () => {
    const payload = {
      intent,
      gaps: {
        sufficientlyClear: false,
        remainingGaps: ["Target platform?"],
        remainingCriticalDimensions: ["audience-environment", "key-behaviors"],
        completeness: 0.6,
      },
      originalIdea: "A tool for my study materials",
    };
    const parsed = compileArtifactPayloadSchema.parse(payload);
    expect(parsed.gaps?.remainingCriticalDimensions).toEqual([
      "audience-environment",
      "key-behaviors",
    ]);
    expect(parsed.originalIdea).toBe("A tool for my study materials");
  });
});

describe("buildCompilationPrompt consumes remainingCriticalDimensions (C5)", () => {
  it("appends the gap assessment so Expert Defaults target uncovered dimensions", () => {
    const prompt = buildCompilationPrompt({
      intent,
      gaps: {
        sufficientlyClear: false,
        remainingGaps: ["Target platform?", "Data persistence?"],
        remainingCriticalDimensions: ["audience-environment", "key-behaviors"],
        completeness: 0.6,
      },
    });
    expect(prompt).toContain("Latest gap assessment (secondary compatibility signal, JSON):");
    expect(prompt).toContain('"audience-environment"');
    expect(prompt).toContain('"key-behaviors"');
    expect(prompt).toContain("0.6");
  });

  it("does not fabricate an absent remainingCriticalDimensions as an empty list", () => {
    // Absence means "unknown", not "nothing critical" (schemas.ts D2 note) —
    // the echo must preserve absence instead of asserting [].
    const prompt = buildCompilationPrompt({
      intent,
      gaps: { sufficientlyClear: false, remainingGaps: ["Something?"] },
    });
    expect(prompt).toContain('"remainingGaps"');
    expect(prompt).not.toContain('"remainingCriticalDimensions"');
  });

  it("omits the gap section entirely when no assessment is available", () => {
    const prompt = buildCompilationPrompt({ intent });
    expect(prompt).not.toContain("Latest gap assessment");
    expect(prompt).toContain("Final IntentState (model-maintained summary of user-established intent");
  });
});
