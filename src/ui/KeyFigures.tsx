import type { DailyPick } from "../../shared/types.ts";
import { formatNumber, formatPercent } from "../lib/format.ts";
import { Delta } from "./Delta.tsx";

interface Props {
  metrics: DailyPick["metrics"];
}

export function KeyFigures({ metrics }: Props) {
  const change = (value: number | null) =>
    value === null ? null : <Delta value={value} text={formatPercent(value, { signed: true })} />;

  const rows = [
    { label: "Kurs in 13 Wochen", value: change(metrics.return13WeekPct) },
    { label: "Kurs in 52 Wochen", value: change(metrics.return52WeekPct) },
    {
      label: "Kurs-Gewinn-Verhältnis",
      value: metrics.peRatio === null ? null : formatNumber(metrics.peRatio, 1),
    },
    {
      label: "Dividende pro Jahr",
      value: metrics.dividendYieldPct === null ? null : formatPercent(metrics.dividendYieldPct),
    },
    {
      label: "Börsenwert",
      value:
        metrics.marketCapEurBn === null
          ? null
          : `${formatNumber(metrics.marketCapEurBn, metrics.marketCapEurBn < 10 ? 1 : 0)}\u00a0Mrd.\u00a0€`,
    },
    {
      label: "Schwankung (Markt = 1)",
      value: metrics.beta === null ? null : formatNumber(metrics.beta, 2, 2),
    },
  ].filter((row) => row.value !== null);

  if (rows.length === 0) return null;
  return (
    <div className="block">
      <h3>Kennzahlen</h3>
      <dl className="ledger">
        {rows.map((row) => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
