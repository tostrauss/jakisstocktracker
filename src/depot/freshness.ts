import type { ValuedHolding } from "./types.ts";

/** Ältere Kurse werden weiter verwendet, zählen aber nicht mehr als aktuell. */
export const MAX_PRICE_AGE_DAYS = 14;

const DAY_MS = 86_400_000;

/** Hat die Position einen gelieferten oder selbst eingetragenen Kurs, der noch jung genug ist? */
export function hasCurrentPrice(
  { priceOrigin, priceAsOf }: Pick<ValuedHolding, "priceOrigin" | "priceAsOf">,
  today: string,
): boolean {
  if (priceAsOf === null || (priceOrigin !== "aktuell" && priceOrigin !== "manuell")) return false;
  const age = (Date.parse(today.slice(0, 10)) - Date.parse(priceAsOf.slice(0, 10))) / DAY_MS;
  return age <= MAX_PRICE_AGE_DAYS;
}
