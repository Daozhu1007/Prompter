/**
 * UX-4 frontier-registration consistency guard.
 *
 * The live evidence (UX-1 → UX-3) localizes the dominant remaining failure
 * BEFORE stopClass is ever assigned: the analysis/update model IDENTIFIES an
 * unresolved user-owned fork (C117 translation register, C010 alert latency)
 * but its routing decision is never engine-visible — the resolution is folded
 * into workingTheory prose ("合理的产出是…", "labeled default pending
 * override") or buried as a competing direction inside an unrelated
 * defaultable candidate (C007 illustration), and no DecisionCandidate is ever
 * created. Downstream machinery (stopClass, soft stop, question binding,
 * decision commit, compile authority) can then only preserve the fork as
 * uncertainty after the fact — none of it can ever ask it.
 *
 * The mechanism is a transient, wire-level fork-routing ledger
 * (forkAssessment): the model must record, per identified fork, which
 * Ask-Policy route it took (candidate / inferred / retrieved / deferred /
 * ignored) and why. That makes the routing step explicit, and lets the engine
 * check REGISTRATION COMPLETENESS — mapping consistency between the ledger
 * and decisionFrontier — inside the existing targeted-repair ladders:
 *
 *   1. an entry routed to the frontier must reference an EXISTING candidate id;
 *   2. an entry routed elsewhere must name no candidate id AND must carry a
 *      because-line explicitly establishing why the user never decides it;
 *   3. every frontier candidate must be covered by one entry.
 *
 * On failure the caller feeds the problem back as one targeted repair re-ask
 * (the exact Phase-5 wording: register the fork and classify its stopClass,
 * or explicitly establish that it is not a real independent user decision);
 * on the final attempt the result is accepted and the downstream authority
 * machinery (Remaining Uncertainty, the compile backstop) stays honest — the
 * guard can never hard-fail a session.
 *
 * Deliberately NOT built here: any semantic judgement of whether a fork is
 * genuinely user-owned, whether two forks may share one candidate, or whether
 * an "inferred" route is honest — that classification stays with the
 * Safe-Default Test in the prompt (the honest limit is pinned by a test: a
 * ledger that misroutes a user-owned fork as "inferred" passes this guard).
 * The ledger is also transient by design: normalizeAnalysisResult drops it,
 * nothing persists it, and the compiler/UI never see it. decisionFrontier
 * remains the ONE canonical source of truth; the ledger helps produce and
 * validate it — it must never become a second frontier.
 */

/** The closed route vocabulary (Ask-Policy routes, ledger spelling). */
const KNOWN_ROUTES = new Set(["candidate", "inferred", "retrieved", "deferred", "ignored"]);

