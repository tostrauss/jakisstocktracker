import { describe, expect, it } from "vitest";
import type { Quote } from "../../shared/types.ts";
import example from "./fixtures/beispiel-export.csv?raw";
import { analyst, etf, position, quoteFor, tx } from "./fixtures/build.ts";
import { buildSnapshot, parseTradeRepublicCsv } from "./index.ts";
import type { DepotTransaction, ManualPrice, ValuedHolding } from "./types.ts";

const ISIN = "AT0000000002";

function single(
  transactions: DepotTransaction[],
  quote: Quote | null,
  manual: ManualPrice | null = null,
): ValuedHolding {
  const symbol = transactions[0]!.symbol;
  const snapshot = buildSnapshot(
    transactions,
    quote ? { [symbol]: quote } : {},
    [],
    manual ? { [symbol]: manual } : {},
  );
  return snapshot.holdings[0]!;
}

describe("Kursauswahl", () => {
  const buy = () => [tx({ date: "2025-03-03", shares: 2, amount: -200, price: 100 })];

  it("nimmt den jüngeren von Kurs und eigenem Eintrag", () => {
    const quote = quoteFor(ISIN, 110, { asOf: "2025-03-10" });
    expect(single(buy(), quote, { priceEur: 90, asOf: "2025-03-09" })).toMatchObject({
      priceEur: 110,
      priceOrigin: "aktuell",
      priceAsOf: "2025-03-10",
      valueEur: 220,
      gainEur: 20,
      gainPct: 10,
    });
    expect(single(buy(), quote, { priceEur: 90, asOf: "2025-03-11" })).toMatchObject({
      priceEur: 90,
      priceOrigin: "manuell",
      valueEur: 180,
    });
    expect(single(buy(), quote, { priceEur: 90, asOf: "2025-03-10" }).priceOrigin).toBe("manuell");
  });

  it("fällt auf den letzten Handel und dann auf die Kosten zurück", () => {
    expect(single(buy(), null)).toMatchObject({
      priceEur: 100,
      priceOrigin: "letzter-handel",
      priceAsOf: "2025-03-03",
      valueEur: 200,
    });
    const gift = [tx({ kind: "receipt", shares: 3, amount: -30, price: null })];
    expect(single(gift, null)).toMatchObject({
      priceEur: null,
      priceOrigin: "keiner",
      valueEur: 30,
      gainEur: null,
      gainPct: null,
    });
  });

  it("ignoriert einen eigenen Eintrag, der älter als der letzte Handel ist", () => {
    const transactions = [
      tx({ date: "2025-03-03", shares: 1, amount: -100, price: 100 }),
      tx({ date: "2026-12-10", shares: 1, amount: -180, price: 180 }),
    ];
    const old = { priceEur: 110, asOf: "2025-04-15" };
    expect(single(transactions, null, old)).toMatchObject({
      priceEur: 180,
      priceOrigin: "letzter-handel",
      priceAsOf: "2026-12-10",
      valueEur: 360,
    });
    expect(single(transactions, null, { priceEur: 170, asOf: "2026-12-10" }).priceEur).toBe(170);
  });

  it("ignoriert leere und unsinnige Kurse", () => {
    for (const price of [0, -5, Number.NaN]) {
      expect(single(buy(), quoteFor(ISIN, price)).priceOrigin).toBe("letzter-handel");
    }
  });

  it("verwirft Kurse aus der Zeit vor einem Split", () => {
    const transactions = [...buy(), tx({ date: "2025-03-08", kind: "split", shares: 18, amount: 0 })];
    const before = quoteFor(ISIN, 100, { asOf: "2025-03-07" });
    expect(single(transactions, before)).toMatchObject({ priceEur: 10, valueEur: 200 });
    const after = quoteFor(ISIN, 11, { asOf: "2025-03-09" });
    expect(single(transactions, after)).toMatchObject({ priceEur: 11, priceSuspicious: false });
  });

  it("erkennt bei Anleihen einen Kurs in Prozent", () => {
    const bond = [tx({ assetClass: "BOND", shares: 3200, amount: -2849.71, price: 0.890534 })];
    const holding = single(bond, null, { priceEur: 91, asOf: "2025-04-01" });
    expect(holding.priceEur).toBeCloseTo(0.91, 10);
    expect(holding.valueEur).toBeCloseTo(2912, 8);
  });
});

