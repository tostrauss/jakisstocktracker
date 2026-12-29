import type { DepotSnapshot } from "../depot/types.ts";
import { formatEuro, formatPercent } from "../lib/format.ts";
import { Meter } from "./Meter.tsx";

interface Props {
  allocation: DepotSnapshot["allocation"];
}

/** Balken auf gemeinsamer Grundlinie: so lassen sich Anteile genauer vergleichen als im Kreis. */
export function AllocationChart({ allocation }: Props) {
  if (allocation.length === 0) return null;
  return (
    <section className="section" aria-labelledby="allocation-title">
      <h2 id="allocation-title">Aufteilung</h2>
      <ul className="parts">
        {allocation.map((entry) => (
          <li key={entry.assetClass}>
            <p className="parts__head">
              <span className="parts__label">{entry.label}</span>
              <span className="parts__weight">{formatEuro(entry.valueEur, { digits: 0 })}</span>
              <span className="parts__value">{formatPercent(entry.pct, { digits: 0 })}</span>
            </p>
            <Meter value={entry.pct} />
          </li>
        ))}
      </ul>
    </section>
  );
}
