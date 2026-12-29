/** Zahlen und Daten in österreichischer Schreibweise: 1.234,56 € und 03.02.2026. */

// Das Gebietsschema de-AT trennt Tausender mit einem Leerzeichen, de-DE mit dem gewünschten Punkt.
const LOCALE = "de-DE";
const NBSP = "\u00a0";

/** Verhindert die Ausgabe von "-0,00", wenn ein winziger negativer Wert auf null gerundet wird. */
function withoutNegativeZero(value: number, digits: number): number {
  return Math.abs(value) < 0.5 / 10 ** digits ? 0 : value;
}

export function formatNumber(value: number, digits = 2): string {
  return new Intl.NumberFormat(LOCALE, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(withoutNegativeZero(value, digits));
}

export function formatEuro(value: number): string {
  return `${formatNumber(value, 2)}${NBSP}€`;
}

export function formatPercent(value: number, digits = 1): string {
  return `${formatNumber(value, digits)}${NBSP}%`;
}

/** Macht aus YYYY-MM-DD die Form TT.MM.JJJJ, ohne Umweg über Zeitzonen. */
export function formatDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : isoDate;
}

/** Verbindet Einträge zu "A, B und C". */
export function joinWords(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} und ${words[words.length - 1]}`;
}

/** Wählt Einzahl oder Mehrzahl und stellt die Zahl davor: "1 Order", "3 Orders". */
export function countLabel(count: number, singular: string, plural: string): string {
  return `${formatNumber(count, 0)} ${count === 1 ? singular : plural}`;
}
