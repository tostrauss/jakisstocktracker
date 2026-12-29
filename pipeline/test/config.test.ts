import { describe, expect, it } from "vitest";
import type { Group } from "../../shared/types.ts";
import {
  EXCLUDED_FROM_UNIVERSE,
  isValidIsin,
  loadConfig,
  MAX_ALPHAVANTAGE_INSTRUMENTS,
  MAX_EXTRA_INSTRUMENTS,
  parseExtraInstruments,
  parseFeeds,
  parseInstruments,
  parseUniverse,
  withExtraInstruments,
} from "../src/config.ts";

const config = await loadConfig("config");

describe("Aktienauswahl", () => {
  it("hat gültige und eindeutige ISINs und Kürzel", () => {
    const all = [...config.universe, ...config.instruments];
    expect(all.filter((s) => !isValidIsin(s.isin))).toEqual([]);
    expect(new Set(all.map((s) => s.isin)).size).toBe(all.length);
    expect(new Set(all.map((s) => s.symbol)).size).toBe(all.length);
  });

  it.each<[Group, number]>([
    ["core", 35],
    ["tech", 25],
    ["dividend", 20],
    ["small", 18],
  ])("Gruppe %s hat mindestens %i Aktien", (group, minimum) => {
    expect(config.universe.filter((s) => s.groups.includes(group)).length).toBeGreaterThanOrEqual(minimum);
  });

  it("enthält rund 110 Aktien, darunter mindestens 15 aus Europa", () => {
    expect(config.universe.length).toBeGreaterThanOrEqual(100);
    expect(config.universe.length).toBeLessThanOrEqual(120);
    const overseas = new Set(["USA", "Kanada", "Taiwan"]);
    expect(config.universe.filter((s) => !overseas.has(s.country)).length).toBeGreaterThanOrEqual(15);
  });

  it("führt kleine Werte nur mit US-Sitz, weil sonst der Börsenwert unklar ist", () => {
    expect(config.universe.filter((s) => s.groups.includes("small") && s.country !== "USA")).toEqual([]);
  });

  it("enthält Anthropic nicht und lehnt den Eintrag auch ab", () => {
    expect(EXCLUDED_FROM_UNIVERSE.has("US03703U1079")).toBe(true);
    expect(config.universe.some((s) => EXCLUDED_FROM_UNIVERSE.has(s.isin) || /anthropic/i.test(s.name))).toBe(false);
    const entry = { ...config.universe[0], isin: "US03703U1079", symbol: "ANT" };
    expect(() => parseUniverse([entry])).toThrow(/darf nicht zur Auswahl stehen/);
  });
});

describe("Depotkurse", () => {
  it("bleiben im Tageslimit von Alpha Vantage", () => {
    const alpha = config.instruments.filter((i) => i.provider === "alphavantage");
    expect(alpha.length).toBeLessThanOrEqual(MAX_ALPHAVANTAGE_INSTRUMENTS);
    const template = alpha[0];
    const isins = config.universe.slice(0, 19).map((s) => s.isin);
    const tooMany = isins.map((isin, i) => ({ ...template, isin, symbol: `T${i}.DEX` }));
    expect(() => parseInstruments(tooMany)).toThrow(/Höchstens 18/);
  });

  it("haben bei jedem ETF Kosten und Abdeckung", () => {
    const etfs = config.instruments.filter((i) => i.kind === "etf");
    expect(etfs.length).toBeGreaterThan(5);
    expect(etfs.filter((i) => i.ter === undefined || i.exposure === undefined)).toEqual([]);
  });
});

describe("Nachrichtenquellen", () => {
  it("haben genug Hauptquellen und mindestens eine Reserve", () => {
    expect(config.feeds.filter((f) => f.role === "main").length).toBeGreaterThanOrEqual(config.requiredHealthy);
    expect(config.feeds.filter((f) => f.role === "backup").length).toBeGreaterThanOrEqual(1);
  });

  it("filtern Lebensberatung bei MarketWatch, aber keine Marktberichte", () => {
    const marketwatch = config.feeds.find((f) => f.id === "marketwatch");
    const blocked = (title: string) => marketwatch?.excludeTitlePatterns.some((p) => p.test(title));
    expect(blocked("‘I’m 62 and retired’: Should I sell my house?")).toBe(true);
    expect(blocked("My husband wants a divorce")).toBe(true);
    expect(blocked("‘Magnificent Seven’ stocks lose steam")).toBe(false);
    expect(blocked("Stocks close higher as bond yields fall")).toBe(false);
  });

  it("müssen https verwenden", () => {
    const feed = { id: "a", name: "A", url: "http://a.example/", homepage: "https://a.example/", language: "de", role: "main" };
    expect(() => parseFeeds({ requiredHealthy: 1, feeds: [feed] })).toThrow(/keine https-Adresse/);
  });
});

describe("ISIN-Prüfziffer", () => {
  it("erkennt Tippfehler", () => {
    expect(isValidIsin("US0378331005")).toBe(true);
    expect(isValidIsin("US0378331006")).toBe(false);
    expect(isValidIsin("US0378313005")).toBe(false);
    expect(isValidIsin("US037833100")).toBe(false);
  });
});

describe("Eigene Depottitel aus dem Secret", () => {
  it("liest Einträge und wählt den Anbieter nach dem Kürzel", () => {
    const list = parseExtraInstruments(" DE0007236101:SIE.DEX:EUR ,\nUS0378331005:AAPL:USD,");
    expect(list.map((i) => [i.isin, i.symbol, i.currency, i.provider])).toEqual([
      ["DE0007236101", "SIE.DEX", "EUR", "alphavantage"],
      ["US0378331005", "AAPL", "USD", "finnhub"],
    ]);
    expect(parseExtraInstruments(undefined)).toEqual([]);
  });

  it("nennt in Fehlern nur die Nummer, nie den Inhalt", () => {
    expect(() => parseExtraInstruments("DE0007236101:SIE.DEX:EUR,DE0007236102:GEHEIM.DEX:EUR")).toThrow(
      /^EXTRA_INSTRUMENTS: Eintrag 2 ist ungültig\. Aufbau: ISIN:KÜRZEL:EUR$/,
    );
  });

  it("stellt eigene Titel nach vorn und lässt bekannte weg", () => {
    const known = config.instruments[0]?.isin ?? "";
    const extra = parseExtraInstruments(`${known}:X.DEX:EUR,US0378331005:AAPL:USD,DE000A1EWWW0:ADS.DEX:EUR`);
    const merged = withExtraInstruments({ ...config, universe: [] }, extra).instruments;
    expect(merged.slice(0, 2).map((i) => i.symbol)).toEqual(["AAPL", "ADS.DEX"]);
    expect(merged.length).toBe(config.instruments.length + 2);
  });

  it("passt samt fester Liste ins Tageslimit von Alpha Vantage", () => {
    expect(MAX_ALPHAVANTAGE_INSTRUMENTS + MAX_EXTRA_INSTRUMENTS).toBeLessThanOrEqual(24);
  });
});
