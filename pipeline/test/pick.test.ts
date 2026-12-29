import { describe, expect, it } from "vitest";
import type { UniverseStock } from "../../shared/types.ts";
import { addDays } from "../src/dates.ts";
import {
  buildReasons,
  isEligible,
  rank,
  signalFor,
  signalForCandidate,
  toDailyPick,
  type Candidate,
} from "../src/pick.ts";
import { scoreStock, type StockData } from "../src/score.ts";
import { analysts, historyEntry, metrics, NOW, quote, stock, stockData, TODAY } from "./helpers.ts";

const candidate = (overrides: Partial<StockData> = {}): Candidate => {
  const data = stockData(overrides);
  return { data, score: scoreStock(data, NOW) };
};

const tech = (isin: string, symbol: string): UniverseStock => stock({ isin, symbol });
const universe = [
  stock(),
  tech("US5949181045", "MSFT"),
  tech("US67066G1040", "NVDA"),
  stock({ isin: "US1912161007", symbol: "KO", sector: "Basiskonsum" }),
];

describe("Auswahlregeln", () => {
  it("schließt eine Aktie 14 Tage lang aus", () => {
    const before = (days: number) => [historyEntry({ date: addDays(TODAY, -days) })];
    expect(isEligible(candidate(), before(13), universe, TODAY)).toBe(false);
    expect(isEligible(candidate(), before(14), universe, TODAY)).toBe(true);
  });

  it("ignoriert den eigenen Eintrag vom selben Tag, damit ein zweiter Lauf möglich ist", () => {
    expect(isEligible(candidate(), [historyEntry({ date: TODAY })], universe, TODAY)).toBe(true);
  });

  it("lässt höchstens zwei Aktien derselben Branche in fünf Tagen zu", () => {
    const pick = (days: number, isin: string) => historyEntry({ date: addDays(TODAY, -days), isin });
    const two = [pick(1, "US5949181045"), pick(2, "US67066G1040")];
    expect(isEligible(candidate(), two, universe, TODAY)).toBe(false);
    expect(isEligible(candidate(), two.slice(0, 1), universe, TODAY)).toBe(true);
    const older = [1, 2, 3, 4].map((d) => pick(d, "US1912161007"));
    expect(isEligible(candidate(), [...older, pick(5, two[0]!.isin), pick(6, two[1]!.isin)], universe, TODAY)).toBe(true);
  });

  it("verlangt Kurs, genug Daten und 300 Millionen Dollar Börsenwert", () => {
    expect(isEligible(candidate({ quote: null }), [], universe, TODAY)).toBe(false);
    expect(isEligible(candidate({ metrics: null }), [], universe, TODAY)).toBe(false);
    expect(isEligible(candidate({ metrics: metrics({ marketCapM: 299 }) }), [], universe, TODAY)).toBe(false);
    expect(isEligible(candidate({ metrics: metrics({ marketCapM: 300 }) }), [], universe, TODAY)).toBe(true);
    const small = stock({ groups: ["small"] });
    expect(isEligible(candidate({ stock: small, metrics: metrics({ marketCapM: null }) }), [], universe, TODAY)).toBe(false);
  });

  it("reiht nach Punkten, dann nach Risiko, dann nach Kürzel", () => {
    const base = candidate();
    const variant = (symbol: string, total: number, riskPenalty: number): Candidate => ({
      ...base,
      score: { ...base.score, symbol, total, riskPenalty },
    });
    const sorted = rank([variant("D", 60, 5), variant("B", 60, 2), variant("A", 60, 2), variant("C", 80, 9)]);
    expect(sorted.map((c) => c.score.symbol)).toEqual(["C", "A", "B", "D"]);
  });

  it("vergibt das Signal nach festen Grenzen", () => {
    expect([70, 69, 55, 54].map((total) => signalFor(total))).toEqual(["stark", "mittel", "mittel", "schwach"]);
  });

  it("vergibt nach Kurssturz oder sehr schlechten Nachrichten höchstens mittel", () => {
    const best = {
      metrics: metrics({ return13Week: 30, return26Week: 45, return52Week: 60, vsSp500Week13: 25, pe: 12, netMargin: 36, roe: 40, revenueGrowth: 41, beta: 0.6, high52: 112 }),
      analyst: analysts(28, 0, 0, 0, 0),
    };
    const headlines = (sentiment: number) => Array.from({ length: 20 }, () => ({ sentiment, publishedAt: NOW.toISOString() }));
    const signal = (overrides: Partial<StockData>) => {
      const c = candidate({ ...best, ...overrides });
      return { total: c.score.total, signal: signalForCandidate(c), pick: toDailyPick(c, { usdPerEur: 1, asOf: TODAY }, []).signal };
    };
    expect(signal({ headlines: headlines(0) })).toMatchObject({ signal: "stark", pick: "stark" });
    expect(signal({ quote: quote({ changePct: -5 }) }).signal).toBe("stark");

    const crash = signal({ quote: quote({ changePct: -12 }) });
    expect(crash.total).toBeGreaterThanOrEqual(70);
    expect(crash).toMatchObject({ signal: "mittel", pick: "mittel" });

    const badNews = signal({ headlines: headlines(-40) });
    expect(badNews.total).toBeGreaterThanOrEqual(70);
    expect(badNews.signal).toBe("mittel");
  });
});

