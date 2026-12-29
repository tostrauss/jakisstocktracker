import { describe, expect, it } from "vitest";
import example from "./fixtures/beispiel-export.csv?raw";
import { csv, row, tx } from "./fixtures/build.ts";
import { buildHoldings, groupOrders } from "./holdings.ts";
import { mergeTransactions, parseTradeRepublicCsv } from "./index.ts";
import type { DepotTransaction, Holding } from "./types.ts";

function holdingOf(transactions: readonly DepotTransaction[], symbol = "AT0000000002"): Holding {
  const { open, closed } = buildHoldings(transactions);
  const found = [...open, ...closed].find((holding) => holding.symbol === symbol);
  if (!found) throw new Error(`Kein Bestand zu ${symbol}`);
  return found;
}

describe("Durchschnittskosten", () => {
  it("stimmt nach einem Teilverkauf mit der Handrechnung überein", () => {
    // Kauf 1: 10 x 10 + 1 Gebühr = 101. Kauf 2: 10 x 20 + 1 Gebühr = 201. Schnitt: 302 / 20 = 15,10.
    // Verkauf: 5 x 30 - 1 Gebühr - 20 Steuer = 129. Kosten dafür: 5 x 15,10 = 75,50. Gewinn: 53,50.
    const holding = holdingOf([
      tx({ date: "2025-01-01", shares: 10, amount: -100, fee: -1, price: 10 }),
      tx({ date: "2025-02-01", shares: 10, amount: -200, fee: -1, price: 20 }),
      tx({ date: "2025-03-01", kind: "sell", shares: -5, amount: 150, fee: -1, tax: -20, price: 30 }),
    ]);
    expect(holding.shares).toBeCloseTo(15, 10);
    expect(holding.costEur).toBeCloseTo(226.5, 10);
    expect(holding.realizedEur).toBeCloseTo(53.5, 10);
    expect(holding.feesEur).toBeCloseTo(3, 10);
    expect(holding).toMatchObject({
      firstBuy: "2025-01-01",
      lastTradePriceEur: 30,
      lastTradeDate: "2025-03-01",
      orders: 3,
    });
  });

  it("schließt Bruchteile unter einem Millionstel Stück", () => {
    const { open, closed } = buildHoldings([
      tx({ date: "2025-01-01", shares: 1, amount: -100 }),
      tx({ date: "2025-02-01", kind: "sell", shares: -0.9999995, amount: 110 }),
    ]);
    expect(open).toEqual([]);
    expect(closed[0]).toMatchObject({ shares: 0, costEur: 0 });
    expect(closed[0]!.realizedEur).toBeCloseTo(10, 9);
  });

  it("zählt beim Verkauf ohne bekannten Kauf keinen erfundenen Gewinn", () => {
    const holding = holdingOf([
      tx({ date: "2025-01-01", shares: 1, amount: -100 }),
      tx({ date: "2025-02-01", kind: "sell", shares: -4, amount: 480 }),
    ]);
    expect(holding.shares).toBe(0);
    expect(holding.realizedEur).toBeCloseTo(20, 9);
  });

  it("beginnt nach einem vollständigen Verkauf mit neuen Kosten", () => {
    const holding = holdingOf([
      tx({ date: "2025-01-01", shares: 1, amount: -100 }),
      tx({ date: "2025-02-01", kind: "sell", shares: -1, amount: 150 }),
      tx({ date: "2025-03-01", shares: 2, amount: -80 }),
    ]);
    expect(holding).toMatchObject({ shares: 2, costEur: 80, realizedEur: 50 });
  });

  it("nimmt einen Storno auch bei gleichem Zeitpunkt richtig heraus", () => {
    const { open, closed } = buildHoldings([
      tx({ id: "a", shares: -1, amount: 100, fee: 1 }),
      tx({ id: "b", shares: 1, amount: -100, fee: -1 }),
    ]);
    expect(open).toEqual([]);
    expect(closed).toEqual([]);
  });
});

describe("Letzte Bewegung", () => {
  it("nennt bei einer getilgten Anleihe den Tag der Ausbuchung", () => {
    const { transactions } = parseTradeRepublicCsv(example);
    // Gekauft am 20.03.2025, ausgebucht am 15.09.2025, Gutschrift einen Tag später.
    expect(holdingOf(transactions, "AT0000000003")).toMatchObject({
      lastTradeDate: "2025-03-20",
      lastActivityDate: "2025-09-15",
    });
  });

  it("zählt Splits mit, Erträge aber nicht", () => {
    const { transactions } = parseTradeRepublicCsv(example);
    expect(holdingOf(transactions).lastActivityDate).toBe("2025-03-10");
    const onlyIncome = [tx({ kind: "income", shares: 0, amount: 5, date: "2025-05-05" })];
    expect(holdingOf(onlyIncome).lastActivityDate).toBe("2025-05-05");
  });
});

