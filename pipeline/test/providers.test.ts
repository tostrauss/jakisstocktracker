import { describe, expect, it } from "vitest";
import type { Instrument } from "../../shared/types.ts";
import { AlphaVantageLimitError, fetchAlphaVantageQuotes, parseGlobalQuote } from "../src/alphavantage.ts";
import { loadFxRate, parseEcbXml } from "../src/ecb.ts";
import {
  FinnhubAuthError,
  FinnhubClient,
  parseCompanyNews,
  parseMetrics,
  parseQuote,
  parseRecommendations,
} from "../src/finnhub.ts";
import { RateLimiter } from "../src/http.ts";
import { client, fixture, json, noSleep, TODAY } from "./helpers.ts";

const limiter = () => new RateLimiter({ minIntervalMs: 0, maxCalls: 24, sleep: noSleep });

describe("Finnhub", () => {
  it("schickt den Schlüssel im Header, nicht in der Adresse", async () => {
    const seen: { url: string; token: string | null }[] = [];
    const http = client(async (url, init) => {
      seen.push({ url, token: new Headers(init?.headers).get("x-finnhub-token") });
      return json({ c: 10, d: 1, dp: 11.1, h: 10, l: 9, o: 9, pc: 9, t: 1_798_491_600 });
    });
    const quote = await new FinnhubClient(http, "key-123456", limiter()).quote("BRK.B");
    expect(seen).toEqual([{ url: "https://finnhub.io/api/v1/quote?symbol=BRK.B", token: "key-123456" }]);
    expect(quote).toEqual({ priceUsd: 10, changePct: 11.1, previousCloseUsd: 9, asOf: "2026-12-28" });
  });

  it("meldet einen abgelehnten Schlüssel eigens", async () => {
    const http = client(async () => json({ error: "Invalid API key" }, 401));
    await expect(new FinnhubClient(http, "k", limiter()).quote("AAPL")).rejects.toBeInstanceOf(FinnhubAuthError);
  });

  it("behandelt c = 0 als unbekannt", () => {
    expect(parseQuote({ c: 0, d: null, dp: null, h: 0, l: 0, o: 0, pc: 0, t: 0 })).toBeNull();
    expect(parseQuote({ error: "x" })).toBeNull();
  });

  it("verträgt fehlende Kennzahlen und nutzt Ersatzfelder", () => {
    expect(parseMetrics({ metric: {} })).toBeNull();
    const m = parseMetrics({
      metric: { peBasicExclExtraTTM: 21.5, currentDividendYieldTTM: 1.2, "priceRelativeToS&P50013Week": -3, beta: null },
    });
    expect(m).toMatchObject({ pe: 21.5, dividendYield: 1.2, vsSp500Week13: -3, beta: null, marketCapM: null });
  });

  it("nimmt die neueste Analystenzählung", () => {
    const row = (period: string, buy: number) => ({ symbol: "A", period, strongBuy: 0, buy, hold: 1, sell: 0, strongSell: 0 });
    expect(parseRecommendations([row("2026-10-01", 1), row("2026-12-01", 9), row("2026-11-01", 5)])).toMatchObject({
      period: "2026-12-01",
      buy: 9,
      total: 10,
      consensus: 45,
    });
    expect(parseRecommendations([])).toBeNull();
  });

  it("verwirft kaputte Firmennachrichten", () => {
    const good = { headline: "A", datetime: 1_798_491_600, source: "Yahoo", url: "https://finnhub.io/api/news?id=1", id: 1, summary: "x" };
    expect(parseCompanyNews([good, { ...good, url: 5 }, { ...good, datetime: 0 }, null])).toEqual([
      { title: "A", url: "https://finnhub.io/api/news?id=1", sourceName: "Yahoo", publishedAt: "2026-12-28T21:00:00.000Z" },
    ]);
  });
});

describe("Alpha Vantage", () => {
  const good = (price: string) => ({
    "Global Quote": {
      "01. symbol": "X",
      "05. price": price,
      "07. latest trading day": "2026-12-28",
      "08. previous close": "100.0000",
      "10. change percent": "2.0000%",
    },
  });
  const instrument = (n: number): Instrument => ({
    isin: `I${n}`,
    name: `ETF ${n}`,
    kind: "etf",
    provider: "alphavantage",
    symbol: `S${n}.DEX`,
    currency: "EUR",
  });

  it("liest Kurs und Tagesänderung", () => {
    const quote = parseGlobalQuote(good("102.0000"));
    expect(quote).toMatchObject({ priceEur: 102, asOf: "2026-12-28" });
    expect(quote?.changePct).toBeCloseTo(2);
    expect(parseGlobalQuote({ "Global Quote": {} })).toBeNull();
  });

  it("erkennt beide Limit-Hinweise und gibt den Text samt Schlüssel nicht weiter", () => {
    for (const field of ["Note", "Information"]) {
      const answer = { [field]: "We have detected your API key as ABC123 and our rate limit is 25 requests per day." };
      try {
        parseGlobalQuote(answer);
        expect.unreachable();
      } catch (error) {
        expect(error).toBeInstanceOf(AlphaVantageLimitError);
        expect(String(error)).not.toContain("ABC123");
      }
    }
  });

  it("hört beim Limit sofort auf und behält die bisherigen Kurse", async () => {
    let calls = 0;
    const http = client(async () => {
      calls += 1;
      return json(calls <= 2 ? good("101.0000") : { Information: "limit" });
    });
    const result = await fetchAlphaVantageQuotes(http, "k", [1, 2, 3, 4, 5].map(instrument), limiter());
    expect(calls).toBe(3);
    expect([...result.quotes.keys()]).toEqual(["I1", "I2"]);
    expect(result.missing.map((i) => i.isin)).toEqual(["I3", "I4", "I5"]);
    expect(result.stopped).toBe(true);
  });
});

describe("Wechselkurs", () => {
  const down = client(async () => new Response("", { status: 404 }));

  it("liest den Dollarkurs der EZB", async () => {
    expect(parseEcbXml(fixture("ecb.xml"))).toEqual({ usdPerEur: 1.25, asOf: "2026-12-28" });
    const up = client(async () => new Response(fixture("ecb.xml")));
    expect(await loadFxRate(up, null, TODAY)).toEqual({ fx: { usdPerEur: 1.25, asOf: "2026-12-28" }, warnings: [] });
  });

  it("nimmt bei Ausfall den letzten Kurs, wenn er höchstens 7 Tage alt ist", async () => {
    const result = await loadFxRate(down, { usdPerEur: 1.1, asOf: "2026-12-22" }, TODAY);
    expect(result.fx.usdPerEur).toBe(1.1);
    expect(result.warnings[0]).toContain("22.12.2026");
  });

  it("bricht sonst ab, statt Dollar als Euro auszugeben", async () => {
    await expect(loadFxRate(down, { usdPerEur: 1.1, asOf: "2026-12-21" }, TODAY)).rejects.toThrow(/Wechselkurs/);
    await expect(loadFxRate(down, null, TODAY)).rejects.toThrow(/Wechselkurs/);
  });

  it("lehnt unplausible Kurse ab", () => {
    expect(parseEcbXml(fixture("ecb.xml").replace("1.2500", "125"))).toBeNull();
    expect(parseEcbXml("<html></html>")).toBeNull();
  });
});
