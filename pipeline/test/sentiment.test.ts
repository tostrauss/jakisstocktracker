import { describe, expect, it } from "vitest";
import { headlineSentiment } from "../src/sentiment.ts";
import { fixture } from "./helpers.ts";

/** Sprache, Überschrift, erwartetes Vorzeichen. 0 heißt: höchstens 10 Punkte Abstand zur Mitte. */
type Row = ["de" | "en", string, -1 | 0 | 1];
const table = JSON.parse(fixture("headlines.json")) as Row[];

const signOf = (score: number): number => (score > 10 ? 1 : score < -10 ? -1 : 0);

describe("Stimmung von Schlagzeilen", () => {
  it("hat eine Tabelle mit genug Beispielen in beiden Sprachen", () => {
    expect(table.filter(([language]) => language === "de").length).toBeGreaterThan(60);
    expect(table.filter(([language]) => language === "en").length).toBeGreaterThan(60);
  });

  it.each(table)("%s: %s", (language, title, expected) => {
    expect(signOf(headlineSentiment(title, language))).toBe(expected);
  });

  it.each<Row>([
    ["de", "Kein Ende der Krise bei Intel", -1],
    ["de", "Kein Ende der Talfahrt in Sicht", -1],
    ["de", "Siemens Energy mit Auftragsrekord", 1],
    ["en", "Shell stock no longer a buy, says analyst", -1],
    ["de", "Gewinn schrumpft", -1],
    ["de", "Rekordstrafe", -1],
    ["de", "Dividendenkürzung", -1],
    ["en", "Pfizer slashes dividend", -1],
    ["en", "Lilly weight loss drug sales surge", 1],
    ["de", "Aktie stürzt ab", -1],
    ["de", "Aktie knickt ein", -1],
    ["de", "Umsatz eingebrochen", -1],
    ["en", "Stock tanks 12%", -1],
  ])("Fund aus der Prüfung, %s: %s", (language, title, expected) => {
    expect(signOf(headlineSentiment(title, language))).toBe(expected);
  });

  it("verwechselt gleich geschriebene Wörter beider Sprachen nicht", () => {
    expect(headlineSentiment("Apple war gestern im Fokus", "de")).toBe(0);
    expect(headlineSentiment("Im Fall Wirecard entscheidet das Gericht", "de")).toBe(0);
    expect(headlineSentiment("Shares fall as war fears grow", "en")).toBeLessThan(0);
  });

  it("bleibt im Bereich von -100 bis +100", () => {
    const extreme = "crash, fraud, bankrupt, collapse, plunge, lawsuit, recession, crisis, loss";
    expect(headlineSentiment(extreme, "en")).toBeGreaterThanOrEqual(-100);
    expect(headlineSentiment(extreme, "en")).toBeLessThan(-80);
    expect(headlineSentiment("", "de")).toBe(0);
  });
});