describe("Verdächtige Kurse", () => {
  const buy = () => [tx({ date: "2025-03-03", shares: 2, amount: -200, price: 100 })];

  it("verwendet einen stark abweichenden Kurs nicht und verwirft auch die Analysten", () => {
    const quote = quoteFor(ISIN, 151, { asOf: "2025-03-10", analyst: analyst(80) });
    expect(single(buy(), quote)).toMatchObject({
      priceSuspicious: true,
      priceEur: 100,
      priceOrigin: "letzter-handel",
      valueEur: 200,
      analyst: null,
    });
    expect(single(buy(), quoteFor(ISIN, 49)).priceSuspicious).toBe(true);
  });

  it("lässt genau 50 % Abweichung noch gelten", () => {
    for (const price of [150, 50]) {
      expect(single(buy(), quoteFor(ISIN, price))).toMatchObject({
        priceSuspicious: false,
        priceEur: price,
      });
    }
  });

  it("vergleicht nur mit einem Handel aus den letzten 60 Tagen", () => {
    expect(single(buy(), quoteFor(ISIN, 200, { asOf: "2025-05-02" })).priceSuspicious).toBe(true);
    expect(single(buy(), quoteFor(ISIN, 200, { asOf: "2025-05-03" }))).toMatchObject({
      priceSuspicious: false,
      priceEur: 200,
    });
  });

  it("hebt die Warnung auf, sobald ein eigener Eintrag gilt", () => {
    const quote = quoteFor(ISIN, 900, { asOf: "2025-03-10", analyst: analyst(80) });
    expect(single(buy(), quote, { priceEur: 105, asOf: "2025-03-09" })).toMatchObject({
      priceEur: 105,
      priceOrigin: "manuell",
      priceSuspicious: false,
      // Die Meinungen gehören weiterhin zum falschen Wertpapier.
      analyst: null,
    });
    // Ein Eintrag aus der Zeit vor dem Handel hilft nicht weiter.
    expect(single(buy(), quote, { priceEur: 105, asOf: "2025-03-02" })).toMatchObject({
      priceOrigin: "letzter-handel",
      priceSuspicious: true,
    });
  });

  it("glaubt dem Kurs, wenn der eigene Eintrag ihn bestätigt", () => {
    const quote = quoteFor(ISIN, 200, { asOf: "2025-03-10" });
    expect(single(buy(), quote, { priceEur: 195, asOf: "2025-03-09" })).toMatchObject({
      priceEur: 200,
      priceOrigin: "aktuell",
      priceSuspicious: false,
    });
  });
});

