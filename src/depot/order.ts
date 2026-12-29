import type { DepotTransaction } from "./types.ts";

/** Kleinere Bestände gelten als geschlossen. */
export const SHARE_EPSILON = 1e-6;

/** Ausbuchung und Gutschrift einer Tilgung liegen höchstens so viele Tage auseinander. */
export const MATURITY_WINDOW_DAYS = 10;

const DAY_MS = 86_400_000;

const KIND_ORDER: Record<DepotTransaction["kind"], number> = {
  receipt: 0,
  buy: 1,
  split: 2,
  sell: 3,
  removal: 4,
  income: 5,
};

/** Bei gleichem Zeitpunkt kommen Zugänge vor Abgängen, damit kein Bestand kurz negativ wird. */
function kindRank({ kind, shares }: Sortable): number {
  // Ein stornierter Kauf hat negative Stücke und gehört hinter den Kauf selbst.
  return kind === "buy" && shares < 0 ? KIND_ORDER.sell : KIND_ORDER[kind];
}

type Sortable = Pick<DepotTransaction, "id" | "datetime" | "kind" | "shares">;

export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Feste Reihenfolge, unabhängig von der Reihenfolge der Zeilen in der Datei. */
export function compareTransactions(a: Sortable, b: Sortable): number {
  return (
    compareText(a.datetime, b.datetime) ||
    kindRank(a) - kindRank(b) ||
    compareText(a.id, b.id)
  );
}

/** Abstand zweier Kalendertage in Tagen, immer positiv. NaN bei unlesbarem Datum. */
export function daysBetween(a: string, b: string): number {
  return Math.abs(Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / DAY_MS;
}
