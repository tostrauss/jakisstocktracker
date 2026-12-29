import { describe, expect, it } from "vitest";
import type { EtfExposure, Instrument, Quote } from "../../shared/types.ts";
import example from "./fixtures/beispiel-export.csv?raw";
import { analyst, etf, position, quoteFor, tx } from "./fixtures/build.ts";
import { buildSnapshot, parseTradeRepublicCsv } from "./index.ts";
import type { AssetClass, DepotTransaction, RatingCheck } from "./types.ts";

interface Setup {
  transactions: DepotTransaction[];
  quotes?: Record<string, Quote>;
  instruments?: Instrument[];
}

const FUND = "IE0000000001";
/** Gleicher Tag wie die erfundenen Kurse, damit sie als aktuell zählen. */
const TODAY = "2025-03-10";

/** Ohne eigene Angabe ist der Fonds ein bekannter Weltfonds. */
function check(
  key: RatingCheck["key"],
  { transactions, quotes = {}, instruments = [etf(FUND, "welt")] }: Setup,
  today = TODAY,
) {
  const { rating } = buildSnapshot(transactions, quotes, instruments, {}, today);
  const found = rating.checks.find((entry) => entry.key === key);
  if (!found) throw new Error(`Prüfung ${key} fehlt`);
  return found;
}

/** Geschützte Leerzeichen stören beim Vergleichen. */
const plain = (text: string) => text.replaceAll("\u00a0", " ");

const fund = (value: number, symbol = FUND) => position(symbol, "FUND", value);
/** Ein breiter Fonds und ein Einzelwert, der genau diesen Anteil am Depot hat. */
const withSingle = (pct: number, assetClass: AssetClass = "STOCK") => [
  fund(100 - pct),
  position("S1", assetClass, pct),
];
const equalStocks = (count: number) =>
  Array.from({ length: count }, (_, i) => position(`S${i}`, "STOCK", 100));

describe("Streuung", () => {
  it("bewertet Einzelwerte nach wirksamer Zahl: gut ab 20, okay ab 10", () => {
    const rate = (count: number) => check("streuung", { transactions: equalStocks(count) });
    expect(rate(20)).toMatchObject({ rating: "gut", score: 70 });
    expect(rate(19).rating).toBe("okay");
    expect(rate(10)).toMatchObject({ rating: "okay", score: 40 });
    expect(rate(9).rating).toBe("achtung");
    expect(rate(1)).toMatchObject({ rating: "achtung", score: 0 });
  });

  it("zählt breite Fonds als gestreut und Themenfonds halb", () => {
    expect(check("streuung", { transactions: [fund(100)] })).toMatchObject({ score: 100 });
    expect(check("streuung", { transactions: withSingle(30) })).toMatchObject({
      rating: "gut",
      score: 70,
    });
    const theme = check("streuung", { transactions: [fund(100)], instruments: [etf(FUND, "themen")] });
    expect(theme).toMatchObject({ rating: "okay", score: 50 });
  });

  it("lobt Fonds ohne Angaben zum Inhalt nicht als breit gestreut", () => {
    for (const instruments of [[], [etf(FUND)]]) {
      const result = check("streuung", { transactions: [fund(100)], instruments });
      expect(result).toMatchObject({
        rating: "okay",
        score: 50,
        finding: "Zu 1 Fonds fehlen Angaben zum Inhalt, er zählt halb.",
      });
    }
    const { score, finding } = check("streuung", {
      transactions: [fund(60), fund(20, "F2"), fund(20, "F3")],
    });
    expect(score).toBe(80);
    expect(plain(finding)).toBe(
      "60,0 % des Depots liegen in breit gestreuten Fonds. Zu 2 Fonds fehlen Angaben zum Inhalt, sie zählen halb.",
    );
  });

  it("zählt Anleihen nicht als Einzelwert", () => {
    const mixed = check("streuung", {
      transactions: [fund(75), position("US0000000001", "BOND", 25)],
    });
    expect(mixed).toMatchObject({ rating: "gut", score: 100 });
    expect(plain(mixed.finding)).toBe(
      "75,0 % des Depots liegen in breit gestreuten Fonds. 25,0 % liegen in Anleihen.",
    );
    const onlyBonds = check("streuung", { transactions: [position("US0000000001", "BOND", 25)] });
    expect(onlyBonds).toMatchObject({ rating: "keine-daten", score: null, weight: 0 });
  });

  it("rechnet ungleiche Größen über den Herfindahl-Index", () => {
    // Anteile 50, 25, 25: 1 / (0,25 + 0,0625 + 0,0625) = 2,67.
    const { finding } = check("streuung", {
      transactions: [
        position("S1", "STOCK", 50),
        position("S2", "STOCK", 25),
        position("S3", "CRYPTO", 25),
      ],
    });
    expect(plain(finding)).toContain("100,0 % verteilen sich auf 3 Einzelwerte");
    expect(finding).toContain("wie 2,7 gleich große Positionen");
  });
});

