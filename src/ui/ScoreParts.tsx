import type { ScorePart } from "../../shared/types.ts";
import { formatNumber, formatPercent } from "../lib/format.ts";
import { weightPct } from "../lib/labels.ts";
import { Meter } from "./Meter.tsx";

interface Props {
  parts: ScorePart[];
}

export function ScoreParts({ parts }: Props) {
  return (
    <ul className="parts">
      {parts.map((part) => (
        <li key={part.key}>
          <p className="parts__head">
            <span className="parts__label">{part.label}</span>
            {part.value !== null && (
              <span className="parts__weight">
                zählt {formatPercent(weightPct(part, parts), { digits: 0 })}
              </span>
            )}
            <span className="parts__value">
              {part.value === null ? "keine Daten" : formatNumber(part.value, 0)}
            </span>
          </p>
          {part.value !== null && <Meter value={part.value} />}
          <p className="meta">
            {part.explanation}
            {part.value === null && " Die anderen Teile zählen dafür mehr."}
          </p>
        </li>
      ))}
    </ul>
  );
}
