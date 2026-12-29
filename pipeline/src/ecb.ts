import { XMLParser } from "fast-xml-parser";
import { daysBetween, germanDate, isIsoDay } from "./dates.ts";
import type { HttpClient } from "./http.ts";

export interface FxRate {
  usdPerEur: number;
  asOf: string;
}

export const ECB_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
const MAX_FALLBACK_AGE_DAYS = 7;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  parseAttributeValue: false,
  processEntities: false,
  isArray: (name) => name === "Cube",
});

interface CubeNode {
  time?: unknown;
  currency?: unknown;
  rate?: unknown;
  Cube?: CubeNode[];
}

/** Liest den Dollarkurs aus der Tagesdatei der EZB. */
export function parseEcbXml(xml: string): FxRate | null {
  let root: { "gesmes:Envelope"?: { Cube?: CubeNode[] } };
  try {
    root = parser.parse(xml) as typeof root;
  } catch {
    return null;
  }
  for (const day of root["gesmes:Envelope"]?.Cube?.flatMap((c) => c.Cube ?? []) ?? []) {
    const rate = Number(day.Cube?.find((c) => c.currency === "USD")?.rate);
    if (isIsoDay(day.time) && isPlausibleRate(rate)) return { usdPerEur: rate, asOf: day.time };
  }
  return null;
}

/** Schützt vor Tausch der Richtung oder kaputten Zahlen. */
export function isPlausibleRate(rate: unknown): rate is number {
  return typeof rate === "number" && Number.isFinite(rate) && rate > 0.5 && rate < 2.5;
}

/** Holt den Kurs, nimmt sonst den letzten bekannten (höchstens 7 Tage alt) oder bricht ab. */
export async function loadFxRate(
  http: HttpClient,
  lastKnown: FxRate | null,
  today: string,
): Promise<{ fx: FxRate; warnings: string[] }> {
  let fx: FxRate | null = null;
  try {
    fx = parseEcbXml(await http.text(ECB_URL, { headers: { Accept: "application/xml, text/xml" } }));
  } catch {
    fx = null;
  }
  const isUsable = (rate: FxRate | null): rate is FxRate => {
    if (rate === null || !isPlausibleRate(rate.usdPerEur)) return false;
    const age = daysBetween(rate.asOf, today);
    return age >= 0 && age <= MAX_FALLBACK_AGE_DAYS;
  };
  if (isUsable(fx)) return { fx, warnings: [] };
  if (isUsable(lastKnown)) {
    return {
      fx: lastKnown,
      warnings: [`Der Wechselkurs der EZB fehlt heute. Es gilt der Kurs vom ${germanDate(lastKnown.asOf)}.`],
    };
  }
  throw new Error(
    "Der Wechselkurs der EZB fehlt und es gibt keinen Kurs aus den letzten 7 Tagen. Ohne ihn wären die Europreise falsch.",
  );
}
