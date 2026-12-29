import { describe, expect, it } from "vitest";
import example from "./fixtures/beispiel-export.csv?raw";
import { csv, row } from "./fixtures/build.ts";
import {
  buildSnapshot,
  DepotParseError,
  findGaps,
  mergeTransactions,
  parseTradeRepublicCsv,
} from "./index.ts";
import type { ParseResult } from "./types.ts";

function messageOf(text: string): string {
  try {
    parseTradeRepublicCsv(text);
  } catch (error) {
    expect(error).toBeInstanceOf(DepotParseError);
    return (error as Error).message;
  }
  throw new Error("Es wurde kein Fehler geworfen.");
}

const only = (result: ParseResult) => {
  expect(result.transactions).toHaveLength(1);
  return result.transactions[0]!;
};

describe("Beispielexport", () => {
  const result = parseTradeRepublicCsv(example);
  const kinds = (symbol: string) =>
    result.transactions.filter((tx) => tx.symbol === symbol).map((tx) => tx.kind);

  it("übernimmt alle Wertpapierbuchungen und zählt die Kontobewegungen", () => {
    expect(result.transactions).toHaveLength(27);
    expect(result.ignoredCashRows).toBe(4);
  });

  it("ordnet jede Buchungsart richtig zu", () => {
    expect(kinds("IE0000000001")).toEqual([
      "buy",
      "buy",
      "buy",
      "income",
      "income",
      "income",
      "income",
    ]);
    expect(kinds("AT0000000002")).toEqual(["buy", "split", "income", "income", "income"]);
    expect(kinds("AT0000000003")).toEqual(["buy", "income", "removal", "removal"]);
    expect(kinds("DE0000000004")).toEqual(["buy", "removal", "removal"]);
    expect(kinds("BTC")).toEqual(["buy", "sell"]);
    expect(kinds("LU0000000005")).toEqual(["buy", "sell"]);
    expect(kinds("US0000000006")).toEqual(["receipt"]);
    expect(kinds("DE0000000007")).toEqual(["buy", "buy"]);
    expect(kinds("NL0000000008")).toEqual(["receipt"]);
  });

  it("ändert den Bestand nie durch Erträge oder Gutschriften", () => {
    const informative = result.transactions.filter(
      (tx) => tx.kind === "income" || (tx.kind === "removal" && tx.amount !== 0),
    );
    expect(informative).toHaveLength(10);
    expect(informative.every((tx) => tx.shares === 0)).toBe(true);
  });

  it("sortiert nach Zeitpunkt und behält die Kennungen", () => {
    const times = result.transactions.map((tx) => tx.datetime);
    expect(times).toEqual([...times].sort());
    expect(result.transactions[0]!.id).toMatch(/^00000000-0000-4000-8000-000000000003:/);
  });

  it("erkennt Sparpläne", () => {
    expect(result.transactions.filter((tx) => tx.savingsPlan).map((tx) => tx.date)).toEqual([
      "2025-02-03",
    ]);
  });

  it("weist auf Storno, Einbuchung, Kapitalmaßnahme und unbekannte Buchungsart hin", () => {
    expect(result.warnings).toHaveLength(4);
    const text = result.warnings.join("\n");
    expect(text).toMatch(/Kauf von Storno SE wurde am 10\.06\.2025 storniert/);
    expect(text).toMatch(/Geschenk Inc\. wurde am 05\.06\.2025 ohne Kauf eingebucht/);
    expect(text).toMatch(/SPIN_OFF bei Abspaltung NV am 05\.07\.2025/);
    expect(text).toMatch(/ZUKUNFTSART, Beispiel Welt ETF, am 08\.01\.2026/);
  });
});

