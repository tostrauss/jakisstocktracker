import { MAX_PRICE_AGE_DAYS } from "../depot/freshness.ts";
import type { DepotSnapshot, DepotTransaction } from "../depot/types.ts";
import { formatDay } from "../lib/dates.ts";
import { formatEuro, formatPercent, isVisibleAmount } from "../lib/format.ts";
import { Delta } from "./Delta.tsx";

interface Props {
  snapshot: DepotSnapshot;
  transactions: DepotTransaction[];
  hasQuotes: boolean;
}

export function DepotTotals({ snapshot, transactions, hasQuotes }: Props) {
  const lastBooking = transactions.reduce((last, tx) => (tx.date > last ? tx.date : last), "");
  const gain = formatEuro(snapshot.totalGainEur, { signed: true });
  const gainPct =
    snapshot.totalGainPct === null
      ? ""
      : ` (${formatPercent(snapshot.totalGainPct, { signed: true })})`;

  return (
    <section className="totals" aria-label="Summen">
      <p className="totals__value">{formatEuro(snapshot.totalValueEur)}</p>
      <p className="totals__gain">
        <Delta value={snapshot.totalGainEur} text={gain + gainPct} /> gegenüber deinen Kaufkosten
      </p>
      <dl className="ledger">
        <div>
          <dt>Kaufkosten der offenen Positionen</dt>
          <dd>{formatEuro(snapshot.totalCostEur)}</dd>
        </div>
        {isVisibleAmount(snapshot.totalRealizedEur) && (
          <div>
            <dt>
              Bereits realisiert
              <small>aus Verkäufen und Rückzahlungen</small>
            </dt>
            <dd>
              <Delta
                value={snapshot.totalRealizedEur}
                text={formatEuro(snapshot.totalRealizedEur, { signed: true })}
              />
            </dd>
          </div>
        )}
        <div>
          <dt>Bezahlte Gebühren, gesamt</dt>
          <dd>{formatEuro(snapshot.totalFeesEur)}</dd>
        </div>
        <div>
          <dt>Dividenden und Zinsen, gesamt</dt>
          <dd>{formatEuro(snapshot.totalIncomeEur)}</dd>
        </div>
      </dl>
      <p className="meta">
        {lastBooking !== "" && `Letzte Buchung im Export: ${formatDay(lastBooking)}. `}
        {hasQuotes
          ? `Für ${formatPercent(snapshot.pricedPct, { digits: 0 })} des Werts ist der Kurs höchstens ${MAX_PRICE_AGE_DAYS} Tage alt, der Rest rechnet mit älteren Preisen.`
          : "Aktuelle Kurse fehlen gerade. Gerechnet wird mit dem Preis deiner letzten Buchung oder mit deinen eigenen Kursen."}
      </p>
    </section>
  );
}
