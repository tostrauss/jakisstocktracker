import { formatDay } from "../lib/dates.ts";
import { formatPercent, formatPoints } from "../lib/format.ts";
import { directionOf } from "../lib/labels.ts";
import type { TrackRow } from "../lib/trackRecord.ts";
import { Delta } from "./Delta.tsx";

interface Props {
  rows: TrackRow[];
}

/**
 * Balken um eine Nulllinie: links schlechter, rechts besser als der S&P 500.
 * Alle Zeilen teilen sich denselben Maßstab, jede Zahl steht daneben als Text.
 */
export function TrackRows({ rows }: Props) {
  const scale = Math.max(5, ...rows.map((row) => Math.abs(row.diffPp ?? 0)));
  return (
    <ol className="track">
      {rows.map((row) => (
        <li key={row.key}>
          <p className="track__name">
            {row.name}
            <small>
              {formatDay(row.date)}, Signal {row.signal}
            </small>
          </p>
          <p className="track__diff">
            {row.diffPp === null ? (
              <span className="meta">kein Vergleich</span>
            ) : (
              <Delta value={row.diffPp} text={formatPoints(row.diffPp)} />
            )}
          </p>
          <span className="diverge" aria-hidden="true">
            {row.diffPp !== null && (
              <span
                className={`diverge__bar diverge__bar--${directionOf(row.diffPp)}`}
                style={{ width: `${(Math.abs(row.diffPp) / scale) * 50}%` }}
              />
            )}
          </span>
          <p className="meta track__detail">
            {row.changePct === null
              ? "Kein aktueller Kurs"
              : `Aktie ${formatPercent(row.changePct, { signed: true })}`}
            {row.benchmarkPct !== null &&
              `, S&P 500 ${formatPercent(row.benchmarkPct, { signed: true })}`}
          </p>
        </li>
      ))}
    </ol>
  );
}
