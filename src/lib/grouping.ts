import type { StoredSession } from "./schemas";

/**
 * Sidebar history grouping (V5): calendar-day buckets in the user's LOCAL
 * time, labeled Today / Yesterday / Earlier by `updatedAt`. Pure and
 * deterministic — `now` is injected so tests can pin the boundaries.
 *
 * DST-safe: "yesterday" is recomputed through startOfDay rather than a raw
 * 24h subtraction, so 23/25-hour days never double-count or skip a bucket.
 * Entries whose updatedAt cannot be parsed land in "Earlier" (conservative:
 * they are at least not from today).
 */

export type SessionGroupLabel = "Today" | "Yesterday" | "Earlier";

export type SessionGroup = {
  label: SessionGroupLabel;
  sessions: StoredSession[];
};

function startOfDay(ms: number): number {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/**
 * Groups the given sessions (expected pre-sorted newest-first) into at most
 * three buckets; empty buckets are dropped, and within-group order follows
 * the input order.
 */
export function groupSessionsByDay(sessions: StoredSession[], now: number): SessionGroup[] {
  const today = startOfDay(now);
  const yesterday = startOfDay(today - 24 * 60 * 60 * 1000);

  const groups: SessionGroup[] = [
    { label: "Today", sessions: [] },
    { label: "Yesterday", sessions: [] },
    { label: "Earlier", sessions: [] },
  ];

  for (const session of sessions) {
    const parsed = Date.parse(session.updatedAt);
    const day = Number.isNaN(parsed) ? 0 : startOfDay(parsed);
    if (day >= today) groups[0].sessions.push(session);
    else if (day >= yesterday) groups[1].sessions.push(session);
    else groups[2].sessions.push(session);
  }

  return groups.filter((group) => group.sessions.length > 0);
}
