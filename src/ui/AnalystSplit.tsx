import type { AnalystView } from "../../shared/types.ts";
import { ANALYST_STEPS, consensusLabel } from "../lib/labels.ts";

interface Props {
  view: AnalystView | null;
}

/** Verteilung der Analystenmeinungen. Die Liste darunter nennt jede Zahl als Text. */
export function AnalystSplit({ view }: Props) {
  const total = view ? ANALYST_STEPS.reduce((sum, step) => sum + view[step.key], 0) : 0;
  if (view === null || total === 0) {
    return (
      <div className="block">
        <h3>Was Analysten meinen</h3>
        <p>Zu diesem Wert gibt es keine Analystenmeinungen.</p>
      </div>
    );
  }
  return (
    <div className="block">
      <h3>Was Analysten meinen</h3>
      <p>
        {total === 1 ? "Eine Meinung" : `${total} Meinungen`}, {consensusLabel(view.consensus)}.
      </p>
      <div className="split" aria-hidden="true">
        {ANALYST_STEPS.filter((step) => view[step.key] > 0).map((step) => (
          <span
            key={step.key}
            className={`split__part split__part--${step.key}`}
            style={{ flexGrow: view[step.key] }}
          />
        ))}
      </div>
      <ul className="split-legend">
        {ANALYST_STEPS.map((step) => (
          <li key={step.key}>
            <span className={`swatch split__part--${step.key}`} aria-hidden="true" />
            {step.label}
            <b>{view[step.key]}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}
