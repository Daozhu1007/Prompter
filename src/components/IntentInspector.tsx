import type { IntentState } from "@/lib/schemas";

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
export function IntentInspector({ intent }: { intent: IntentState | null }) {
  if (!intent) return <p className="unspecified">No intent captured yet.</p>;

  return (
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
  );
}