describe("Dateiformat", () => {
  const plain = parseTradeRepublicCsv(example);

  it("liest BOM und CRLF", () => {
    expect(parseTradeRepublicCsv(`\uFEFF${example.replaceAll("\n", "\r\n")}`)).toEqual(plain);
  });

  it("liest Semikolon als Trennzeichen, auch mit Dezimalkomma", () => {
    const rows = [row({ shares: "0,5", price: "1.234,56", amount: "-617,28", fee: "-1,00" })];
    const tx = only(parseTradeRepublicCsv(csv(rows, { delimiter: ";" })));
    expect(tx).toMatchObject({ shares: 0.5, price: 1234.56, amount: -617.28, fee: -1 });
  });

  it("findet Spalten über den Namen, nicht über die Position", () => {
    const text = [
      "transaction_id,tax,fee,amount,price,shares,symbol,name,asset_class,type,category,date,datetime,neu",
      "abc,0.00,-1.00,-50.00,25.00,2,DE0000000009,Dreh AG,STOCK,BUY,TRADING,2025-03-03,2025-03-03T10:00:00Z,x",
    ].join("\n");
    expect(only(parseTradeRepublicCsv(text))).toMatchObject({
      id: expect.stringMatching(/^abc:[0-9a-f]{28}$/),
      symbol: "DE0000000009",
      shares: 2,
      fee: -1,
    });
  });

  it("verträgt leere Zeilen am Ende", () => {
    expect(parseTradeRepublicCsv(`${csv([row()])}\n\r\n`).transactions).toHaveLength(1);
  });

  it("akzeptiert einen leeren Export mit Hinweis", () => {
    const result = parseTradeRepublicCsv(csv([]));
    expect(result.transactions).toEqual([]);
    expect(result.warnings).toEqual(["Der Export enthält noch keine Buchungen."]);
  });

  it("erklärt bei falschen Dateien, wo der Export liegt", () => {
    const location = /Profil, Kontoauszüge, Transaktionsexport/;
    for (const text of ["", "a,b\n1,2", "%PDF-1.7 ...", "Hallo Welt"]) {
      expect(messageOf(text)).toMatch(location);
    }
    expect(messageOf("%PDF-1.7")).toMatch(/PDF/);
  });

  it("nennt einzelne fehlende Spalten, aber keinen Inhalt der Datei", () => {
    const message = messageOf(csv([row({ name: "Geheim" })]).replace('"shares"', '"Max Beispiel"'));
    expect(message).toMatch(/fehlen Spalten: shares/);
    expect(message).not.toMatch(/Geheim|Beispiel/);
  });

  it("überspringt kaputte Zeilen und unlesbare Zahlen mit Hinweis", () => {
    const text = `${csv([row(), row({ amount: "abc" }), row({ datetime: "x", date: "2025-02-31" })])}"nur","drei","Felder"\n`;
    const result = parseTradeRepublicCsv(text);
    expect(result.transactions).toHaveLength(1);
    expect(result.warnings.join("\n")).toMatch(/falsche Zahl von Spalten/);
    expect(result.warnings.join("\n")).toMatch(/vom 03\.03\.2025 enthält eine unlesbare oder unmögliche Zahl/);
    expect(result.warnings.join("\n")).toMatch(/kein lesbares Datum/);
  });

  it("überspringt unendliche und unmöglich große Zahlen", () => {
    for (const column of ["shares", "price", "amount", "fee", "tax"] as const) {
      for (const value of ["1e400", "-1e400", "1000000000001"]) {
        const result = parseTradeRepublicCsv(csv([row(), row({ [column]: value })]));
        expect(result.transactions).toHaveLength(1);
        expect(result.warnings).toEqual([
          "Eine Buchung vom 03.03.2025 enthält eine unlesbare oder unmögliche Zahl und wurde übersprungen.",
        ]);
        // Unendlich würde beim Speichern zu null und machte das Depot unlesbar.
        expect(JSON.parse(JSON.stringify(result))).toEqual(result);
      }
    }
    const limit = parseTradeRepublicCsv(csv([row({ shares: "1e12" })]));
    expect(only(limit).shares).toBe(1e12);
    const unknownCash = parseTradeRepublicCsv(csv([row({ category: "CASH", type: "NEU", shares: "1e400" })]));
    expect(unknownCash.warnings[0]).toMatch(/unmögliche Zahl/);
  });
});

