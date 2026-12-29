import type { PickHistoryEntry, Signal } from "../../shared/types.ts";

/** Ab so vielen ausgewerteten Tagesaktien sagt eine Trefferquote überhaupt etwas aus. */
export const MIN_PICKS_FOR_HIT_RATE = 10;

export interface TrackRow {
  key: string;
  date: string;
  name: string;
  signal: Signal;
  /** Veränderung seit der Auswahl in Prozent. */
  changePct: number | null;
  benchmarkPct: number | null;
  /** Abstand zum S&P 500 in Prozentpunkten. */
  diffPp: number | null;
}

export interface TrackRecord {
  rows: TrackRow[];
  /** Zahl der Zeilen, für die es beide Kurse gibt. */
  evaluated: number;
  ahead: number;
  averageDiffPp: number | null;
  /** Anteil vor dem S&P 500 in Prozent, erst ab MIN_PICKS_FOR_HIT_RATE. */
  hitRatePct: number | null;
}

function change(from: number | null, to: number | null): number | null {
  if (from === null || to === null || from <= 0) return null;
  return (to / from - 1) * 100;
}

/** Bilanz aller früheren Tagesaktien, die heutige zählt noch nicht. */
export function buildTrackRecord(history: PickHistoryEntry[], reportDate: string): TrackRecord {
  const rows = history
    .filter((entry) => entry.date < reportDate)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .map((entry): TrackRow => {
      const changePct = change(entry.priceEurAtPick, entry.latestPriceEur);
      const benchmarkPct = change(entry.benchmarkEurAtPick, entry.latestBenchmarkEur);
      return {
        key: `${entry.date}-${entry.isin}`,
        date: entry.date,
        name: entry.name,
        signal: entry.signal,
        changePct,
        benchmarkPct,
        diffPp: changePct === null || benchmarkPct === null ? null : changePct - benchmarkPct,
      };
    });

  const diffs = rows.flatMap((row) => (row.diffPp === null ? [] : [row.diffPp]));
  const ahead = diffs.filter((diff) => diff > 0).length;
  return {
    rows,
    evaluated: diffs.length,
    ahead,
    averageDiffPp:
      diffs.length === 0 ? null : diffs.reduce((sum, diff) => sum + diff, 0) / diffs.length,
    hitRatePct: diffs.length >= MIN_PICKS_FOR_HIT_RATE ? (ahead / diffs.length) * 100 : null,
  };
}