describe("Gesamtsicht", () => {
  const { transactions } = parseTradeRepublicCsv(example);
  const snapshot = buildSnapshot(
    transactions,
    { IE0000000001: quoteFor("IE0000000001", 110, { asOf: "2026-01-09" }) },
    [etf("IE0000000001", "welt", 0.2)],
    {},
    "2026-01-10",
  );

  it("summiert Gewichte und Aufteilung auf 100", () => {
    const total = (values: number[]) => values.reduce((a, b) => a + b, 0);
    expect(total(snapshot.holdings.map((h) => h.weightPct))).toBeCloseTo(100, 9);
    expect(total(snapshot.allocation.map((a) => a.pct))).toBeCloseTo(100, 9);
    expect(total(snapshot.allocation.map((a) => a.valueEur))).toBeCloseTo(snapshot.totalValueEur, 9);
  });

  it("rechnet Wert, Kosten, Gebühren und Erträge", () => {
    // 302,50 Fonds + 50,1226 Aktie + 90 Krypto + 66 privat + 12,50 Geschenk + 0 Abspaltung.
    expect(snapshot.totalValueEur).toBeCloseTo(521.1226, 6);
    expect(snapshot.totalCostEur).toBeCloseTo(277 + 51.12 + 80.5 + 60.6 + 12.5, 9);
    expect(snapshot.totalGainEur).toBeCloseTo(snapshot.totalValueEur - snapshot.totalCostEur, 9);
    expect(snapshot.totalFeesEur).toBeCloseTo(7, 9);
    expect(snapshot.totalIncomeEur).toBeCloseTo(1.54 + 0.53 + 46.4, 9);
    // Offen: 6,30 Krypto und 3,60 privat. Abgeschlossen: 252,96 Anleihe und -50,90 Optionsschein.
    expect(snapshot.totalRealizedEur).toBeCloseTo(6.3 + 3.6 + 252.96 - 50.9, 9);
    expect(snapshot.pricedPct).toBeCloseTo((302.5 / 521.1226) * 100, 6);
  });

  it("zählt Kurse nur 14 Tage lang als aktuell", () => {
    const buy = [position(ISIN, "STOCK", 100)];
    const quotes = { [ISIN]: quoteFor(ISIN, 1, { asOf: "2025-03-10" }) };
    const manual = { [ISIN]: { priceEur: 1.1, asOf: "2025-03-10" } };
    for (const [q, m] of [[quotes, {}], [{}, manual]] as const) {
      expect(buildSnapshot(buy, q, [], m, "2025-03-24").pricedPct).toBe(100);
      const later = buildSnapshot(buy, q, [], m, "2025-03-25");
      expect(later.pricedPct).toBe(0);
      // Der Kurs selbst gilt weiter, er ist nur nicht mehr aktuell.
      expect(later.holdings[0]!.priceAsOf).toBe("2025-03-10");
    }
  });

  it("sortiert nach Wert und kennt die Bezeichnungen", () => {
    expect(snapshot.holdings.map((h) => h.symbol)).toEqual([
      "IE0000000001",
      "BTC",
      "LU0000000005",
      "AT0000000002",
      "US0000000006",
      "NL0000000008",
    ]);
    expect(snapshot.closed.map((h) => h.symbol)).toEqual(["AT0000000003", "DE0000000004"]);
    expect(snapshot.allocation.map((a) => a.label)).toEqual([
      "ETFs und Fonds",
      "Krypto",
      "Private Märkte",
      "Aktien",
    ]);
    expect(snapshot.holdings[0]!.etf).toEqual({ ter: 0.2, exposure: "welt" });
    expect(snapshot.holdings[1]!.etf).toBeNull();
  });

  it("benennt alle Anlageklassen", () => {
    const classes = ["STOCK", "FUND", "BOND", "CRYPTO", "DERIVATIVE", "PRIVATE_FUND", "OTHER"] as const;
    const { allocation } = buildSnapshot(
      classes.map((assetClass, i) => position(`X${i}`, assetClass, 70 - i)),
      {},
      [],
      {},
    );
    expect(allocation.map((a) => a.label)).toEqual([
      "Aktien",
      "ETFs und Fonds",
      "Anleihen",
      "Krypto",
      "Derivate",
      "Private Märkte",
      "Sonstiges",
    ]);
  });
});

describe("Leeres Depot", () => {
  it("teilt nie durch null", () => {
    const worthless = [tx({ kind: "receipt", amount: 0, price: null })];
    const sold = [
      tx({ date: "2025-01-01" }),
      tx({ date: "2025-01-02", kind: "sell", shares: -1, amount: 90 }),
    ];
    for (const transactions of [[], worthless, sold]) {
      const snapshot = buildSnapshot(transactions, {}, [], {});
      expect(snapshot).toMatchObject({
        totalValueEur: 0,
        totalCostEur: 0,
        totalGainEur: 0,
        totalGainPct: null,
        pricedPct: 0,
      });
      expect(snapshot.rating.score).toBeNull();
      expect(snapshot.rating.checks).toHaveLength(7);
      expect(snapshot.rating.checks.every((check) => check.rating === "keine-daten")).toBe(true);
      // NaN und Infinity würden in JSON zu null.
      const numbers = JSON.stringify(snapshot, (_key, value: unknown) =>
        typeof value === "number" && !Number.isFinite(value) ? "KAPUTT" : value,
      );
      expect(numbers).not.toContain("KAPUTT");
    }
  });
});
