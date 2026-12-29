import type { AnalystView, Group, RiskLevel, ScorePart, Signal } from "../../shared/types.ts";
import type { PriceOrigin, Rating, ValuedHolding } from "../depot/types.ts";
import { formatDay } from "./dates.ts";

export type Direction = "up" | "flat" | "down";

export const GROUP_LABEL: Record<Group, string> = {
  core: "Großer Konzern",
  tech: "Tech und Wachstum",
  dividend: "Dividende",
  small: "Kleiner Wert",
};

export const RISK_TEXT: Record<RiskLevel, string> = {
  niedrig: "Der Kurs schwankt meist weniger als bei anderen Aktien der Liste.",
  mittel: "Der Kurs kann spürbar schwanken.",
  hoch: "Der Kurs kann stark und schnell fallen.",
};

export const SIGNAL_LEVEL: Record<Signal, number> = { schwach: 1, mittel: 2, stark: 3 };

export const RATING_LABEL: Record<Rating, string> = {
  gut: "Gut",
  okay: "Okay",
  achtung: "Achtung",
  "keine-daten": "Keine Daten",
};

/** Dieselben Stufen wie im Text, den die Pipeline zur Marktstimmung schreibt. */
export function moodOf(score: number): { direction: Direction; label: string } {
  if (score >= 25) return { direction: "up", label: "gut" };
  if (score >= 8) return { direction: "up", label: "eher gut" };
  if (score > -8) return { direction: "flat", label: "gemischt" };
  if (score > -25) return { direction: "down", label: "eher schlecht" };
  return { direction: "down", label: "schlecht" };
}

export function toneOf(sentiment: number): { direction: Direction; label: string } {
  if (sentiment >= 15) return { direction: "up", label: "positiv" };
  if (sentiment <= -15) return { direction: "down", label: "negativ" };
  return { direction: "flat", label: "neutral" };
}

export function directionOf(value: number): Direction {
  // Gleiche Rundung wie in der Anzeige, sonst zeigt "0,0 %" einen Pfeil.
  const rounded = Math.round(value * 10);
  return rounded > 0 ? "up" : rounded < 0 ? "down" : "flat";
}

export const ANALYST_STEPS: {
  key: keyof Pick<AnalystView, "strongBuy" | "buy" | "hold" | "sell" | "strongSell">;
  label: string;
}[] = [
  { key: "strongBuy", label: "sehr positiv" },
  { key: "buy", label: "positiv" },
  { key: "hold", label: "neutral" },
  { key: "sell", label: "negativ" },
  { key: "strongSell", label: "sehr negativ" },
];

export function consensusLabel(consensus: number): string {
  if (consensus >= 60) return "überwiegend sehr positiv";
  if (consensus >= 25) return "überwiegend positiv";
  if (consensus > -25) return "gemischt";
  if (consensus > -60) return "überwiegend negativ";
  return "überwiegend sehr negativ";
}

/** Gewichte als Prozent, egal ob sie als 0.3 oder als 30 geliefert werden. */
export function weightPct(part: ScorePart, all: ScorePart[]): number {
  const sum = all.reduce((total, entry) => total + entry.weight, 0);
  return sum > 0 ? (part.weight / sum) * 100 : 0;
}

export function priceOriginText(
  holding: Pick<ValuedHolding, "priceOrigin" | "priceAsOf">,
): string {
  const day = holding.priceAsOf ? formatDay(holding.priceAsOf) : null;
  const text: Record<PriceOrigin, string> = {
    aktuell: day ? `Kurs vom ${day}` : "Aktueller Kurs",
    manuell: day ? `Von dir eingetragen am ${day}` : "Von dir eingetragen",
    "letzter-handel": day ? `Preis deiner letzten Buchung vom ${day}` : "Preis deiner letzten Buchung",
    keiner: "Kein Kurs bekannt",
  };
  return text[holding.priceOrigin];
}