describe("Größter Einzelwert", () => {
  it.each([
    [5, "gut", 70],
    [5.1, "okay", 69],
    [10, "okay", 40],
    [10.1, "achtung", 39],
    [40, "achtung", 0],
  ])("bewertet %d %% als %s", (pct, rating, score) => {
    for (const assetClass of ["STOCK", "CRYPTO", "DERIVATIVE"] as const) {
      const transactions = withSingle(pct, assetClass);
      expect(check("klumpen", { transactions })).toMatchObject({ rating, score });
    }
  });

  it("nennt Name, Anteil und Betrag und lässt Fonds außen vor", () => {
    const { finding } = check("klumpen", { transactions: [fund(8765.44), position("S1", "STOCK", 1234.56)] });
    expect(plain(finding)).toBe("Der größte Einzelwert ist Name S1 mit 12,3 % des Depots (1.234,56 €).");
    expect(check("klumpen", { transactions: [fund(100)] })).toMatchObject({ rating: "gut", score: 100 });
  });
});

describe("Anleihen", () => {
  const bond = (value: number, symbol = "B1") => position(symbol, "BOND", value);

  it("bekommen allein weder bei Einzelwerten noch bei der Mischung Punkte", () => {
    const transactions = [bond(60), bond(40, "B2")];
    const cluster = check("klumpen", { transactions });
    expect(cluster).toMatchObject({ rating: "keine-daten", score: null, weight: 0 });
    expect(cluster.finding).toContain("Der Export nennt den Herausgeber nicht");
    expect(check("mix", { transactions })).toMatchObject({ rating: "keine-daten", score: null });
  });

  it("nennt die größte Anleihe über 10 %, ohne sie zu bewerten", () => {
    const withStock = check("klumpen", {
      transactions: [fund(65), bond(20), bond(10, "B2"), position("S1", "STOCK", 5)],
    });
    expect(withStock).toMatchObject({ rating: "gut", score: 70 });
    expect(plain(withStock.finding)).toContain(
      "Die größte einzelne Anleihe ist Name B1 mit 20,0 % des Depots. Sie wird nicht bewertet",
    );
    const onlyFund = check("klumpen", { transactions: [fund(80), bond(20)] });
    expect(onlyFund).toMatchObject({ rating: "gut", score: 100 });
    expect(onlyFund.finding).toContain("Name B1");
    expect(check("klumpen", { transactions: [fund(90), bond(10)] }).finding).not.toContain("Anleihe");
  });
});

describe("Mischung", () => {
  it.each([
    [30, "gut", 70],
    [31, "okay", 69],
    [60, "okay", 40],
    [61, "achtung", 39],
    [100, "achtung", 0],
  ])("bewertet %d %% Einzelwerte als %s", (pct, rating, score) => {
    const transactions = pct === 100 ? [position("S1", "STOCK", 1)] : withSingle(pct);
    expect(check("mix", { transactions })).toMatchObject({ rating, score });
  });

  it("stellt Anleihen zu den breiten Fonds und nennt den Rest", () => {
    const { finding } = check("mix", {
      transactions: [
        position("S1", "STOCK", 20),
        position("B1", "BOND", 30),
        fund(40),
        position("P1", "PRIVATE_FUND", 10),
      ],
    });
    expect(plain(finding)).toBe(
      "20,0 % liegen in Einzelaktien, Krypto und Derivaten, 70,0 % in breiten Fonds und Anleihen. 10,0 % zählen zu keiner der beiden Gruppen.",
    );
  });
});

describe("Mischung ohne Angaben", () => {
  it("zählt unbekannte Fonds zu keiner Gruppe", () => {
    const transactions = [fund(50), position("S1", "STOCK", 50)];
    const { finding } = check("mix", { transactions, instruments: [] });
    expect(plain(finding)).toContain("0,0 % in breiten Fonds und Anleihen. 50,0 % zählen zu keiner");
    expect(check("mix", { transactions: [fund(100)], instruments: [] }).rating).toBe("keine-daten");
  });
});

