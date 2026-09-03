import { describe, expect, it } from "vitest";
import { groupSessionsByDay } from "@/lib/grouping";
import type { StoredSession } from "@/lib/schemas";

/**
 * Sidebar grouping (V5): calendar-day buckets Today / Yesterday / Earlier.
 * Timestamps are built relative to a fixed `now` (2026-09-02, 15:00 local) so
 * the calendar boundaries are deterministic regardless of the test host clock.
 */

const NOW = new Date(2026, 8, 2, 15, 0, 0, 0).getTime(); // local 2026-09-02 15:00

function session(id: string, updatedAt: Date): StoredSession {
  return {
    id,
    createdAt: updatedAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    state: {
      phase: "idle",
      attempt: 0,
      originalIdea: `idea ${id}`,
      sources: [],
      intent: null,
      currentQuestion: null,
      pendingAnswer: null,
      history: [],
      gapAssessment: null,
      artifact: null,
      artifactMarkdown: null,
      reshuffleCount: 0,
      error: null,
      noDeltaStreak: 0,
      notice: null,
    },
  };
}

/** A calendar-day offset from today's LOCAL midnight, at a fixed hour. */
function dayAt(dayOffset: number, hour: number): Date {
  const date = new Date(NOW);
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hour, 0, 0, 0);
  return date;
}

describe("groupSessionsByDay — Today/Yesterday/Earlier boundaries", () => {
  it("buckets by local calendar day: today, yesterday, and older", () => {
    const sessions = [
      session("now", new Date(NOW)),
      session("this-morning", dayAt(0, 0)), // today 00:00 — still Today
      session("yesterday-noon", dayAt(-1, 12)),
      session("yesterday-midnight", dayAt(-1, 0)), // yesterday 00:00 — still Yesterday
      session("week-ago", dayAt(-7, 9)),
      session("last-month", dayAt(-31, 23)),
    ];
    // Deliberately unsorted input — grouping preserves the given order.
    const groups = groupSessionsByDay(sessions, NOW);

    expect(groups.map((g) => g.label)).toEqual(["Today", "Yesterday", "Earlier"]);
    expect(groups[0].sessions.map((s) => s.id)).toEqual(["now", "this-morning"]);
    expect(groups[1].sessions.map((s) => s.id)).toEqual(["yesterday-noon", "yesterday-midnight"]);
    expect(groups[2].sessions.map((s) => s.id)).toEqual(["week-ago", "last-month"]);
  });

  it("puts the last millisecond before local midnight into Yesterday, midnight itself into Today", () => {
    const todayMidnight = dayAt(0, 0);
    const lastMsBeforeToday = new Date(todayMidnight.getTime() - 1);
    const groups = groupSessionsByDay(
      [session("last-ms", lastMsBeforeToday), session("midnight", todayMidnight)],
      NOW,
    );
    expect(groups[0]).toEqual({
      label: "Today",
      sessions: [expect.objectContaining({ id: "midnight" })],
    });
    expect(groups[1]).toEqual({
      label: "Yesterday",
      sessions: [expect.objectContaining({ id: "last-ms" })],
    });
  });

  it("drops empty buckets instead of rendering empty group headings", () => {
    const onlyEarlier = groupSessionsByDay([session("old", dayAt(-3, 8))], NOW);
    expect(onlyEarlier.map((g) => g.label)).toEqual(["Earlier"]);

    const onlyToday = groupSessionsByDay([session("fresh", new Date(NOW))], NOW);
    expect(onlyToday.map((g) => g.label)).toEqual(["Today"]);

    expect(groupSessionsByDay([], NOW)).toEqual([]);
  });

  it("is deterministic for a fixed now and does not treat a 25h-old session as automatically Yesterday", () => {
    // 01:00 local now: 26h ago is the day BEFORE yesterday (23:00 two days ago).
    const now = new Date(2026, 8, 2, 1, 0, 0, 0).getTime();
    const twentySixHoursAgo = new Date(now - 26 * 60 * 60 * 1000);
    expect(twentySixHoursAgo.getDate()).toBe(31); // Aug 31 — two calendar days back
    const groups = groupSessionsByDay([session("deep", twentySixHoursAgo)], now);
    expect(groups.map((g) => g.label)).toEqual(["Earlier"]);
  });

  it("lands an unparseable updatedAt in Earlier instead of crashing", () => {
    const broken = session("broken", new Date(NOW));
    broken.updatedAt = "not-a-date";
    const groups = groupSessionsByDay([broken, session("fresh", new Date(NOW))], NOW);
    expect(groups.map((g) => g.label)).toEqual(["Today", "Earlier"]);
    expect(groups[1].sessions[0].id).toBe("broken");
  });
});
