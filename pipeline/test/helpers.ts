import { readFileSync } from "node:fs";
import type { AnalystView, NewsItem, PickHistoryEntry, UniverseStock } from "../../shared/types.ts";
import { HttpClient, type FetchLike } from "../src/http.ts";
import { consensusOf, type Metrics, type UsdQuote } from "../src/finnhub.ts";
import type { StockData } from "../src/score.ts";

export const NOW = new Date("2026-12-29T06:17:00Z");
export const TODAY = "2026-12-29";

export function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
}

export const noSleep = async (): Promise<void> => {};

export function client(fetch: FetchLike, secrets: string[] = []): HttpClient {
  return new HttpClient({ fetch, sleep: noSleep, secrets });
}

export function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
}

export function stock(overrides: Partial<UniverseStock> = {}): UniverseStock {
  return {
    isin: "US0378331005",
    symbol: "AAPL",
    name: "Apple",
    groups: ["core"],
    sector: "Technologie",
    country: "USA",
    aliases: ["Apple"],
    ...overrides,
  };
}

export function metrics(overrides: Partial<Metrics> = {}): Metrics {
  return {
    marketCapM: 80_000,
    pe: 20,
    dividendYield: 1.5,
    beta: 1,
    high52: 120,
    low52: 90,
    return13Week: 5,
    return26Week: 8,
    return52Week: 12,
    vsSp500Week13: 2,
    roe: 20,
    netMargin: 15,
    revenueGrowth: 8,
    ...overrides,
  };
}

export const EMPTY_METRICS: Metrics = {
  marketCapM: null,
  pe: null,
  dividendYield: null,
  beta: null,
  high52: null,
  low52: null,
  return13Week: null,
  return26Week: null,
  return52Week: null,
  vsSp500Week13: null,
  roe: null,
  netMargin: null,
  revenueGrowth: null,
};

export function quote(overrides: Partial<UsdQuote> = {}): UsdQuote {
  return { priceUsd: 110, changePct: 0.5, previousCloseUsd: 109.45, asOf: "2026-12-28", ...overrides };
}

export function analysts(
  strongBuy: number,
  buy: number,
  hold: number,
  sell: number,
  strongSell: number,
): AnalystView {
  const counts = { strongBuy, buy, hold, sell, strongSell };
  return {
    ...counts,
    total: strongBuy + buy + hold + sell + strongSell,
    consensus: consensusOf(counts),
    period: "2026-12-01",
  };
}

export function stockData(overrides: Partial<StockData> = {}): StockData {
  return {
    stock: stock(),
    quote: quote(),
    metrics: metrics(),
    analyst: analysts(10, 10, 5, 0, 0),
    headlines: [],
    ...overrides,
  };
}

export function newsItem(overrides: Partial<NewsItem> = {}): NewsItem {
  return {
    id: "n1",
    sourceId: "a",
    sourceName: "Quelle A",
    title: "Apple steigt",
    url: "https://example.com/1",
    publishedAt: "2026-12-29T05:00:00.000Z",
    language: "de",
    sentiment: 10,
    isins: [],
    ...overrides,
  };
}

export function historyEntry(overrides: Partial<PickHistoryEntry> = {}): PickHistoryEntry {
  return {
    date: "2026-12-20",
    isin: "US0378331005",
    symbol: "AAPL",
    name: "Apple",
    signal: "mittel",
    total: 60,
    priceEurAtPick: 100,
    benchmarkEurAtPick: 500,
    latestPriceEur: 100,
    latestBenchmarkEur: 500,
    ...overrides,
  };
}
