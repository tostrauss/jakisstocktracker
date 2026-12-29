import type { DailyPick } from "../../shared/types.ts";
import { formatDay } from "../lib/dates.ts";
import { formatNumber, formatPrice } from "../lib/format.ts";
import { RISK_TEXT } from "../lib/labels.ts";
import { SignalBars } from "./SignalBars.tsx";

interface Props {
  pick: DailyPick;
}

/** Die vier Eckdaten, die man auf einen Blick braucht. */
export function PickFacts({ pick }: Props) {
  return (
    <dl className="facts">
      <div>
        <dt>Kurs</dt>
        <dd>{formatPrice(pick.priceEur)}</dd>
        <dd className="meta">vom {formatDay(pick.priceAsOf)}</dd>
      </div>
      <div>
        <dt>Signal</dt>
        <dd>
          <SignalBars signal={pick.signal} />
          {pick.signal}
        </dd>
      </div>
      <div>
        <dt>Punkte</dt>
        <dd>
          {formatNumber(pick.total, 0)} <small>von 100</small>
        </dd>
      </div>
      <div>
        <dt>Risiko</dt>
        <dd>{pick.risk}</dd>
        <dd className="meta">{RISK_TEXT[pick.risk]}</dd>
      </div>
    </dl>
  );
}
