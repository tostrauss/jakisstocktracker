import type { ManualPrice, ValuedHolding } from "../depot/types.ts";
import { formatEuro, formatPercent } from "../lib/format.ts";
import { Delta } from "./Delta.tsx";
import { Icon } from "./Icon.tsx";
import { PositionDetails } from "./PositionDetails.tsx";

interface Props {
  holding: ValuedHolding;
  manualPrice: ManualPrice | null;
  onSetPrice: (priceEur: number) => boolean;
  onClearPrice: () => boolean;
}

export function Position({ holding, manualPrice, onSetPrice, onClearPrice }: Props) {
  return (
    <li>
      <details className="fold">
        <summary className="position">
          <span className="position__name">{holding.name}</span>
          <span className="position__value">{formatEuro(holding.valueEur)}</span>
          <span className="position__weight">
            {formatPercent(holding.weightPct)} vom Depot
            {holding.priceSuspicious && (
              <span className="position__flag">
                <Icon name="warning" size={16} /> Kurs prüfen
              </span>
            )}
          </span>
          <span className="position__gain">
            {holding.gainPct === null ? (
              "ohne Kurs"
            ) : (
              <Delta
                value={holding.gainPct}
                text={formatPercent(holding.gainPct, { signed: true })}
              />
            )}
          </span>
          <Icon name="chevron" />
        </summary>
        <PositionDetails
          holding={holding}
          manualPrice={manualPrice}
          onSetPrice={onSetPrice}
          onClearPrice={onClearPrice}
        />
      </details>
    </li>
  );
}
