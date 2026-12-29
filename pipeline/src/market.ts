import type { AnalystView, Instrument, UniverseStock } from "../../shared/types.ts";
import { FinnhubAuthError, type FinnhubClient, type Metrics, type UsdQuote } from "./finnhub.ts";

const WORKERS = 6;
/** So viele Fehlschläge in Folge gelten als Ausfall des Anbieters. */
const MAX_FAILURES_IN_A_ROW = 20;
const BENCHMARK_SYMBOL = "SPY";

export interface MarketNumbers {
  quote: UsdQuote | null;
  metrics: Metrics | null;
  analyst: AnalystView | null;
}

export interface MarketData {
  /** Schlüssel ist die ISIN. */
  stocks: Map<string, MarketNumbers>;
  instruments: Map<string, UsdQuote>;
  benchmark: UsdQuote | null;
  /** Fehlgeschlagene Abrufe je Art. Leere Antworten zählen nicht. */
  failed: { quotes: number; metrics: number; analysts: number };
}

export async function mapPool<T, R>(
  items: readonly T[],
  workers: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const work = async (): Promise<void> => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await task(items[index] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(workers, items.length) }, work));
  return results;
}

/** Holt Kurs, Kennzahlen und Analystenmeinungen. Einzelne Lücken sind erlaubt, ein Ausfall nicht. */
export async function loadMarketData(
  finnhub: FinnhubClient,
  universe: readonly UniverseStock[],
  instruments: readonly Instrument[],
): Promise<MarketData> {
  const failed = { quotes: 0, metrics: 0, analysts: 0 };
  let inARow = 0;
  const attempt = async <T>(kind: keyof typeof failed, call: () => Promise<T | null>): Promise<T | null> => {
    try {
      const result = await call();
      inARow = 0;
      return result;
    } catch (error) {
      if (error instanceof FinnhubAuthError) throw error;
      failed[kind] += 1;
      inARow += 1;
      if (inARow >= MAX_FAILURES_IN_A_ROW) {
        throw new Error("Finnhub ist gerade nicht erreichbar. Der Lauf wird abgebrochen.");
      }
      return null;
    }
  };

  // Zuerst allein, damit ein falscher Schlüssel sofort auffällt.
  const benchmark = await attempt("quotes", () => finnhub.quote(BENCHMARK_SYMBOL));

  const rows = await mapPool(universe, WORKERS, async (stock): Promise<[string, MarketNumbers]> => {
    const quote = await attempt("quotes", () => finnhub.quote(stock.symbol));
    const metrics = await attempt("metrics", () => finnhub.metrics(stock.symbol));
    const analyst = await attempt("analysts", () => finnhub.analysts(stock.symbol));
    return [stock.isin, { quote, metrics, analyst }];
  });

  const instrumentQuotes = new Map<string, UsdQuote>();
  for (const instrument of instruments.filter((i) => i.provider === "finnhub")) {
    const quote = await attempt("quotes", () => finnhub.quote(instrument.symbol));
    if (quote) instrumentQuotes.set(instrument.isin, quote);
  }
  return { stocks: new Map(rows), instruments: instrumentQuotes, benchmark, failed };
}
