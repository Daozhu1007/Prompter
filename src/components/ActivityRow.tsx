import type { ActivityNotice } from "@/lib/activity";
import { InfoIcon } from "./icons";

/**
 * v0.9 system activity row: restored interrupted runs, unreadable links and
 * skipped images stay visible on the timeline as quiet, explainable rows —
 * never as an alarming banner, never fabricated.
 */
export function ActivityRow({ notice }: { notice: ActivityNotice }) {
  return (
    <div className="activity-row">
      <span className="wb-entry-icon" aria-hidden="true">
        <InfoIcon />
      </span>
      <p className={`activity-row-body${notice.tone === "warn" ? " activity-warn" : ""}`}>
        {notice.text}
      </p>
    </div>
  );
}
