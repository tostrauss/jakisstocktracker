import { describe, expect, it } from "vitest";
import { consensusOf } from "../src/finnhub.ts";
import { num, signed } from "../src/format.ts";
import {
  assessRisk,
  effectiveWeights,
  hasEnoughData,
  isLossMaking,
  MAX_RISK_PENALTY,
  rangePosition,
  scoreAnalysts,
  scoreFundamentals,
  scoreNews,
  scoreStock,
  scoreTrend,
  WEIGHTS,
  type StockData,
} from "../src/score.ts";
import { analysts, EMPTY_METRICS, metrics, NOW, quote, stock, stockData } from "./helpers.ts";

const fresh = NOW.toISOString();

describe("Analysten", () => {
  it("rechnet den Konsens nach der Formel", () => {
    expect(consensusOf({ strongBuy: 10, buy: 0, hold: 0, sell: 0, strongSell: 0 })).toBe(100);
    expect(consensusOf({ strongBuy: 0, buy: 0, hold: 0, sell: 0, strongSell: 7 })).toBe(-100);
    // (2 * 4 + 8 - 2 - 2 * 1) / (2 * 20) * 100 = 30
    expect(consensusOf({ strongBuy: 4, buy: 8, hold: 5, sell: 2, strongSell: 1 })).toBe(30);
    expect(consensusOf({ strongBuy: 0, buy: 0, hold: 0, sell: 0, strongSell: 0 })).toBe(0);
  });

  it("zieht wenige Meinungen zur Mitte", () => {
    expect(scoreAnalysts(analysts(5, 0, 0, 0, 0)).value).toBe(100);
    expect(scoreAnalysts(analysts(2, 0, 0, 0, 0)).value).toBe(70); // 50 + 100 * 2/5 / 2
    expect(scoreAnalysts(null).value).toBeNull();
  });
});

describe("Nachrichten", () => {
  it("dämpft einzelne Schlagzeilen und gewichtet neue stärker", () => {
    expect(scoreNews([{ sentiment: 60, publishedAt: fresh }], NOW).value).toBe(60); // 60 * 1/3 / 2
    const old = new Date(NOW.getTime() - 6 * 86_400_000).toISOString();
    const mixed = scoreNews([{ sentiment: 80, publishedAt: fresh }, { sentiment: -80, publishedAt: old }], NOW);
    expect(mixed.value).toBeGreaterThan(55);
    expect(scoreNews([], NOW)).toEqual({ value: 50, explanation: "Keine Schlagzeile gefunden, zählt neutral." });
  });
});

describe("Kurstrend", () => {
  it("ist neutral bei Stillstand und begrenzt Ausreißer", () => {
    const flat = { ...EMPTY_METRICS, return13Week: 0, return52Week: 0 };
    expect(scoreTrend(null, flat).value).toBe(50);
    const best = { ...EMPTY_METRICS, return13Week: 900, return26Week: 90, return52Week: 90, vsSp500Week13: 90 };
    expect(scoreTrend(quote({ priceUsd: 120 }), { ...best, high52: 120, low52: 90 }).value).toBe(100);
    // Nur einer von fünf Werten ist da, er zählt 30 von 100
    expect(scoreTrend(null, { ...EMPTY_METRICS, return13Week: 900 }).value).toBe(65);
    expect(scoreTrend(null, { ...EMPTY_METRICS, return13Week: -90 }).value).toBe(0);
    expect(scoreTrend(quote(), EMPTY_METRICS).value).toBeNull();
  });

  it("ignoriert ein Jahresband, das nicht zum Kurs passt", () => {
    expect(rangePosition(105, metrics({ high52: 120, low52: 90 }))).toBe(0.5);
    expect(rangePosition(20, metrics({ high52: 700, low52: 500 }))).toBeNull();
  });
});

describe("Firmenzahlen", () => {
  it("braucht mindestens zwei Werte", () => {
    expect(scoreFundamentals(stock(), { ...EMPTY_METRICS, pe: 12 }).value).toBeNull();
    expect(scoreFundamentals(stock(), { ...EMPTY_METRICS, pe: 12, roe: 20 }).value).not.toBeNull();
  });

  it("bewertet Verlust schlechter als Gewinn", () => {
    const loss = scoreFundamentals(stock(), metrics({ pe: -5, netMargin: -12 }));
    const profit = scoreFundamentals(stock(), metrics({ pe: 14, netMargin: 18 }));
    expect(loss.value ?? 0).toBeLessThan(profit.value ?? 0);
    expect(loss.explanation).toMatch(/^Macht derzeit Verlust/);
  });

  it("erkennt Verlust auch an der Nettomarge, wenn das KGV fehlt", () => {
    const numbers = metrics({ pe: null, netMargin: -25 });
    expect(isLossMaking(numbers)).toBe(true);
    expect(scoreFundamentals(stock(), numbers).explanation).toMatch(/^Macht derzeit Verlust/);
    expect(isLossMaking(metrics({ pe: null, netMargin: null }))).toBe(false);
  });
});

