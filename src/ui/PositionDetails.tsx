import type { ManualPrice, ValuedHolding } from "../depot/types.ts";
import { formatDay } from "../lib/dates.ts";
import { formatEuro, formatPercent, formatPrice, formatShares, isVisibleAmount } from "../lib/format.ts";
import { priceOriginText } from "../lib/labels.ts";
import { AnalystSplit } from "./AnalystSplit.tsx";
import { Delta } from "./Delta.tsx";
import { ManualPriceForm } from "./ManualPriceForm.tsx";

interface Props {
  holding: ValuedHolding;
  manualPrice: ManualPrice | null;
  onSetPrice: (priceEur: number) => boolean;
  onClearPrice: () => boolean;
}

export function PositionDetails({ holding, manualPrice, onSetPrice, onClearPrice }: Props) {
  const average = holding.shares > 0 ? holding.costEur / holding.shares : null;
  // Mit einem eigenen Kurs ist die Warnung erledigt, die Analysten bleiben trotzdem außen vor.
  const quoteRejected =
    holding.priceSuspicious || (holding.analyst === null && holding.quote?.analyst != null);
  return (
    <div className="fold__body">
      <dl className="ledger">
        <div>
          <dt>
            Kurs
            <small>{priceOriginText(holding)}</small>
          </dt>
          <dd>{holding.priceEur === null ? "unbekannt" : formatPrice(holding.priceEur)}</dd>
        </div>
        <div>
          <dt>Stück</dt>
          <dd>{formatShares(holding.shares)}</dd>
        </div>
        {average !== null && (
          <div>
            <dt>Kaufpreis im Schnitt</dt>
            <dd>{formatPrice(average)}</dd>
          </div>
        )}
        {holding.gainEur !== null && (
          <div>
            <dt>Gewinn oder Verlust</dt>
            <dd>
              <Delta value={holding.gainEur} text={formatEuro(holding.gainEur, { signed: true })} />
            </dd>
          </div>
        )}
        {isVisibleAmount(holding.realizedEur) && (
          <div>
            <dt>
              Bereits realisiert
              <small>aus Teilverkäufen, nach Gebühren</small>
            </dt>
            <dd>
              <Delta
                value={holding.realizedEur}
                text={formatEuro(holding.realizedEur, { signed: true })}
              />
            </dd>
          </div>
        )}
        <div>
          <dt>Bezahlte Gebühren</dt>
          <dd>{formatEuro(holding.feesEur)}</dd>
        </div>
        {holding.incomeEur !== 0 && (
          <div>
            <dt>Dividenden und Zinsen</dt>
            <dd>{formatEuro(holding.incomeEur)}</dd>
          </div>
        )}
        {holding.etf?.ter != null && (
          <div>
            <dt>Laufende Kosten pro Jahr</dt>
            <dd>{formatPercent(holding.etf.ter, { digits: 2 })}</dd>
          </div>
        )}
        {holding.firstBuy !== "" && (
          <div>
            <dt>Im Depot seit</dt>
            <dd>{formatDay(holding.firstBuy)}</dd>
          </div>
        )}
        <div>
          <dt>{holding.assetClass === "CRYPTO" ? "Kürzel" : "ISIN"}</dt>
          <dd className="isin__value">{holding.symbol}</dd>
        </div>
      </dl>

      {quoteRejected ? (
        <p>
          Der gelieferte Kurs passt nicht zum Preis deiner letzten Buchung. Er und die
          Analystenmeinungen dazu werden deshalb nicht verwendet.
          {holding.priceSuspicious &&
            " Schau in Trade Republic nach und trag den richtigen Kurs unten ein."}
        </p>
      ) : (
        holding.assetClass === "STOCK" && <AnalystSplit view={holding.analyst} />
      )}
      <ManualPriceForm
        manualPrice={manualPrice}
        isBond={holding.assetClass === "BOND"}
        onSave={onSetPrice}
        onClear={onClearPrice}
      />
    </div>
  );
}
