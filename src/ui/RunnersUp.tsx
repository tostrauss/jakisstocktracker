import type { StockScore } from "../../shared/types.ts";
import { formatNumber } from "../lib/format.ts";
import { Icon } from "./Icon.tsx";
import { ScoreParts } from "./ScoreParts.tsx";

interface Props {
  stocks: StockScore[];
}

/** Plätze 2 bis 4, die Punkte lassen sich aufklappen. */
export function RunnersUp({ stocks }: Props) {
  return (
    <section className="section" aria-labelledby="runners-title">
      <h2 id="runners-title">Dahinter</h2>
      <ol className="runners" start={2}>
        {stocks.map((stock, index) => (
          <li key={stock.isin}>
            <details className="fold">
              <summary>
                <span className="runners__place">{index + 2}.</span>
                <span className="runners__name">
                  {stock.name}
                  <small>Risiko {stock.risk}</small>
                </span>
                <span className="runners__points">
                  {formatNumber(stock.total, 0)} <small>Punkte</small>
                </span>
                <Icon name="chevron" />
              </summary>
              <div className="fold__body">
                <p className="meta">
                  ISIN <span className="isin__value">{stock.isin}</span>
                </p>
                <ScoreParts parts={stock.parts} />
              </div>
            </details>
          </li>
        ))}
      </ol>
    </section>
  );
}