const MAX_EVIDENCE_LENGTH = 80;

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max).trimEnd()}…`;
}

/**
 * Wire → route, tolerantly (same philosophy as normalizeStopClass): casing,
 * spaces and underscores are normalized, and the natural Ask-Policy synonyms
 * a model might emit are accepted. Anything else comes back verbatim-lowercase
 * and fails the closed-set check — an unconforming ledger is a repairable
 * defect, never silently accepted as a non-candidate route (which could mask
 * an evasion).
 */
function normalizeRoute(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim().toLowerCase().replace(/[\s_-]+/g, "-");
  if (value === "ask" || value === "must-ask" || value === "mustask") return "candidate";
  if (value === "infer") return "inferred";
  if (value === "retrieve") return "retrieved";
  if (value === "defer") return "deferred";
  if (value === "ignore") return "ignored";
  return value;
}

/**
 * Returns a repair detail string when the routing ledger and the
 * decisionFrontier disagree, null otherwise. Accepts the raw parsed wire
 * result (unknown) so both structured ladders and tests can call it without
 * schema imports; anything unexpected (missing fields, non-string values)
 * yields null — the guard can only ever reject a concrete inconsistency,
 * never a well-formed output.
 */
export function forkRegistrationProblem(result: unknown): string | null {
  if (typeof result !== "object" || result === null) return null;
  const shape = result as {
    understanding?: { decisionFrontier?: unknown } | null;
    forkAssessment?: unknown;
  };
  const frontier = Array.isArray(shape.understanding?.decisionFrontier)
    ? shape.understanding!.decisionFrontier!
    : [];
  const frontierIds = new Set<string>();
  for (const candidate of frontier) {
    if (typeof candidate === "object" && candidate !== null) {
      const id = (candidate as { id?: unknown }).id;
      if (typeof id === "string" && id.trim().length > 0) frontierIds.add(id.trim());
    }
  }

  const problems: string[] = [];
  const ledger = Array.isArray(shape.forkAssessment) ? shape.forkAssessment : null;

  if (ledger === null) {
    // Legacy / absent ledger: only demand it when there is something to
    // account for. An empty frontier with no ledger is the legitimate
    // execution-ready shape (clear-input controls must stay quiet).
    if (frontierIds.size > 0) {
      problems.push(
        `forkAssessment is missing but decisionFrontier holds ${frontierIds.size} candidate(s) — every registered candidate must appear in the routing ledger`,
      );
    }
  } else {
    const covered = new Set<string>();
    ledger.forEach((entry, index) => {
      if (typeof entry !== "object" || entry === null) {
        problems.push(`forkAssessment[${index}] is not an object`);
        return;
      }
      const shaped = entry as { fork?: unknown; route?: unknown; decisionId?: unknown; because?: unknown };
      const forkLabel =
        typeof shaped.fork === "string" && shaped.fork.trim().length > 0
          ? truncate(shaped.fork.trim(), MAX_EVIDENCE_LENGTH)
          : `entry ${index}`;
      const route = normalizeRoute(shaped.route);
      // A missing / non-string route is a malformed entry, not an evasion
      // signal — fail open (the same philosophy as the conflict guard: the
      // guard only ever rejects a concrete, string-level inconsistency).
      if (route === null) {
        return;
      }
      if (!KNOWN_ROUTES.has(route)) {
        problems.push(
          `forkAssessment[${index}] (“${forkLabel}”) has route “${truncate(
            String(shaped.route ?? "(missing)"),
            MAX_EVIDENCE_LENGTH,
          )}” — route must be one of candidate / inferred / retrieved / deferred / ignored`,
        );
        return;
      }
      const decisionId =
        typeof shaped.decisionId === "string" && shaped.decisionId.trim().length > 0
          ? shaped.decisionId.trim()
          : "";
      if (route === "candidate") {
        if (!decisionId) {
          problems.push(
            `forkAssessment entry (“${forkLabel}”) is routed to the frontier but names no decisionId`,
          );
        } else if (!frontierIds.has(decisionId)) {
          problems.push(
            `forkAssessment routes “${forkLabel}” to decisionId “${decisionId}”, which does not exist in decisionFrontier — either register the fork as a frontier candidate with that id, or re-route it`,
          );
        } else {
          covered.add(decisionId);
        }
      } else {
        const because =
          typeof shaped.because === "string" && shaped.because.trim().length > 0
            ? shaped.because.trim()
            : "";
        if (decisionId) {
          problems.push(
            `forkAssessment routes “${forkLabel}” as “${route}” but also names decisionId “${decisionId}” — only route "candidate" may reference a frontier candidate`,
          );
        } else if (!because) {
          problems.push(
            `forkAssessment routes “${forkLabel}” as “${route}” without a because-line — explicitly establish why this is not a real independent user decision (which Safe-Default Test condition holds, or why the user never needs to decide it)`,
          );
        }
      }
    });

    for (const id of frontierIds) {
      if (!covered.has(id)) {
        problems.push(
          `decisionFrontier candidate “${id}” has no forkAssessment entry — every registered candidate must appear in the routing ledger with route "candidate"`,
        );
      }
    }
  }

  if (problems.length === 0) return null;
  return [
    `fork registration incomplete: ${problems.join("; ")}. `,
    "Re-emit the COMPLETE JSON object and, for every unresolved user-owned fork you identified: either register it — add a decisionFrontier candidate (with stopClass and 2–5 competing directions) and route it \"candidate\" with its exact id — or explicitly establish in the entry's because-line that it is not a real independent user decision (which Safe-Default Test conditions hold, or why the user never needs to decide it). Never erase a user-owned fork by folding its resolution into workingTheory or into another candidate.",
  ].join("");
}