describe("Risiko", () => {
  it("bleibt zwischen 0 und 15 Punkten", () => {
    const calm = assessRisk(stock(), metrics({ beta: 0.6, marketCapM: 900_000, high52: 110, low52: 95 }));
    expect(calm).toEqual({ penalty: 0, level: "niedrig" });
    const wild = assessRisk(
      stock({ groups: ["small"] }),
      metrics({ beta: 4, marketCapM: 400, high52: 100, low52: 10 }),
    );
    expect(wild).toEqual({ penalty: MAX_RISK_PENALTY, level: "hoch" });
  });

  it("vertraut dem Börsenwert nur bei US-Firmen", () => {
    const dutch = stock({ country: "Niederlande" });
    const numbers = metrics({ beta: 0.9, marketCapM: 400, high52: 110, low52: 95 });
    expect(assessRisk(dutch, numbers).penalty).toBe(0);
    expect(assessRisk(stock(), numbers).penalty).toBe(5);
  });
});

describe("Gesamtpunkte", () => {
  it("hat Gewichte mit Summe 100 und verteilt fehlende Teile", () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
    expect(effectiveWeights(["news", "analysts", "trend", "fundamentals"])).toEqual(WEIGHTS);
    const withoutNews = effectiveWeights(["analysts", "trend", "fundamentals"]);
    expect(withoutNews.news).toBe(0);
    expect(Object.values(withoutNews).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("lässt sich aus den Teilen nachrechnen", () => {
    const score = scoreStock(stockData({ headlines: [{ sentiment: 40, publishedAt: fresh }] }), NOW);
    const sum = score.parts.reduce((s, p) => s + ((p.value ?? 0) * p.weight) / 100, 0);
    expect(score.total).toBe(Math.round(sum - score.riskPenalty));
    expect(score.parts.map((p) => p.key)).toEqual(["news", "analysts", "trend", "fundamentals"]);
  });

  it("lässt fehlende Daten nie zum Vorteil werden", () => {
    const strong = {
      metrics: metrics({ return13Week: 25, return26Week: 40, return52Week: 50, vsSp500Week13: 20, pe: 12, netMargin: 25, roe: 30, revenueGrowth: 25 }),
      analyst: analysts(15, 10, 3, 0, 0),
    };
    const total = (overrides: Partial<StockData>): number => scoreStock(stockData({ ...strong, ...overrides }), NOW).total;
    const neutral = Array.from({ length: 20 }, () => ({ sentiment: 0, publishedAt: fresh }));
    const full = total({ headlines: neutral });

    expect(total({ headlines: [] })).toBe(full);
    expect(total({ headlines: [{ sentiment: 60, publishedAt: fresh }] })).toBeGreaterThan(full);
    expect(total({ analyst: null })).toBeLessThan(full);
    expect(total({ metrics: null })).toBeLessThan(full);
    for (const key of ["pe", "beta", "roe", "netMargin", "revenueGrowth", "return13Week", "return52Week", "high52"] as const) {
      expect(total({ metrics: { ...strong.metrics, [key]: null } }), key).toBeLessThanOrEqual(full);
    }
    const missing = scoreStock(stockData({ ...strong, analyst: null }), NOW).parts.find((p) => p.key === "analysts");
    expect(missing?.explanation).toBe("Keine Analystenmeinungen verfügbar. Das senkt die Gesamtpunkte.");
  });

  it("hebt schwache Aktien nicht an, nur weil Daten fehlen", () => {
    const weak = {
      metrics: metrics({ return13Week: -20, return26Week: -30, return52Week: -40, vsSp500Week13: -15, pe: 70, netMargin: 1, roe: 1, revenueGrowth: -10 }),
    };
    const partial = scoreStock(stockData({ ...weak, analyst: null }), NOW);
    const sum = partial.parts.reduce((s, p) => s + ((p.value ?? 0) * p.weight) / 100, 0);
    expect(partial.total).toBe(Math.round(sum - partial.riskPenalty));
  });

  it("verlangt zwei Teile, einer davon Analysten oder Trend", () => {
    const onlyAnalysts = scoreStock(stockData({ metrics: null }), NOW);
    expect(hasEnoughData(onlyAnalysts, 0)).toBe(false); // neutrale Nachrichten sind keine Daten
    expect(hasEnoughData(onlyAnalysts, 2)).toBe(true);
    const noCore = scoreStock(
      stockData({
        analyst: null,
        metrics: { ...EMPTY_METRICS, pe: 10, roe: 20 },
        headlines: [{ sentiment: 90, publishedAt: fresh }],
      }),
      NOW,
    );
    expect(noCore.parts.filter((p) => p.value !== null).map((p) => p.key)).toEqual(["news", "fundamentals"]);
    expect(hasEnoughData(noCore, 1)).toBe(false);
    expect(hasEnoughData(scoreStock(stockData(), NOW), 0)).toBe(true);
  });
});

describe("Zahlenformat", () => {
  it("schreibt Komma und Vorzeichen", () => {
    expect(num(1234.56)).toBe("1234,6");
    expect(num(-3.14159, 2)).toBe("-3,14");
    expect(signed(2)).toBe("+2,0");
    expect(signed(-0.01)).toBe("0,0");
    expect(scoreTrend(null, { ...EMPTY_METRICS, return13Week: 12.34 }).explanation).toBe(
      "Kurs +12,3 % in 13 Wochen.",
    );
  });
});
