/**
 * Datenvertrag zwischen der täglichen Pipeline (GitHub Actions) und der Web-App.
 * Alle Geldwerte in Euro, alle Prozentwerte als Prozentzahl (12.5 = 12,5 %).
 * Zeitpunkte als ISO-8601 in UTC, Kalendertage als YYYY-MM-DD (Europe/Vienna).
 */

export const SCHEMA_VERSION = 1 as const;

export type Group = "core" | "tech" | "dividend" | "small";
export type RiskLevel = "niedrig" | "mittel" | "hoch";
export type Signal = "stark" | "mittel" | "schwach";

/** Eintrag in config/universe.json: Kandidat für die Aktie des Tages. */
export interface UniverseStock {
  /** ISIN der Aktie, wie man sie bei Trade Republic findet. */
  isin: string;
  /** US-Kürzel, unter dem Finnhub die Aktie kennt. */
  symbol: string;
  name: string;
  groups: Group[];
  sector: string;
  country: string;
  /** Suchbegriffe für Schlagzeilen, ohne mehrdeutige Alltagswörter. */
  aliases: string[];
}

/**
 * Eintrag in config/instruments.json: ETFs und Titel außerhalb der Auswahl.
 * Sie liefern nur Kurse fürs Depot und werden nie Aktie des Tages.
 */
export interface Instrument {
  isin: string;
  name: string;
  kind: "etf" | "stock";
  provider: "finnhub" | "alphavantage";
  /** Kürzel beim Anbieter, z. B. "VGLA.DEX" bei Alpha Vantage. */
  symbol: string;
  currency: "EUR" | "USD";
  /** Nur ETFs: laufende Kosten in Prozent pro Jahr. */
  ter?: number;
  /** Nur ETFs: was der Fonds abdeckt. */
  exposure?: EtfExposure;
}

export type EtfExposure =
  | "welt-all-cap"
  | "welt"
  | "industrielaender"
  | "schwellenlaender"
  | "usa"
  | "europa"
  | "themen"
  | "anleihen";

export interface AnalystView {
  strongBuy: number;
  buy: number;
  hold: number;
  sell: number;
  strongSell: number;
  total: number;
  /** -100 (alle strong sell) bis +100 (alle strong buy). */
  consensus: number;
  period: string;
}

export interface Quote {
  isin: string;
  symbol: string;
  name: string;
  priceEur: number;
  changePct: number | null;
  /** Kalendertag des Kurses. */
  asOf: string;
  source: "finnhub" | "alphavantage";
  analyst: AnalystView | null;
  sector?: string;
  country?: string;
  risk?: RiskLevel;
  /** Gesamtpunktzahl aus der Tagesauswertung, falls im Universum. */
  score?: number;
}

export interface NewsItem {
  id: string;
  sourceId: string;
  sourceName: string;
  title: string;
  url: string;
  publishedAt: string;
  language: "de" | "en";
  /** -100 bis +100, aus Regeln oder KI. */
  sentiment: number;
  /** ISINs aus dem Universum, die in der Schlagzeile vorkommen. */
  isins: string[];
}

export interface NewsTopic {
  headline: string;
  /** Eigene Zusammenfassung in 1 bis 3 Sätzen, nie kopierter Artikeltext. Null ohne KI. */
  summary: string | null;
  /** Warum das für Anleger wichtig ist. Null ohne KI. */
  whyItMatters: string | null;
  sentiment: number;
  /** IDs aus DailyReport.news. */
  newsIds: string[];
}

export interface SourceStatus {
  id: string;
  name: string;
  url: string;
  ok: boolean;
  itemCount: number;
  error: string | null;
}

export interface ScorePart {
  key: "news" | "analysts" | "trend" | "fundamentals";
  label: string;
  /** 0 bis 100. Null heißt: keine Daten, Gewicht wird auf die anderen Teile verteilt. */
  value: number | null;
  weight: number;
  explanation: string;
}

export interface StockScore {
  isin: string;
  symbol: string;
  name: string;
  groups: Group[];
  sector: string;
  country: string;
  total: number;
  parts: ScorePart[];
  riskPenalty: number;
  risk: RiskLevel;
}

export interface DailyPick extends StockScore {
  priceEur: number;
  priceAsOf: string;
  signal: Signal;
  /** Kurze Begründungen auf Deutsch, aus den Daten abgeleitet. */
  pros: string[];
  cons: string[];
  analyst: AnalystView | null;
  newsIds: string[];
  metrics: {
    marketCapEurBn: number | null;
    peRatio: number | null;
    dividendYieldPct: number | null;
    return13WeekPct: number | null;
    return52WeekPct: number | null;
    beta: number | null;
  };
}

/** Frühere Tagesaktien samt ehrlicher Bilanz gegen den S&P 500 (SPY). */
export interface PickHistoryEntry {
  date: string;
  isin: string;
  symbol: string;
  name: string;
  signal: Signal;
  total: number;
  priceEurAtPick: number;
  benchmarkEurAtPick: number | null;
  latestPriceEur: number | null;
  latestBenchmarkEur: number | null;
}

export interface DailyReport {
  schemaVersion: typeof SCHEMA_VERSION;
  /** true nur bei den mitgelieferten Beispieldaten. */
  demo: boolean;
  date: string;
  generatedAt: string;
  summaryMode: "ki" | "regeln";
  /** Ein bis zwei Sätze zur Lage. */
  marketMood: { score: number; text: string };
  topics: NewsTopic[];
  news: NewsItem[];
  sources: SourceStatus[];
  pick: DailyPick | null;
  /** Plätze 2 bis 4. */
  runnersUp: StockScore[];
  history: PickHistoryEntry[];
  /** Kurse fürs Depot, Schlüssel ist die ISIN. */
  quotes: Record<string, Quote>;
  fx: { usdPerEur: number; asOf: string } | null;
  /** Lesbare Hinweise auf fehlende Daten. */
  warnings: string[];
}

/** Verschlüsselte Hülle, wie sie in public/data/latest.enc.json liegt. */
export interface EncryptedEnvelope {
  v: 1;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}