describe("Kennungen", () => {
  it("baut ohne transaction_id in jedem Export dieselbe Kennung", () => {
    const rows = [row(), row({ datetime: "2025-04-03T10:00:00Z" })];
    const [first, second] = parseTradeRepublicCsv(csv(rows)).transactions;
    const again = parseTradeRepublicCsv(csv([rows[1]!, rows[0]!])).transactions;
    expect(again.map((tx) => tx.id)).toEqual([first!.id, second!.id]);
    expect(first!.id).not.toBe(second!.id);
  });

  it("behält gleiche Zeilen ohne Kennung und verwirft echte Doppelte mit Kennung", () => {
    expect(parseTradeRepublicCsv(csv([row(), row()])).transactions).toHaveLength(2);
    const same = row({ transaction_id: "gleich" });
    expect(parseTradeRepublicCsv(csv([same, same])).transactions).toHaveLength(1);
  });

  it("verliert keine Zeile, wenn zwei Teile dieselbe Kennung tragen", () => {
    const whole = row({ transaction_id: "order-1", shares: "2", amount: "-200", fee: "-1" });
    const part = row({ transaction_id: "order-1", shares: "0.5", amount: "-50" });
    const ids = (rows: Parameters<typeof csv>[0]) =>
      parseTradeRepublicCsv(csv(rows)).transactions.map((tx) => tx.id);
    expect(new Set(ids([whole, part])).size).toBe(2);
    expect(ids([part, whole])).toEqual(ids([whole, part]));
  });

  it("verliert keine gleich große Teilausführung, wenn nur eine die Gebühr trägt", () => {
    const parts = [row({ transaction_id: "order-2", fee: "-1" }), row({ transaction_id: "order-2" })];
    const { transactions } = parseTradeRepublicCsv(csv(parts));
    expect(new Set(transactions.map((tx) => tx.id)).size).toBe(2);
  });

  it("holt eine getilgte Anleihe mit gemeinsamer Kennung nicht durch einen Teilexport zurück", () => {
    const bond = { asset_class: "BOND", name: "Beispielstaat 2025", price: "", transaction_id: "tilgung" };
    const buy = row({ asset_class: "BOND", datetime: "2025-01-01T10:00:00Z", transaction_id: "kauf" });
    const booking = row({ ...bond, category: "CORPORATE_ACTION", type: "FINAL_MATURITY", shares: "-1", amount: "" });
    const credit = row({
      ...bond,
      category: "CASH",
      type: "FINAL_MATURITY",
      amount: "120",
      datetime: "2025-03-04T10:00:00Z",
    });
    const parse = (rows: Parameters<typeof csv>[0]) => parseTradeRepublicCsv(csv(rows)).transactions;
    const full = parse([buy, booking, credit]);
    expect(full).toHaveLength(3);
    for (const partial of [[credit], [booking], [buy, booking]]) {
      for (const merged of [
        mergeTransactions(full, parse(partial)),
        mergeTransactions(parse(partial), full),
      ]) {
        expect(merged).toEqual(full);
        const { holdings, closed } = buildSnapshot(merged, {}, [], {});
        expect(holdings).toEqual([]);
        expect(closed[0]!.realizedEur).toBeCloseTo(20, 9);
      }
    }
    expect(mergeTransactions(parse([buy, booking]), parse([credit]))).toEqual(full);
  });
});

