import { beforeAll, describe, expect, it } from "vitest";
import type { UniverseStock } from "../../shared/types.ts";
import { loadConfig } from "../src/config.ts";
import { createMatcher, mentionsCompany, tickersInTitle, type Matcher } from "../src/matching.ts";

let universe: UniverseStock[];
let match: Matcher;
const symbols = (title: string, tickers?: string[]): string[] =>
  match(title, tickers)
    .map((isin) => universe.find((s) => s.isin === isin)?.symbol ?? "?")
    .sort();

beforeAll(async () => {
  universe = (await loadConfig("config")).universe;
  match = createMatcher(universe);
});

describe("Zuordnung von Schlagzeilen", () => {
  it.each<[string, string[]]>([
    ["SAP-Aktie legt zu", ["SAP"]],
    ["Apples neues iPhone", ["AAPL"]],
    ["NVIDIA und Microsoft im Höhenflug", ["MSFT", "NVDA"]],
    ["McDonald’s verkauft mehr Burger", ["MCD"]],
    ["META STOCK jumps", ["META"]],
    ["J&J Snack Foods raises dividend", ["JJSF"]],
    ["Johnson & Johnson hebt Prognose", ["JNJ"]],
    ["Deutsche-Bank-Aktie stürzt ab", ["DB"]],
    ["Gewinn der Deutschen Bank steigt kräftig", ["DB"]],
    ["Novo-Nordisk-Aktie bricht ein", ["NVO"]],
    ["Eli-Lilly-Aktie springt auf Rekordhoch", ["LLY"]],
    ["Target enttäuscht mit Ausblick", ["TGT"]],
    ["Meta to lay off 5% of staff", ["META"]],
    ["Visa verdient mehr als gedacht", ["V"]],
    ["Santander raises guidance", ["SAN"]],
  ])("findet Firmen: %s", (title, expected) => {
    expect(symbols(title)).toEqual(expected);
  });

  it.each([
    "An apple a day",
    "Pineapple exports rise",
    "New visa rules for students",
    "Price target raised again",
    "Metadaten und Datenschutz",
    "START-UPS suchen Geld",
    "Oracle of Omaha buys again",
    "So kosten Reisen weniger",
    "Analyst Price Target Raised To $130",
    "WhatsApp-Betrug: Polizei warnt vor neuer Masche",
    "Betrüger locken Opfer über WhatsApp",
    "Facebook-Post löst Ermittlungen gegen Politiker aus",
    "Zehn Verletzte nach Feuer im Deutsche Bank Park",
    "Amazon rainforest fires worsen",
    "Trump Intel Chief Resigns",
    "Ferrari-Fahrer stirbt bei Unfall auf der A1",
    "Das kleine Alphabet der Geldanlage",
    "Netflix-Serie über Wirecard gewinnt Preis",
    "Santander: Fähre rutscht vor Küste gegen Kai",
    "UPS AND DOWNS OF A VOLATILE YEAR",
    "Unter der Linde: Dorffest zieht Tausende an",
    "GE Vernova stock surges",
    "Merck KGaA steigert Gewinn",
  ])("fällt nicht auf Alltagswörter herein: %s", (title) => {
    expect(symbols(title)).toEqual([]);
  });

  it("nutzt Kürzel aus dem Feed und in Klammern, aber keine nackten Großbuchstaben", () => {
    expect(symbols("Quarterly results are out", ["BRK-B"])).toEqual(["BRK.B"]);
    expect(tickersInTitle("Chipmaker (NASDAQ: NVDA) and $AMD")).toEqual(["NVDA", "AMD"]);
    expect(symbols("LOW COST of living")).toEqual([]);
  });

  it("zählt Banken nicht, wenn sie nur eine Analystenmeinung abgeben", () => {
    expect(symbols("JP Morgan belässt SAP auf 'Overweight'")).toEqual(["SAP"]);
    expect(symbols("Goldman Sachs verdient mehr")).toEqual(["GS"]);
    expect(symbols("JPMorgan cuts Tesla price target")).toEqual(["TSLA"]);
  });

  it.each([
    "Goldman Sachs warnt vor Kursrutsch am Aktienmarkt",
    "Goldman-Sachs-Experten sehen Gold bei 5000 Dollar",
    "JPMorgan warns of recession risk",
    "UBS sees stocks falling 10% next year",
    "Deutsche Bank erwartet DAX-Rally",
    "ING-Studie: Wohnen wird teurer",
    "Ökonomen der Deutschen Bank halten Rezession für möglich",
  ])("erkennt eine Bank, die nur ihre Meinung sagt: %s", (title) => {
    expect(symbols(title)).toEqual([]);
  });

  it.each<[string, string]>([
    ["JPMorgan Chase stock hits record as analysts turn upbeat", "JPM"],
    ["Analysts expect Goldman Sachs earnings to jump", "GS"],
    ["Bank of America downgraded by Odeon", "BAC"],
    ["Deutsche Bank-Aktie: Goldman Sachs senkt Kursziel", "DB"],
  ])("behält Nachrichten über die Bank selbst: %s", (title, symbol) => {
    expect(symbols(title)).toEqual([symbol]);
  });

  it("nimmt bei vielen Kürzeln nur genannte Firmen, sonst die erste", () => {
    expect(symbols("Intel Falls While Nvidia Climbs", ["INTC", "NVDA", "AMD", "WMT"])).toEqual(["INTC", "NVDA"]);
    expect(symbols("Stocks Slump as Chip Makers Retreat", ["NVDA", "AMD", "WMT", "COST"])).toEqual(["NVDA"]);
    expect(symbols("Why Palantir Plunged Today", ["PLTR", "MSFT", "ORCL"])).toEqual(["PLTR"]);
    expect(symbols("Small Caps Rally", ["ZZZZ", "NVDA"])).toEqual([]);
  });

  it("erlaubt bei Firmennachrichten auch sonst mehrdeutige Namen", () => {
    const target = universe.find((s) => s.symbol === "TGT");
    if (!target) throw new Error("Target fehlt in der Auswahl.");
    expect(symbols("Hackers Target Retailers Before Christmas")).toEqual([]);
    expect(mentionsCompany(target, "Hackers Target Retailers Before Christmas")).toBe(false);
    expect(mentionsCompany(target, "Target Reports Strong Holiday Sales")).toBe(true);
    expect(mentionsCompany(target, "Walmart Reports Strong Holiday Sales")).toBe(false);
  });

  it.each<[string, string, boolean]>([
    ["ONON", "Nike Slumps On Weak China Demand", false],
    ["ONON", "Wall Street Bets On Rate Cuts", false],
    ["ONON", "On Holding beats estimates", true],
    ["TGT", "Walmart Price Target Raised To $130", false],
    ["TGT", "Analyst Lifts Nike Price Target After Strong Quarter", false],
    ["TGT", "Why Target Stock Is Falling", true],
    ["V", "H-1B Visa Fee Hike Hits Tech Workers", false],
    ["META", "Meta-Analysis Finds Statins Safe", false],
    ["MRK", "Merck beats estimates", true],
    ["BRK.B", "Berkshire trims Apple stake", true],
    ["AMAT", "AMAT stock falls", true],
    ["JPM", "JPMorgan analysts say buy chips", false],
  ])("prüft Firmennachrichten für %s: %s", (symbol, title, expected) => {
    const stock = universe.find((s) => s.symbol === symbol);
    if (!stock) throw new Error(`${symbol} fehlt in der Auswahl.`);
    expect(mentionsCompany(stock, title)).toBe(expected);
  });
});
