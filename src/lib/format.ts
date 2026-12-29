/** Zahlen und Beträge in österreichischer Schreibweise. */

const LOCALE = "de-AT";

// de-AT liefert als Tausendertrennung je nach ICU-Version ein schmales Leerzeichen oder
// einen Punkt und stellt das Euro-Zeichen voran. Fest verdrahtet ist es überall gleich.
function group(value: number, minDigits: number, maxDigits: number): string {
  const parts = new Intl.NumberFormat(LOCALE, {
    minimumFractionDigits: minDigits,
    maximumFractionDigits: maxDigits,
  }).formatToParts(Math.abs(value));
  return parts.map((part) => (part.type === "group" ? "." : part.value)).join("");
}

function isShownAsZero(text: string): boolean {
  return !/[1-9]/.test(text);
}

function withSign(value: number, text: string, showPlus: boolean): string {
  if (isShownAsZero(text)) return text;
  if (value < 0) return `\u2212${text}`;
  return showPlus ? `+${text}` : text;
}

export function formatNumber(value: number, maxDigits = 2, minDigits = 0): string {
  return withSign(value, group(value, Math.min(minDigits, maxDigits), maxDigits), false);
}

export function formatEuro(value: number, options: { signed?: boolean; digits?: number } = {}): string {
  const digits = options.digits ?? 2;
  return `${withSign(value, group(value, digits, digits), options.signed ?? false)}\u00a0€`;
}

/** Bleibt nach dem Runden auf Cent etwas übrig? */
export function isVisibleAmount(value: number): boolean {
  return Math.abs(value) >= 0.005;
}

/** Kurse unter einem Euro brauchen mehr Nachkommastellen. */
export function formatPrice(value: number): string {
  const digits = Math.abs(value) >= 1 || value === 0 ? 2 : Math.abs(value) >= 0.01 ? 4 : 6;
  return formatEuro(value, { digits });
}

export function formatPercent(
  value: number,
  options: { signed?: boolean; digits?: number } = {},
): string {
  const digits = options.digits ?? 1;
  return `${withSign(value, group(value, digits, digits), options.signed ?? false)}\u00a0%`;
}

export function formatPoints(value: number): string {
  return `${withSign(value, group(value, 1, 1), true)}\u00a0Pp.`;
}

export function formatShares(value: number): string {
  return formatNumber(value, 6);
}

/**
 * Liest Beträge, wie man sie am Handy eintippt: "1.234,56", "12,5", "12.5" oder "1 234".
 * Ein einzelner Punkt vor genau drei Ziffern gilt als Tausenderpunkt.
 */
export function parseEuroInput(input: string): number | null {
  const text = input.replace(/[\s\u00a0\u202f€']/g, "").replace(/EUR/i, "");
  if (!/^\d[\d.,]*$/.test(text)) return null;
  let normalized: string;
  if (text.includes(",")) {
    if (text.split(",").length > 2) return null;
    const [whole = "", fraction = ""] = text.split(",");
    if (fraction.includes(".")) return null;
    if (whole.includes(".") && !/^\d{1,3}(\.\d{3})+$/.test(whole)) return null;
    normalized = `${whole.replaceAll(".", "")}.${fraction}`;
  } else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(text)) {
    normalized = text.replaceAll(".", "");
  } else if (text.split(".").length <= 2) {
    normalized = text;
  } else {
    return null;
  }
  const value = Number(normalized);
  return Number.isFinite(value) && value > 0 && value < 1e9 ? value : null;
}
