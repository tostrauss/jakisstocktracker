import type { ManualPrice, ValuedHolding } from "../depot/types.ts";
import { Position } from "./Position.tsx";

interface Props {
  holdings: ValuedHolding[];
  manualPrices: Record<string, ManualPrice>;
  onSetPrice: (symbol: string, priceEur: number) => boolean;
  onClearPrice: (symbol: string) => boolean;
}

export function PositionList({ holdings, manualPrices, onSetPrice, onClearPrice }: Props) {
  return (
    <section className="section" aria-labelledby="positions-title">
      <h2 id="positions-title">Positionen</h2>
      {holdings.length === 0 ? (
        <p>Im Export steht keine offene Position.</p>
      ) : (
        <ul className="positions">
          {holdings.map((holding) => (
            <Position
              key={holding.symbol}
              holding={holding}
              manualPrice={manualPrices[holding.symbol] ?? null}
              onSetPrice={(price) => onSetPrice(holding.symbol, price)}
              onClearPrice={() => onClearPrice(holding.symbol)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