describe("Sonderfälle bei Buchungen", () => {
  it("rät nicht bei widersprüchlichen Angaben", () => {
    const result = parseTradeRepublicCsv(
      csv([
        row({ type: "SELL", shares: "1", amount: "-100" }),
        row({ type: "SELL", shares: "", amount: "100" }),
        row({ category: "CORPORATE_ACTION", type: "FINAL_MATURITY", shares: "5" }),
        row({ category: "DELIVERY", type: "OUTBOUND", shares: "-5" }),
        row({ symbol: "" }),
      ]),
    );
    expect(result.transactions).toEqual([]);
    expect(result.warnings.filter((w) => /Bestand wurde nicht verändert/.test(w))).toHaveLength(5);
  });

  it("erkennt einen Verkauf am Geldzufluss, auch wenn das Minus fehlt", () => {
    const rows = [row({ shares: "3", amount: "-300" }), row({ type: "SELL", amount: "100" })];
    expect(parseTradeRepublicCsv(csv(rows)).transactions.map((tx) => tx.shares)).toEqual([3, -1]);
  });

  it("rechnet einen fehlenden Kaufbetrag aus Stückzahl und Kurs", () => {
    const result = parseTradeRepublicCsv(csv([row({ shares: "2", amount: "" })]));
    expect(only(result).amount).toBe(-200);
    expect(result.warnings[0]).toMatch(/fehlt am 03\.03\.2025 der Betrag/);
  });

  it("zählt bei Steuerbuchungen nur die Steuer", () => {
    const result = parseTradeRepublicCsv(
      csv([row({ category: "CASH", type: "EARNINGS", amount: "12.00", tax: "-0.35" })]),
    );
    expect(only(result)).toMatchObject({ kind: "income", amount: 0, tax: -0.35, shares: 0 });
  });

  it("meldet Tilgungen, bei denen eine der zwei Zeilen fehlt", () => {
    const bond = { asset_class: "BOND", name: "Beispielstaat 2025", price: "", type: "FINAL_MATURITY" };
    const booking = row({ ...bond, category: "CORPORATE_ACTION", shares: "-1", amount: "" });
    const credit = row({ ...bond, category: "CASH", shares: "1", amount: "100" });
    const buy = row({ datetime: "2025-01-01T10:00:00Z" });
    const text = (rows: Parameters<typeof csv>[0]) =>
      parseTradeRepublicCsv(csv(rows)).warnings.join("\n");
    expect(text([buy, booking])).toMatch(/Gutschrift dazu fehlt/);
    expect(text([buy, credit])).toMatch(/Ausbuchung der Stücke fehlt/);
    expect(text([buy, booking, credit])).toBe("");
  });

  it("zählt den Tilgungsbetrag nur einmal, auch über zwei Exporte hinweg", () => {
    const bond = { asset_class: "BOND", price: "", amount: "120" };
    const rows = [
      row({ datetime: "2025-01-01T10:00:00Z", asset_class: "BOND" }),
      row({ ...bond, category: "CORPORATE_ACTION", type: "REDEMPTION", shares: "-1" }),
      row({ ...bond, category: "CASH", type: "TILG", datetime: "2025-03-04T10:00:00Z" }),
    ];
    const parse = (part: typeof rows) => parseTradeRepublicCsv(csv(part)).transactions;
    for (const transactions of [
      parse(rows),
      mergeTransactions(parse(rows.slice(0, 2)), parse(rows.slice(2))),
    ]) {
      expect(buildSnapshot(transactions, {}, [], {}).closed[0]!.realizedEur).toBeCloseTo(20, 9);
    }
  });

  it("meldet fehlende Käufe erst für das ganze Depot, nicht für einen Teilexport", () => {
    const buy = row({ shares: "2", amount: "-200" });
    const sell = row({ type: "SELL", shares: "-1", amount: "120", datetime: "2025-04-01T10:00:00Z" });
    const stored = parseTradeRepublicCsv(csv([buy])).transactions;
    const partial = parseTradeRepublicCsv(csv([sell]));
    expect(partial.warnings).toEqual([]);
    expect(findGaps(mergeTransactions(stored, partial.transactions))).toEqual([]);
    expect(findGaps(partial.transactions)).toEqual([
      "Bei Musterwerk AG gehen mehr Stücke ab, als vorher gekauft wurden. Vermutlich fehlt der Anfang des Exports. Wähle am besten den gesamten Zeitraum.",
    ]);
    expect(findGaps(parseTradeRepublicCsv(example).transactions)).toEqual([]);
  });

  it("fasst gleiche Hinweise zusammen", () => {
    const days = ["01", "02", "03", "04", "05"];
    const { warnings } = parseTradeRepublicCsv(
      csv(days.map((d) => row({ type: "NEU", datetime: `2025-03-${d}T10:00:00Z` }))),
    );
    expect(warnings.filter((w) => w.includes("NEU"))).toHaveLength(1);
    expect(warnings.join()).toMatch(/am 01\.03\.2025, 02\.03\.2025, 03\.03\.2025 und 2 weiteren Tagen/);
  });
});

