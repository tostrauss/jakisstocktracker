import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { EtfExposure, Group, Instrument, UniverseStock } from "../../shared/types.ts";

export interface FeedConfig {
  id: string;
  name: string;
  url: string;
  /** Startseite der Quelle, die in der App verlinkt wird. */
  homepage: string;
  language: "de" | "en";
  role: "main" | "backup";
  /** Nur Meldungen mit einer dieser Rubriken behalten. */
  includeCategories: string[];
  excludeTitlePatterns: RegExp[];
}

export interface PipelineConfig {
  requiredHealthy: number;
  feeds: FeedConfig[];
  universe: UniverseStock[];
  instruments: Instrument[];
}

/** Anthropic: Die App läuft mit einem Modell dieses Anbieters und darf die Aktie nicht auswählen. */
export const EXCLUDED_FROM_UNIVERSE: ReadonlySet<string> = new Set(["US03703U1079"]);
export const MAX_ALPHAVANTAGE_INSTRUMENTS = 18;
/** Mehr passen nicht ins Tageslimit von 25 Abfragen. */
export const MAX_EXTRA_INSTRUMENTS = 6;

const GROUPS: readonly Group[] = ["core", "tech", "dividend", "small"];
const EXPOSURES: readonly EtfExposure[] = [
  "welt-all-cap",
  "welt",
  "industrielaender",
  "schwellenlaender",
  "usa",
  "europa",
  "themen",
  "anleihen",
];

/** Prüfziffer nach ISO 6166 (Luhn über die in Ziffern umgesetzten Zeichen). */
export function isValidIsin(isin: string): boolean {
  if (!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin)) return false;
  const digits = [...isin].map((c) => String(Number.parseInt(c, 36))).join("");
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const digit = Number(digits[digits.length - 1 - i]);
    const value = i % 2 === 1 ? digit * 2 : digit;
    sum += value > 9 ? value - 9 : value;
  }
  return sum % 10 === 0;
}

type Row = Record<string, unknown>;

function fail(where: string, what: string): never {
  throw new Error(`Fehler in config/${where}: ${what}`);
}

function rows(value: unknown, where: string): Row[] {
  if (!Array.isArray(value)) fail(where, "Es wird eine Liste erwartet.");
  return value.map((entry, i) => {
    if (typeof entry !== "object" || entry === null) fail(where, `Eintrag ${i + 1} ist ungültig.`);
    return entry as Row;
  });
}

function text(row: Row, key: string, where: string): string {
  const value = row[key];
  if (typeof value !== "string" || value.trim() === "") fail(where, `Feld "${key}" fehlt.`);
  return value;
}

function texts(row: Row, key: string, where: string): string[] {
  const value = row[key];
  if (!Array.isArray(value) || !value.every((v) => typeof v === "string" && v.trim() !== "")) {
    fail(where, `Feld "${key}" muss eine Liste aus Texten sein.`);
  }
  return value as string[];
}

function oneOf<T extends string>(value: string, allowed: readonly T[], where: string): T {
  const found = allowed.find((a) => a === value);
  if (found === undefined) fail(where, `"${value}" ist nicht erlaubt.`);
  return found;
}

function httpsUrl(value: string, where: string): string {
  if (!URL.canParse(value) || new URL(value).protocol !== "https:") {
    fail(where, `"${value}" ist keine https-Adresse.`);
  }
  return value;
}

function assertUnique(values: string[], label: string, where: string): void {
  const seen = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) fail(where, `${label} "${value}" kommt doppelt vor.`);
    seen.add(value);
  }
}

export function parseUniverse(raw: unknown): UniverseStock[] {
  const where = "universe.json";
  const list = rows(raw, where).map((row): UniverseStock => {
    const isin = text(row, "isin", where);
    if (!isValidIsin(isin)) fail(where, `ISIN "${isin}" ist ungültig.`);
    if (EXCLUDED_FROM_UNIVERSE.has(isin)) fail(where, `ISIN "${isin}" darf nicht zur Auswahl stehen.`);
    const symbol = text(row, "symbol", where);
    if (!/^[A-Z]{1,5}(\.[A-Z])?$/.test(symbol)) fail(where, `Kürzel "${symbol}" ist ungültig.`);
    const groups = texts(row, "groups", where).map((g) => oneOf(g, GROUPS, where));
    const aliases = texts(row, "aliases", where);
    if (groups.length === 0 || aliases.length === 0) fail(where, `${symbol} ist unvollständig.`);
    return {
      isin,
      symbol,
      name: text(row, "name", where),
      groups,
      sector: text(row, "sector", where),
      country: text(row, "country", where),
      aliases,
    };
  });
  if (list.length === 0) fail(where, "Die Liste ist leer.");
  assertUnique(list.map((s) => s.isin), "ISIN", where);
  assertUnique(list.map((s) => s.symbol), "Kürzel", where);
  return list;
}

