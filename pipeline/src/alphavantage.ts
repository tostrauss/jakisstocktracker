import type { Instrument } from "../../shared/types.ts";
import { isIsoDay } from "./dates.ts";
import { CallBudgetError, type HttpClient, type RateLimiter } from "./http.ts";

export interface EurQuote {
  priceEur: number;
  changePct: number | null;
  asOf: string;
}

/** Alpha Vantage meldet Limits mit Status 200 und einem Text. Der Text enthält teils den Schlüssel. */
export class AlphaVantageLimitError extends Error {
  constructor() {
    super("Alpha Vantage liefert heute keine weiteren Kurse (Tageslimit oder ungültiger Schlüssel).");
    this.name = "AlphaVantageLimitError";
  }
}

export function parseGlobalQuote(raw: unknown): EurQuote | null {
  if (typeof raw !== "object" || raw === null) return null;
  const root = raw as Record<string, unknown>;
  if ("Note" in root || "Information" in root) throw new AlphaVantageLimitError();
  const quote = root["Global Quote"];
  if (typeof quote !== "object" || quote === null) return null;
  const row = quote as Record<string, unknown>;
  const price = Number(row["05. price"]);
  const day = row["07. latest trading day"];
  const previous = Number(row["08. previous close"]);
  if (!Number.isFinite(price) || price <= 0 || !isIsoDay(day)) return null;
  const changePct = Number.isFinite(previous) && previous > 0 ? (price / previous - 1) * 100 : null;
  return { priceEur: price, changePct, asOf: day };
}

export interface AlphaVantageResult {
  quotes: Map<string, EurQuote>;
  /** Einträge ohne Kurs, in der Reihenfolge der Konfiguration. */
  missing: Instrument[];
  /** true, wenn der Anbieter wegen eines Limits abgebrochen hat. */
  stopped: boolean;
}

export async function fetchAlphaVantageQuote(
  http: HttpClient,
  key: string,
  symbol: string,
  limiter?: RateLimiter,
): Promise<EurQuote | null> {
  const query = new URLSearchParams({ function: "GLOBAL_QUOTE", symbol, apikey: key });
  const raw = await http.json(`https://www.alphavantage.co/query?${query.toString()}`, {
    retries: 1,
    ...(limiter ? { limiter } : {}),
  });
  return parseGlobalQuote(raw);
}

/** Fragt einen Kurs nach dem anderen ab und hört beim ersten Limit-Hinweis auf. */
export async function fetchAlphaVantageQuotes(
  http: HttpClient,
  key: string,
  instruments: readonly Instrument[],
  limiter: RateLimiter,
): Promise<AlphaVantageResult> {
  const quotes = new Map<string, EurQuote>();
  let stopped = false;
  for (const instrument of instruments) {
    if (stopped) break;
    try {
      const quote = await fetchAlphaVantageQuote(http, key, instrument.symbol, limiter);
      if (quote) quotes.set(instrument.isin, quote);
    } catch (error) {
      if (error instanceof AlphaVantageLimitError || error instanceof CallBudgetError) stopped = true;
    }
  }
  return { quotes, missing: instruments.filter((i) => !quotes.has(i.isin)), stopped };
}
