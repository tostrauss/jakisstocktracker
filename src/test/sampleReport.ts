import type { DailyReport, PickHistoryEntry, StockScore } from "../../shared/types.ts";

/** Kleiner, vollständig erfundener Tagesbericht für Tests. */

const stock = (isin: string, name: string, total: number): StockScore => ({
  isin,
  symbol: name.slice(0, 4).toUpperCase(),
  name,
  groups: ["core"],
  sector: "Industrie",
  country: "Österreich",
  total,
  riskPenalty: 4,
  risk: "mittel",
  parts: [
    { key: "news", label: "Nachrichten", value: 70, weight: 0.3, explanation: "Gute Meldungen." },
    { key: "analysts", label: "Analysten", value: 64, weight: 0.3, explanation: "Meist positiv." },
    { key: "trend", label: "Kursverlauf", value: 55, weight: 0.2, explanation: "Leicht im Plus." },
    { key: "fundamentals", label: "Firma", value: null, weight: 0.2, explanation: "" },
  ],
});

export function historyEntry(overrides: Partial<PickHistoryEntry> = {}): PickHistoryEntry {
  return {
    date: "2026-12-01",
    isin: "XX0000000001",
    symbol: "MUST",
    name: "Muster AG",
    signal: "mittel",
    total: 62,
    priceEurAtPick: 100,
    benchmarkEurAtPick: 500,
    latestPriceEur: 110,
    latestBenchmarkEur: 510,
    ...overrides,
  };
}

export function sampleReport(): DailyReport {
  return {
    schemaVersion: 1,
    demo: true,
    date: "2026-12-29",
    generatedAt: "2026-12-29T05:12:00Z",
    summaryMode: "regeln",
    marketMood: { score: 12, text: "Der Markt ist ruhig." },
    topics: [
      {
        headline: "Notenbank lässt Zinsen gleich",
        summary: null,
        whyItMatters: null,
        sentiment: 5,
        newsIds: ["n1"],
      },
    ],
    news: [
      {
        id: "n1",
        sourceId: "quelle-a",
        sourceName: "Quelle A",
        title: "Zinsen bleiben gleich",
        url: "https://example.org/a",
        publishedAt: "2026-12-29T04:00:00Z",
        language: "de",
        sentiment: 5,
        isins: ["XX0000000001"],
      },
    ],
    sources: [
      {
        id: "quelle-a",
        name: "Quelle A",
        url: "https://example.org",
        ok: true,
        itemCount: 1,
        error: null,
      },
    ],
    pick: {
      ...stock("XX0000000001", "Muster AG", 64),
      priceEur: 84.2,
      priceAsOf: "2026-12-28",
      signal: "mittel",
      pros: ["Gute Meldungen"],
      cons: ["Hohe Bewertung"],
      analyst: {
        strongBuy: 3,
        buy: 5,
        hold: 4,
        sell: 1,
        strongSell: 0,
        total: 13,
        consensus: 38,
        period: "2026-12-01",
      },
      newsIds: ["n1"],
      metrics: {
        marketCapEurBn: 12.5,
        peRatio: 18.2,
        dividendYieldPct: 2.1,
        return13WeekPct: 4.2,
        return52WeekPct: -3.1,
        beta: null,
      },
    },
    runnersUp: [stock("XX0000000002", "Beispiel SE", 61)],
    history: [historyEntry()],
    quotes: {
      XX0000000001: {
        isin: "XX0000000001",
        symbol: "MUST",
        name: "Muster AG",
        priceEur: 84.2,
        changePct: 0.4,
        asOf: "2026-12-28",
        source: "finnhub",
        analyst: null,
      },
    },
    fx: { usdPerEur: 1.1, asOf: "2026-12-28" },
    warnings: [],
  };
}
