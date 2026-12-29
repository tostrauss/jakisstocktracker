import type { Holding } from "../depot/types.ts";
import { formatDay } from "../lib/dates.ts";
import { formatEuro } from "../lib/format.ts";
import { Delta } from "./Delta.tsx";

interface Props {
  holdings: Holding[];
}

export function ClosedPositions({ holdings }: Props) {
  if (holdings.length === 0) return null;
  return (
    <section className="section" aria-labelledby="closed-title">
      <h2 id="closed-title">Verkauft oder abgelaufen</h2>
      <dl className="ledger">
        {holdings.map((holding) => {
          const result = holding.realizedEur + holding.incomeEur;
          return (
            <div key={holding.symbol}>
              <dt>
                {holding.name}
                {holding.lastActivityDate !== "" && (
                  <small>beendet am {formatDay(holding.lastActivityDate)}</small>
                )}
              </dt>
              <dd>
                <Delta value={result} text={formatEuro(result, { signed: true })} />
              </dd>
            </div>
          );
        })}
      </dl>
      <p className="meta">Ergebnis nach Gebühren, samt Dividenden und Zinsen.</p>
    </section>
  );
}
