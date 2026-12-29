import type { StockScore } from "../../shared/types.ts";
import { formatNumber } from "../lib/format.ts";
import { ScoreParts } from "./ScoreParts.tsx";

interface Props {
  stock: StockScore;
}

/** Punkte wie auf einer Rechnung: vier Posten, Abzug, unten doppelt unterstrichen die Summe. */
export function ScoreTable({ stock }: Props) {
  return (
    <div className="block">
      <h3>So kommen die Punkte zustande</h3>
      <ScoreParts parts={stock.parts} />
      <dl className="sum">
        {stock.riskPenalty !== 0 && (
          <div>
            <dt>Abzug für das Risiko</dt>
            <dd>{formatNumber(-Math.abs(stock.riskPenalty), 0)}</dd>
          </div>
        )}
        <div className="sum__total">
          <dt>Gesamt</dt>
          <dd>{formatNumber(stock.total, 0)}</dd>
        </div>
      </dl>
    </div>
  );
}