describe("Kosten", () => {
  const orders = (amount: number, fee: number, count = 1) =>
    Array.from({ length: count }, (_, i) =>
      position("S1", "STOCK", amount, { fee: -fee, date: `2025-03-${String(i + 1).padStart(2, "0")}` }),
    );

  it("nennt die teuerste Order mit Betrag und Prozentsatz", () => {
    const { finding } = check("kosten", { transactions: orders(49.5, 1) });
    expect(plain(finding)).toContain(
      "Bei 1 von 1 Order lag die Gebühr über 1 % des Betrags, am höchsten mit 1,00 € auf 49,50 € (2,0 %).",
    );
    expect(plain(finding)).toContain("Auf 49,50 € investiertes Geld kamen 1,00 € Ordergebühren (2,02 %).");
  });

  it("zählt genau 1 % noch nicht als hohe Gebühr", () => {
    expect(check("kosten", { transactions: orders(100, 1) }).finding).toContain("Bei keiner von 1 Order");
    expect(check("kosten", { transactions: orders(99, 1) }).finding).toContain("Bei 1 von 1 Order");
  });

  it("rechnet die Gebühr auf ganze Stücke und Bruchteil zusammen", () => {
    const parts = [
      position("S1", "STOCK", 80, { fee: -1 }),
      position("S1", "STOCK", 30, { datetime: "2025-03-03T10:00:01.000Z" }),
    ];
    expect(check("kosten", { transactions: parts }).finding).toContain("Bei keiner von 1 Order");
  });

  it("gewichtet Gebühren, teure Orders und Fondskosten 40 zu 30 zu 30", () => {
    // Gebühren 0,5 % ergeben 70 Punkte, keine teure Order 100, Fondskosten 0,25 % ergeben 70.
    const instruments = [etf(FUND, "welt", 0.25)];
    const transactions = [position(FUND, "FUND", 200, { fee: -1 })];
    expect(check("kosten", { transactions, instruments }).score).toBe(79);
    // Ohne Fondskosten: (70 x 40 + 100 x 30) / 70 = 82,86.
    expect(check("kosten", { transactions }).score).toBe(83);
  });

  it("trifft die Grenzen zu okay und achtung", () => {
    // Gebühren 3 %, alle Orders teuer: 0 Punkte. Mit Gratis-Orders wird es besser.
    expect(check("kosten", { transactions: orders(33, 1) })).toMatchObject({ rating: "achtung", score: 0 });
    expect(check("kosten", { transactions: orders(100, 1) })).toMatchObject({ rating: "okay", score: 66 });
    expect(check("kosten", { transactions: orders(100, 0) })).toMatchObject({ rating: "gut", score: 100 });
  });

  it("gewichtet Fondskosten nach Wert und nennt die Abdeckung", () => {
    const { finding } = check("kosten", {
      transactions: [fund(75, "F1"), fund(25, "F2"), fund(100, "F3")],
      instruments: [etf("F1", "welt", 0.1), etf("F2", "usa", 0.5)],
    });
    expect(plain(finding)).toContain("im Schnitt 0,20 % pro Jahr (Angaben für 50 % des Fondswerts)");
  });

  it("hat ohne Orders und Fondsangaben keine Daten", () => {
    expect(check("kosten", { transactions: [tx({ kind: "receipt", amount: 0 })] }).rating).toBe("keine-daten");
  });
});

describe("Analystenmeinungen", () => {
  const rate = (consensus: number) =>
    check("analysten", {
      transactions: [position("S1", "STOCK", 100)],
      quotes: { S1: quoteFor("S1", 1, { analyst: analyst(consensus) }) },
    });

  it.each([
    [100, "gut", 100],
    [40, "gut", 70],
    [39, "okay", 69],
    [0, "okay", 40],
    [-1, "achtung", 39],
    [-100, "achtung", 0],
  ])("bewertet einen Schnitt von %d als %s", (consensus, rating, score) => {
    expect(rate(consensus)).toMatchObject({ rating, score });
  });

  it("gewichtet nach Wert und nennt die Abdeckung", () => {
    const { finding } = check("analysten", {
      transactions: [
        position("S1", "STOCK", 60),
        position("S2", "STOCK", 20),
        position("S3", "STOCK", 20),
      ],
      quotes: {
        S1: quoteFor("S1", 1, { analyst: analyst(80) }),
        S2: quoteFor("S2", 1, { analyst: analyst(0) }),
      },
    });
    expect(plain(finding)).toBe(
      "Analystenmeinungen gibt es für 2 von 3 Einzelaktien (80,0 % des Aktienwerts). Der Schnitt liegt bei +60 auf einer Skala von -100 bis +100.",
    );
  });

  it("hat ohne Aktien oder ohne Meinungen keine Daten", () => {
    expect(check("analysten", { transactions: [fund(1)] })).toMatchObject({
      rating: "keine-daten",
      score: null,
      weight: 0,
    });
    expect(check("analysten", { transactions: equalStocks(2) }).rating).toBe("keine-daten");
  });

  it("nennt den Grund, wenn Meinungen wegen eines falschen Kurses wegfallen", () => {
    const { rating, finding } = check("analysten", {
      transactions: [position("S1", "STOCK", 100)],
      quotes: { S1: quoteFor("S1", 9, { analyst: analyst(80) }) },
    });
    expect(rating).toBe("keine-daten");
    expect(finding).toBe(
      "Für 1 Einzelaktie im Depot liegen keine verwendbaren Analystenmeinungen vor. Bei Name S1 passt der gelieferte Kurs nicht zum letzten Handel, deshalb werden die Meinungen dazu nicht verwendet.",
    );
  });
});