describe("Begründungen", () => {
  const examples: Partial<StockData>[] = [
    {},
    { metrics: metrics({ pe: 12, beta: 0.7, return13Week: 20, revenueGrowth: 30, netMargin: 30, high52: 200 }) },
    { metrics: metrics({ pe: -8, beta: 2.1, return13Week: -20, revenueGrowth: -4 }), analyst: analysts(0, 1, 1, 1, 1) },
    { metrics: metrics({ marketCapM: 900 }), quote: quote({ changePct: -6.3 }) },
    { analyst: null },
  ];

  it("nennt immer mindestens einen Vorteil und einen Nachteil", () => {
    for (const example of examples) {
      const { pros, cons } = buildReasons(candidate(example));
      expect(pros.length).toBeGreaterThan(0);
      expect(cons.length).toBeGreaterThan(0);
      expect(pros.length).toBeLessThanOrEqual(4);
      expect(cons.length).toBeLessThanOrEqual(4);
    }
  });

  it("beschreibt nur und fordert nie zum Handeln auf", () => {
    for (const example of examples) {
      const { pros, cons } = buildReasons(candidate(example));
      expect([...pros, ...cons].join(" ")).not.toMatch(/\b(kauf\w*|verkauf\w*|garantier\w*|sicherer|solltest)\b/i);
    }
  });

  it("nennt Kurssturz und fehlende Daten zuerst, auch wenn vieles dagegen spricht", () => {
    const { cons } = buildReasons(
      candidate({
        stock: stock({ groups: ["small"] }),
        quote: quote({ changePct: -18.4 }),
        metrics: metrics({ pe: -4, marketCapM: 1200, return13Week: -20, beta: 2.2, revenueGrowth: -5, netMargin: -20 }),
        analyst: null,
      }),
    );
    expect(cons).toHaveLength(4);
    expect(cons[0]).toBe("Am letzten Handelstag brach der Kurs um 18,4 % ein.");
    expect(cons[1]).toBe("Ohne Daten zu: Nachrichten, Analysten. Die Bewertung ist dadurch weniger sicher.");
    expect(cons[2]).toBe("Das Unternehmen macht derzeit Verlust.");
  });

  it("meldet Verlust auch ohne Kurs-Gewinn-Verhältnis", () => {
    const { cons, pros } = buildReasons(candidate({ metrics: metrics({ pe: null, netMargin: -25 }) }));
    expect(cons).toContain("Das Unternehmen macht derzeit Verlust.");
    expect(pros.join(" ")).not.toMatch(/niedrige Bewertung/);
  });

  it("formuliert eine einzelne Schlagzeile als Einzahl", () => {
    const reasons = (sentiment: number, count: number) =>
      buildReasons(candidate({ headlines: Array.from({ length: count }, () => ({ sentiment, publishedAt: NOW.toISOString() })) }));
    expect(reasons(80, 1).pros).toContain("Die einzige Schlagzeile der letzten 7 Tage ist positiv.");
    expect(reasons(-80, 1).cons).toContain("Die einzige Schlagzeile der letzten 7 Tage ist negativ.");
    expect(reasons(80, 3).pros).toContain("Die Stimmung in 3 Schlagzeilen der letzten 7 Tage ist überwiegend positiv.");
  });

  it("enthält echte Zahlen mit Komma", () => {
    const { cons } = buildReasons(candidate({ metrics: metrics({ beta: 1.85, pe: 48.26 }) }));
    expect(cons).toContain("Hohe Bewertung: Das Kurs-Gewinn-Verhältnis liegt bei 48,3.");
    expect(cons).toContain("Die Aktie schwankt stärker als der Gesamtmarkt (Beta 1,85).");
  });
});

describe("Aktie des Tages", () => {
  it("rechnet Kurs und Börsenwert in Euro um", () => {
    const pick = toDailyPick(candidate({ quote: quote({ priceUsd: 125 }) }), { usdPerEur: 1.25, asOf: TODAY }, ["n1"]);
    expect(pick.priceEur).toBe(100);
    expect(pick.metrics.marketCapEurBn).toBe(64);
    expect(pick.newsIds).toEqual(["n1"]);
  });

  it("zeigt bei Verlust kein Kurs-Gewinn-Verhältnis und bei Firmen außerhalb der USA keinen Börsenwert", () => {
    const pick = toDailyPick(
      candidate({ stock: stock({ country: "Dänemark" }), metrics: metrics({ pe: -3 }) }),
      { usdPerEur: 1.25, asOf: TODAY },
      [],
    );
    expect(pick.metrics.peRatio).toBeNull();
    expect(pick.metrics.marketCapEurBn).toBeNull();
  });
});