export function parseInstruments(raw: unknown): Instrument[] {
  const where = "instruments.json";
  const list = rows(raw, where).map((row): Instrument => {
    const isin = text(row, "isin", where);
    if (!isValidIsin(isin)) fail(where, `ISIN "${isin}" ist ungültig.`);
    const instrument: Instrument = {
      isin,
      name: text(row, "name", where),
      kind: oneOf(text(row, "kind", where), ["etf", "stock"], where),
      provider: oneOf(text(row, "provider", where), ["finnhub", "alphavantage"], where),
      symbol: text(row, "symbol", where),
      currency: oneOf(text(row, "currency", where), ["EUR", "USD"], where),
    };
    if (row.ter !== undefined) {
      if (typeof row.ter !== "number" || row.ter < 0 || row.ter > 5) {
        fail(where, `Kosten bei ${isin} sind ungültig.`);
      }
      instrument.ter = row.ter;
    }
    if (row.exposure !== undefined) {
      instrument.exposure = oneOf(text(row, "exposure", where), EXPOSURES, where);
    }
    return instrument;
  });
  assertUnique(list.map((i) => i.isin), "ISIN", where);
  assertUnique(list.map((i) => i.symbol), "Kürzel", where);
  const alpha = list.filter((i) => i.provider === "alphavantage").length;
  if (alpha > MAX_ALPHAVANTAGE_INSTRUMENTS) {
    fail(where, `Höchstens ${MAX_ALPHAVANTAGE_INSTRUMENTS} Einträge dürfen von Alpha Vantage kommen.`);
  }
  return list;
}

/**
 * Weitere Depottitel aus dem Secret EXTRA_INSTRUMENTS, damit sie nicht im öffentlichen Repo stehen.
 * Aufbau: ISIN:KÜRZEL:WÄHRUNG, mehrere mit Komma getrennt. ".DEX"-artige Kürzel gehen an
 * Alpha Vantage, reine US-Kürzel an Finnhub. Fehlermeldungen nennen nie den Inhalt.
 */
export function parseExtraInstruments(raw: string | undefined): Instrument[] {
  const entries = (raw ?? "")
    .split(/[,\n]/)
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
  if (entries.length > MAX_EXTRA_INSTRUMENTS) {
    throw new Error(`EXTRA_INSTRUMENTS darf höchstens ${MAX_EXTRA_INSTRUMENTS} Titel enthalten.`);
  }
  const list = entries.map((entry, i): Instrument => {
    const [isin = "", symbol = "", currency = "", ...rest] = entry.split(":").map((t) => t.trim());
    const valid =
      rest.length === 0 &&
      isValidIsin(isin) &&
      /^[A-Z0-9]{1,8}(\.[A-Z]{1,4})?$/.test(symbol) &&
      (currency === "EUR" || currency === "USD");
    if (!valid) {
      throw new Error(`EXTRA_INSTRUMENTS: Eintrag ${i + 1} ist ungültig. Aufbau: ISIN:KÜRZEL:EUR`);
    }
    return {
      isin,
      name: isin,
      kind: "stock",
      provider: symbol.includes(".") ? "alphavantage" : "finnhub",
      symbol,
      currency: currency as "EUR" | "USD",
    };
  });
  if (new Set(list.map((i) => i.isin)).size !== list.length) {
    throw new Error("EXTRA_INSTRUMENTS: Eine ISIN kommt doppelt vor.");
  }
  return list;
}

/** Eigene Titel zuerst, damit sie beim Erreichen des Tageslimits nicht ausfallen. */
export function withExtraInstruments(config: PipelineConfig, extra: readonly Instrument[]): PipelineConfig {
  const known = new Set([...config.universe, ...config.instruments].map((entry) => entry.isin));
  return { ...config, instruments: [...extra.filter((i) => !known.has(i.isin)), ...config.instruments] };
}

export function parseFeeds(raw: unknown): { requiredHealthy: number; feeds: FeedConfig[] } {
  const where = "feeds.json";
  if (typeof raw !== "object" || raw === null) fail(where, "Es wird ein Objekt erwartet.");
  const root = raw as Row;
  const requiredHealthy = root.requiredHealthy;
  if (typeof requiredHealthy !== "number" || !Number.isInteger(requiredHealthy) || requiredHealthy < 1) {
    fail(where, 'Feld "requiredHealthy" ist ungültig.');
  }
  const feeds = rows(root.feeds, where).map((row): FeedConfig => {
    const patterns = row.excludeTitlePatterns === undefined ? [] : texts(row, "excludeTitlePatterns", where);
    return {
      id: text(row, "id", where),
      name: text(row, "name", where),
      url: httpsUrl(text(row, "url", where), where),
      homepage: httpsUrl(text(row, "homepage", where), where),
      language: oneOf(text(row, "language", where), ["de", "en"], where),
      role: oneOf(text(row, "role", where), ["main", "backup"], where),
      includeCategories:
        row.includeCategories === undefined ? [] : texts(row, "includeCategories", where),
      excludeTitlePatterns: patterns.map((p) => new RegExp(p, "iu")),
    };
  });
  assertUnique(feeds.map((f) => f.id), "Kennung", where);
  if (feeds.length < requiredHealthy) fail(where, "Es sind zu wenige Quellen eingetragen.");
  return { requiredHealthy, feeds };
}

export async function loadConfig(directory: string): Promise<PipelineConfig> {
  const read = async (file: string): Promise<unknown> => {
    const content = await readFile(join(directory, file), "utf8");
    try {
      return JSON.parse(content) as unknown;
    } catch {
      fail(file, "Die Datei ist kein gültiges JSON.");
    }
  };
  const [feeds, universe, instruments] = await Promise.all([
    read("feeds.json").then(parseFeeds),
    read("universe.json").then(parseUniverse),
    read("instruments.json").then(parseInstruments),
  ]);
  const known = new Set(universe.map((s) => s.isin));
  const twice = instruments.find((i) => known.has(i.isin));
  if (twice) fail("instruments.json", `ISIN "${twice.isin}" steht schon in universe.json.`);
  return { ...feeds, universe, instruments };
}