describe("Überschneidungen", () => {
  const rate = (parts: [EtfExposure | null, number][], rest = 0) =>
    check("ueberschneidung", {
      transactions: [
        ...parts.map(([, value], i) => fund(value, `F${i}`)),
        ...(rest > 0 ? [position("S1", "STOCK", rest)] : []),
      ],
      instruments: parts.flatMap(([exposure], i) => (exposure ? [etf(`F${i}`, exposure)] : [])),
    });

  it("beschreibt Schwellenländer neben einem Weltfonds als Beobachtung", () => {
    for (const world of ["welt-all-cap", "welt"] as const) {
      const result = rate([[world, 88], ["schwellenlaender", 12]]);
      expect(result.rating).toBe("okay");
      expect(plain(result.finding)).toBe(
        "Name F0 enthält Schwellenländer bereits. Name F1 (12,0 % des Depots) erhöht diesen Anteil. Zusammen sind 12,0 % des Depots auch über einen anderen Fonds abgedeckt. Das kann gewollt sein.",
      );
    }
  });

  it("sieht zwischen Industrieländern und Schwellenländern keine Überschneidung", () => {
    expect(rate([["industrielaender", 70], ["schwellenlaender", 30]])).toMatchObject({
      rating: "gut",
      score: 100,
    });
  });

  it("wird bis 10 % gut, darüber okay und nie schlechter bewertet", () => {
    expect(rate([["welt", 90], ["industrielaender", 10]])).toMatchObject({ rating: "gut", score: 70 });
    expect(rate([["welt", 89], ["industrielaender", 11]])).toMatchObject({ rating: "okay" });
    expect(rate([["welt", 50], ["welt-all-cap", 50]])).toMatchObject({ rating: "okay", score: 40 });
  });

  it("erkennt Regionen im Weltfonds und doppelte Regionalfonds", () => {
    expect(rate([["industrielaender", 95], ["usa", 5]]).finding).toContain("enthält die USA bereits");
    expect(rate([["usa", 60], ["usa", 40]]).finding).toContain("decken alle die USA ab");
    expect(rate([["usa", 60], ["europa", 40]]).score).toBe(100);
  });

  it("hat ohne Fonds oder ohne Angaben keine Daten", () => {
    expect(rate([], 100).rating).toBe("keine-daten");
    expect(rate([[null, 100]]).rating).toBe("keine-daten");
    expect(rate([["welt", 50], [null, 50]]).rating).toBe("keine-daten");
    expect(rate([["welt", 100]])).toMatchObject({ rating: "gut", score: 100 });
  });
});

describe("Aktuelle Kurse", () => {
  const rate = (pct: number) =>
    check("aktualitaet", {
      transactions: [fund(pct), position("S1", "STOCK", 100 - pct)],
      quotes: { [FUND]: quoteFor(FUND, 1) },
    });

  it.each([
    [90, "gut", 70],
    [89, "okay", 69],
    [60, "okay", 40],
    [59, "achtung", 39],
  ])("bewertet %d %% als %s", (pct, rating, score) => {
    expect(rate(pct)).toMatchObject({ rating, score });
  });

  it("zählt Kurse nur bis 14 Tage als aktuell", () => {
    const setup = { transactions: [fund(100)], quotes: { [FUND]: quoteFor(FUND, 1) } };
    expect(check("aktualitaet", setup, "2025-03-24")).toMatchObject({ rating: "gut", score: 100 });
    const old = check("aktualitaet", setup, "2025-03-25");
    expect(old).toMatchObject({ rating: "achtung", score: 0 });
    expect(old.finding).toContain("Bei 1 Position ist der Kurs älter als 14 Tage.");
    expect(old.finding).not.toContain("letzte Handelspreis");
  });

  it("nennt Positionen mit verdächtigem Kurs", () => {
    const { finding, score } = check("aktualitaet", {
      transactions: [fund(100)],
      quotes: { [FUND]: quoteFor(FUND, 9) },
    });
    expect(score).toBe(0);
    expect(finding).toContain(`Bei Name ${FUND} weicht der gelieferte Kurs zu stark ab`);
  });
});