describe("Datenschutz", () => {
  const secrets = {
    counterparty_name: "Max Beispiel",
    counterparty_iban: "AT00 0000 0000 0000 0000",
    payment_reference: "Miete Geheimgasse",
    mcc_code: "5462",
    description: "Zahlung an Bäckerei Erfunden",
  };
  const forbidden =
    /Max|Beispiel|Erika|Erfunden|Bäckerei|Geheimgasse|Miete|Taschengeld|Pizza|5462|00 0000 0000|AT00000000000000|DE00000000000000/i;

  it("lässt aus dem Beispielexport nichts Persönliches durch", () => {
    const text = JSON.stringify(parseTradeRepublicCsv(example));
    for (const secret of [
      "Max Beispiel",
      "Erika",
      "Erfunden",
      "Bäckerei",
      "Taschengeld",
      "Pizza",
      "5462",
      "AT00 0000",
      "DE00 0000",
      "Buy trade",
      "Savings plan",
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it("hält auch böswilligen Zeilen stand", () => {
    const result = parseTradeRepublicCsv(
      csv([
        // Kartenzahlung und Überweisung, die sich als Wertpapier ausgeben.
        row({ ...secrets, category: "CASH", type: "CARD_TRANSACTION", name: "Bäckerei Erfunden" }),
        row({ ...secrets, category: "CASH", type: "TRANSFER_OUTBOUND", name: "Max Beispiel" }),
        row({ ...secrets, category: "CASH", type: "NEUE_ZAHLUNG", name: "Erika Erfunden" }),
        row({ category: "CASH", type: "NEUE_ZAHLUNG", name: "Erika Erfunden", symbol: "" }),
        row({ ...secrets, category: "CASH", type: "MAX_BEISPIEL", name: "Max", symbol: "" }),
        row({ ...secrets, category: "KARTE", type: "X", name: "Max Beispiel", shares: "" }),
        // Persönliche Angaben in Feldern eines echten Kaufs.
        row({ ...secrets, name: "Kauf für Max Beispiel", transaction_id: "Max-Beispiel" }),
        row({ ...secrets, name: "AT000000000000000000", transaction_id: "AT000000000000000000" }),
        row({ ...secrets, symbol: "AT000000000000000000", name: "Max Beispiel" }),
        row({ ...secrets, datetime: "Max Beispiel", date: "Max Beispiel" }),
        row({ ...secrets, amount: "Max Beispiel", currency: "Max Beispiel" }),
        row({ ...secrets, asset_class: "Max Beispiel", currency: "USD" }),
        row({ ...secrets, category: "DELIVERY", type: "FREE_RECEIPT", name: "Max Beispiel" }),
      ]),
    );
    expect(JSON.stringify(result)).not.toMatch(forbidden);
    expect(result.transactions.every((tx) => tx.symbol === "AT0000000002")).toBe(true);
    expect(result.ignoredCashRows).toBe(3);
  });

  it("hält einem Feld mit eingebauten Zeilen und Anführungszeichen stand", () => {
    const attack = 'x"\n"2025-03-03","TRADING","BUY';
    const result = parseTradeRepublicCsv(
      csv([
        row({ ...secrets, category: "CASH", type: "TRANSFER_INBOUND", payment_reference: attack }),
        row(),
      ]),
    );
    expect(result.transactions).toHaveLength(1);
    expect(result.ignoredCashRows).toBe(1);
    expect(JSON.stringify(result)).not.toMatch(forbidden);
  });

  it("gibt nur die vereinbarten Felder weiter", () => {
    const keys = new Set(parseTradeRepublicCsv(example).transactions.flatMap((tx) => Object.keys(tx)));
    expect([...keys].sort()).toEqual(
      [
        "amount",
        "assetClass",
        "date",
        "datetime",
        "fee",
        "id",
        "kind",
        "name",
        "price",
        "savingsPlan",
        "shares",
        "symbol",
        "tax",
      ].sort(),
    );
  });
});