describe("Beispielexport", () => {
  const { transactions } = parseTradeRepublicCsv(example);

  it("rechnet Fonds, Erträge, Korrekturen und Steuerbuchungen", () => {
    const fund = holdingOf(transactions, "IE0000000001");
    expect(fund.shares).toBeCloseTo(2.75, 10);
    expect(fund.costEur).toBeCloseTo(277, 10);
    expect(fund.incomeEur).toBeCloseTo(1.54, 10);
    expect(fund.orders).toBe(2);
    // 0,72 Dividende, 0,29 davon zurückgebucht, 0,10 Ausgleichszahlung.
    expect(holdingOf(transactions).incomeEur).toBeCloseTo(0.53, 10);
  });

  it("macht aus 0,045566 plus 0,410094 Stück zehnmal so viele bei gleichen Kosten", () => {
    const stock = holdingOf(transactions);
    expect(stock.shares).toBeCloseTo(0.45566, 10);
    expect(stock.costEur).toBeCloseTo(51.12, 10);
    expect(stock.lastTradePriceEur).toBeCloseTo(110, 6);
  });

  it("bringt eine getilgte Anleihe mit zwei Zeilen auf null", () => {
    const bond = holdingOf(transactions, "AT0000000003");
    expect(bond.shares).toBe(0);
    expect(bond.costEur).toBe(0);
    expect(bond.realizedEur).toBeCloseTo(3200 - 96.33 - 2850.71, 9);
    expect(bond.incomeEur).toBeCloseTo(46.4, 10);
  });

  it("rechnet Optionsschein, Krypto und private Märkte", () => {
    expect(holdingOf(transactions, "DE0000000004").realizedEur).toBeCloseTo(-50.9, 10);
    const crypto = holdingOf(transactions, "BTC");
    expect(crypto.shares).toBeCloseTo(0.001, 12);
    expect(crypto.costEur).toBeCloseTo(80.5, 10);
    expect(crypto.realizedEur).toBeCloseTo(6.3, 10);
    const fund = holdingOf(transactions, "LU0000000005");
    expect(fund.shares).toBeCloseTo(6, 10);
    expect(fund.costEur).toBeCloseTo(60.6, 10);
    expect(fund.realizedEur).toBeCloseTo(3.6, 10);
  });

  it("nimmt bei einer Einbuchung den angegebenen Kurs als Kosten", () => {
    expect(holdingOf(transactions, "US0000000006")).toMatchObject({ shares: 1, costEur: 12.5 });
    expect(holdingOf(transactions, "NL0000000008")).toMatchObject({ shares: 2, costEur: 0 });
  });

  it("zeigt den stornierten Kauf nirgends an", () => {
    const { open, closed } = buildHoldings(transactions);
    expect([...open, ...closed].some((h) => h.symbol === "DE0000000007")).toBe(false);
  });
});

describe("mergeTransactions", () => {
  it("führt überlappende Exporte ohne Doppelte zusammen", () => {
    const rows = ["01", "02", "03", "04"].map((month) =>
      row({ datetime: `2025-${month}-05T10:00:00Z`, transaction_id: `id-${month}` }),
    );
    const all = parseTradeRepublicCsv(csv(rows)).transactions;
    const early = parseTradeRepublicCsv(csv(rows.slice(0, 3))).transactions;
    const late = parseTradeRepublicCsv(csv(rows.slice(1))).transactions;
    expect(mergeTransactions(early, late)).toEqual(all);
    expect(mergeTransactions(late, early)).toEqual(all);
    expect(mergeTransactions(all, all)).toEqual(all);
  });

  it("bleibt auch ohne Kennungen und bei getrennter Tilgung stabil", () => {
    const lines = example.trimEnd().split("\n").map((line) => line.replace(/00000000-0000-4000-8000-\d+/, ""));
    const [head, ...body] = lines;
    // Der Schnitt liegt genau zwischen der Ausbuchung der Anleihe und ihrer Gutschrift.
    const early = body.filter((line) => line.slice(1, 11) <= "2025-09-15");
    const late = body.filter((line) => line.slice(1, 11) >= "2025-05-01");
    const parse = (rows: string[]) => parseTradeRepublicCsv([head, ...rows].join("\n")).transactions;
    const merged = mergeTransactions(parse(early), parse(late));
    expect(merged).toEqual(parse(body));
    expect(buildHoldings(merged)).toEqual(buildHoldings(parse(body)));
  });

  it("verändert die Eingaben nicht", () => {
    const a = Object.freeze([tx({ date: "2025-02-01" }), tx({ date: "2025-01-01" })]);
    expect(mergeTransactions(a, []).map((entry) => entry.date)).toEqual(["2025-01-01", "2025-02-01"]);
    expect(a[0]!.date).toBe("2025-02-01");
  });
});

describe("groupOrders", () => {
  it("fasst ganze Stücke und Bruchteil mit einer Gebühr zusammen", () => {
    const orders = groupOrders([
      tx({ datetime: "2025-01-07T09:15:00.000Z", shares: 2, amount: -80, fee: -1 }),
      tx({ datetime: "2025-01-07T09:15:01.000Z", shares: 0.5, amount: -20 }),
    ]);
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ amountEur: 100, feeEur: 1, shares: 2.5 });
  });

  it("trennt Orders mit eigener Gebühr, großem Abstand oder Sparplan", () => {
    const at = (time: string, values: Partial<DepotTransaction>) =>
      tx({ datetime: `2025-01-07T${time}:00.000Z`, ...values });
    expect(groupOrders([at("09:00", { fee: -1 }), at("09:01", { fee: -1 })])).toHaveLength(2);
    expect(groupOrders([at("09:00", { fee: -1 }), at("09:11", {})])).toHaveLength(2);
    expect(groupOrders([at("09:00", { fee: -1 }), at("09:01", { savingsPlan: true })])).toHaveLength(2);
  });
});
