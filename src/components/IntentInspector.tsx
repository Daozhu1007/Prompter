import type { IntentState, UnderstandingState } from "@/lib/schemas";

function display(value: string | null): string {
  return value && value.trim().length > 0 ? value : "";
}

function ListField({
  label,
  items,
  highlight,
}: {
  label: string;
  items: string[];
  highlight?: boolean;
}) {
  return (
    <>
      <dt>{label}</dt>
      <dd>
        {items.length === 0 ? (
          <span className="unspecified">Not specified</span>
        ) : (
          <ul className={highlight ? "intent-highlight" : undefined}>
            {items.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        )}
      </dd>
    </>
  );
}

function TextField({ label, value }: { label: string; value: string | null }) {
  const text = display(value);
  return (
    <>
      <dt>{label}</dt>
      <dd>{text ? text : <span className="unspecified">Not specified</span>}</dd>
    </>
  );
}

/**
 * Transparency view of the structured IntentState: shows what the system has
 * established versus what remains unknown ("Not specified"), including the
 * open questions that drive further clarification.
 */
export function IntentInspector({
  intent,
  understanding,
}: {
  intent: IntentState | null;
  understanding?: UnderstandingState | null;
}) {
  const keyDecision = understanding?.decisionFrontier[0];

  if (!intent && !understanding) {
    return <p className="unspecified">No intent captured yet.</p>;
  }

  return (
    <>
      {understanding && (
        <section className="understanding-summary" aria-labelledby="understanding-summary-title">
          <div className="understanding-summary-head">
            <h3 id="understanding-summary-title">Prompter&apos;s current understanding</h3>
            <span className="understanding-status">Provisional</span>
          </div>
          <div className="understanding-item">
            <span className="understanding-label">Working theory</span>
            <p>{understanding.workingTheory}</p>
          </div>
          <div className="understanding-item">
            <span className="understanding-label">Current key decision</span>
            {keyDecision ? (
              <>
              <p>{keyDecision.decision}</p>
              {keyDecision.whyItMatters && (
                <p className="understanding-why">{keyDecision.whyItMatters}</p>
              )}
              </>
            ) : (
              <p className="unspecified">No high-impact decision is currently unresolved.</p>
            )}
          </div>
          <p className="understanding-note">
            This is Prompter&apos;s interpretation, not a confirmed requirement, and may change
            as you answer.
          </p>
        </section>
      )}

      {intent ? (
        <dl className="intent-grid">
          <TextField label="Goal" value={intent.goal} />
          <TextField label="Context" value={intent.context} />
          <TextField label="Environment" value={intent.environment} />
          <ListField label="Requirements" items={intent.requirements} />
          <ListField label="Constraints" items={intent.constraints} />
          <ListField label="Preferences" items={intent.preferences} />
          <ListField label="Integrations" items={intent.integrations} />
          <ListField label="Acceptance criteria" items={intent.acceptanceCriteria} />
          <ListField label="Decisions" items={intent.decisions} />
          <ListField label="Unresolved questions" items={intent.unresolvedQuestions} highlight />
        </dl>
      ) : (
        <p className="unspecified">No confirmed intent captured yet.</p>
      )}
    </>
  );
}
