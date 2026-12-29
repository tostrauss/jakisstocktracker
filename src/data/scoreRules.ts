import type { ScorePart, Signal } from "../../shared/types.ts";
import { NO_REPEAT_DAYS, signalFor } from "../../pipeline/src/pick.ts";
import { MAX_RISK_PENALTY, WEIGHTS } from "../../pipeline/src/score.ts";

/**
 * Die Regeln kommen direkt aus der Pipeline, damit die Erklärung in der App
 * nie etwas anderes behauptet, als wirklich gerechnet wird.
 */

export interface PartRule {
  key: ScorePart["key"];
  label: string;
  weightPct: number;
  text: string;
}

const PART_TEXT: Record<ScorePart["key"], { label: string; text: string }> = {
  news: {
    label: "Nachrichten",
    text: "Wie positiv oder negativ die Schlagzeilen zur Firma sind.",
  },
  analysts: {
    label: "Analysten",
    text: "Wie Fachleute von Banken die Aktie einschätzen.",
  },
  trend: {
    label: "Kurstrend",
    text: "Wie sich der Kurs in den letzten Wochen und Monaten entwickelt hat.",
  },
  fundamentals: {
    label: "Firmenzahlen",
    text: "Wie die Firma nach Gewinn, Umsatz und Bewertung dasteht.",
  },
};

export const PART_RULES: PartRule[] = (Object.keys(PART_TEXT) as ScorePart["key"][]).map((key) => ({
  key,
  ...PART_TEXT[key],
  weightPct: WEIGHTS[key],
}));

/** Kleinste Punktzahl, ab der es dieses Signal gibt. */
export function lowestTotalFor(signal: Signal): number {
  return Array.from({ length: 101 }, (_, total) => total).findIndex(
    (total) => signalFor(total) === signal,
  );
}

export { MAX_RISK_PENALTY, NO_REPEAT_DAYS };