describe("Gesamtnote", () => {
  const full: Setup = {
    transactions: [fund(80), position("S1", "STOCK", 20)],
    quotes: { [FUND]: quoteFor(FUND, 1), S1: quoteFor("S1", 1, { analyst: analyst(50) }) },
    instruments: [etf(FUND, "welt", 0.2)],
  };
  const ratingOf = ({ transactions, quotes = {}, instruments = [] }: Setup) =>
    buildSnapshot(transactions, quotes, instruments, {}, TODAY).rating;
  const weights = (setup: Setup) => ratingOf(setup).checks.map((entry) => entry.weight);

  it("verteilt genau 100 Punkte Gewicht auf die Prüfungen mit Daten", () => {
    expect(weights(full)).toEqual([20, 20, 20, 15, 10, 5, 10]);
    const setups: Setup[] = [
      { transactions: [fund(100)] },
      { transactions: equalStocks(3) },
      { ...full, instruments: [] },
      { transactions: [tx({ kind: "receipt", amount: 0 })] },
      { transactions: [] },
    ];
    for (const setup of setups) {
      expect(weights(setup).reduce((a, b) => a + b, 0)).toBe(100);
    }
    for (const entry of ratingOf(setups[0]!).checks) {
      expect(entry.weight === 0).toBe(entry.score === null);
    }
  });

  it("ist der gewichtete Schnitt der Prüfungen", () => {
    const { score, checks } = ratingOf(full);
    const expected = checks.reduce((total, c) => total + ((c.score ?? 0) * c.weight) / 100, 0);
    expect(Math.abs(score! - expected)).toBeLessThanOrEqual(1);
  });

  it("gibt keine Gesamtnote, wenn weniger als die Hälfte der Gewichte Daten hat", () => {
    // Nur Kosten (15) und aktuelle Kurse (10) lassen sich bei reinen Anleihen prüfen.
    const { score, verdict, checks } = ratingOf({ transactions: [position("B1", "BOND", 100)] });
    expect(score).toBeNull();
    expect(verdict).toMatch(/^Für eine Gesamtnote gibt es zu wenig Daten\./);
    expect(checks.filter((entry) => entry.score !== null).map((entry) => entry.key)).toEqual([
      "kosten",
      "aktualitaet",
    ]);
    // Unbekannter Fonds: Streuung, Einzelwert, Kosten und Kurse ergeben zusammen 65.
    expect(ratingOf({ transactions: [fund(100)] }).score).not.toBeNull();
  });

  it("nennt im Fazit die auffälligen Prüfungen in höchstens zwei Sätzen", () => {
    const { verdict } = ratingOf(full);
    expect(verdict).toBe("Das Depot erfüllt die meisten Regeln dieser Prüfung. Auffällig: Größter Einzelwert.");
    expect(ratingOf({ transactions: [] }).verdict).toBe("Es gibt noch nichts zu prüfen.");
  });

  it("gibt nirgends eine Anweisung oder Prognose und nutzt keine langen Striche", () => {
    const setups: Setup[] = [
      full,
      { transactions: equalStocks(12) },
      { transactions: [position("B1", "BOND", 100)] },
      { transactions: [fund(40), position("B1", "BOND", 60)] },
      { transactions: [fund(50, "F1"), fund(50, "F2")], instruments: [etf("F1", "welt"), etf("F2", "schwellenlaender")] },
      { transactions: parseTradeRepublicCsv(example).transactions },
      { transactions: [] },
    ];
    for (const setup of setups) {
      const { verdict, checks } = ratingOf(setup);
      const text = [verdict, ...checks.flatMap((c) => [c.title, c.finding, c.rule])].join("\n");
      expect(text).not.toMatch(/\b(ver|nach)?kauf(e|en|t)?\b|\bhalten\b|sollte|empf[ei]hl|wird steigen|wird fallen/i);
      expect(text).not.toMatch(/[–—]|undefined|NaN|Infinity/);
    }
  });
});
