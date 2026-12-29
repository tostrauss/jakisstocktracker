import type { AnalystView } from "../../shared/types.ts";
import { round } from "./format.ts";
import { newYorkDate } from "./dates.ts";
import { HttpError, type HttpClient, type RateLimiter } from "./http.ts";

const BASE = "https://finnhub.io/api/v1";

export interface UsdQuote {
  priceUsd: number;
  changePct: number | null;
  previousCloseUsd: number | null;
  /** Börsentag des Kurses. */
  asOf: string;
}

/** Kennzahlen, jede einzelne darf fehlen. Prozentwerte als Prozentzahl. */
export interface Metrics {
  /** In Millionen, Währung laut Anbieter. Nur bei US-Firmen sicher US-Dollar. */
  marketCapM: number | null;
  pe: number | null;
  dividendYield: number | null;
  beta: number | null;
  high52: number | null;
  low52: number | null;
  return13Week: number | null;
  return26Week: number | null;
  return52Week: number | null;
  vsSp500Week13: number | null;
  roe: number | null;
  netMargin: number | null;
  revenueGrowth: number | null;
}

export interface CompanyHeadline {
  title: string;
  url: string;
  sourceName: string;
  publishedAt: string;
}

/** Der Schlüssel wird abgelehnt. Weitere Abrufe sind sinnlos. */
export class FinnhubAuthError extends Error {
  constructor() {
    super("Finnhub lehnt den Schlüssel FINNHUB_API_KEY ab. Bitte das Secret prüfen.");
    this.name = "FinnhubAuthError";
  }
}

type Row = Record<string, unknown>;

function asRow(value: unknown): Row | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Row) : null;
}

function finite(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function firstFinite(row: Row, keys: readonly string[]): number | null {
  for (const key of keys) {
    const value = finite(row[key]);
    if (value !== null) return value;
  }
  return null;
}

function positive(value: number | null): number | null {
  return value !== null && value > 0 ? value : null;
}

export function parseQuote(raw: unknown): UsdQuote | null {
  const row = asRow(raw);
  const price = positive(finite(row?.c));
  const time = positive(finite(row?.t));
  if (!row || price === null || time === null) return null;
  return {
    priceUsd: price,
    changePct: finite(row.dp),
    previousCloseUsd: positive(finite(row.pc)),
    asOf: newYorkDate(new Date(time * 1000)),
  };
}

export function parseMetrics(raw: unknown): Metrics | null {
  const metric = asRow(asRow(raw)?.metric);
  if (!metric || Object.keys(metric).length === 0) return null;
  return {
    marketCapM: positive(firstFinite(metric, ["marketCapitalization"])),
    pe: firstFinite(metric, ["peTTM", "peBasicExclExtraTTM", "peExclExtraTTM"]),
    dividendYield: firstFinite(metric, ["dividendYieldIndicatedAnnual", "currentDividendYieldTTM"]),
    beta: firstFinite(metric, ["beta"]),
    high52: positive(firstFinite(metric, ["52WeekHigh"])),
    low52: positive(firstFinite(metric, ["52WeekLow"])),
    return13Week: firstFinite(metric, ["13WeekPriceReturnDaily"]),
    return26Week: firstFinite(metric, ["26WeekPriceReturnDaily"]),
    return52Week: firstFinite(metric, ["52WeekPriceReturnDaily"]),
    vsSp500Week13: firstFinite(metric, ["priceRelativeToS&P50013Week"]),
    roe: firstFinite(metric, ["roeTTM"]),
    netMargin: firstFinite(metric, ["netProfitMarginTTM"]),
    revenueGrowth: firstFinite(metric, ["revenueGrowthTTMYoy"]),
  };
}

/** Konsens von -100 bis +100: (2 * strongBuy + buy - sell - 2 * strongSell) / (2 * n) * 100. */
export function consensusOf(v: Pick<AnalystView, "strongBuy" | "buy" | "hold" | "sell" | "strongSell">): number {
  const total = v.strongBuy + v.buy + v.hold + v.sell + v.strongSell;
  if (total === 0) return 0;
  return round(((2 * v.strongBuy + v.buy - v.sell - 2 * v.strongSell) / (2 * total)) * 100);
}

export function parseRecommendations(raw: unknown): AnalystView | null {
  if (!Array.isArray(raw)) return null;
  const count = (value: unknown): number => {
    const n = finite(value);
    return n !== null && n >= 0 ? Math.round(n) : 0;
  };
  const views = raw.flatMap((entry): AnalystView[] => {
    const row = asRow(entry);
    if (!row || typeof row.period !== "string") return [];
    const counts = {
      strongBuy: count(row.strongBuy),
      buy: count(row.buy),
      hold: count(row.hold),
      sell: count(row.sell),
      strongSell: count(row.strongSell),
    };
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    if (total === 0) return [];
    return [{ ...counts, total, consensus: consensusOf(counts), period: row.period }];
  });
  return views.sort((a, b) => b.period.localeCompare(a.period))[0] ?? null;
}

export function parseCompanyNews(raw: unknown): CompanyHeadline[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry): CompanyHeadline[] => {
    const row = asRow(entry);
    const time = positive(finite(row?.datetime));
    if (!row || time === null) return [];
    if (typeof row.headline !== "string" || typeof row.url !== "string") return [];
    return [
      {
        title: row.headline,
        url: row.url,
        sourceName: typeof row.source === "string" && row.source.trim() !== "" ? row.source : "Finnhub",
        publishedAt: new Date(time * 1000).toISOString(),
      },
    ];
  });
}

export class FinnhubClient {
  readonly #http: HttpClient;
  readonly #key: string;
  readonly #limiter: RateLimiter;

  constructor(http: HttpClient, key: string, limiter: RateLimiter) {
    this.#http = http;
    this.#key = key;
    this.#limiter = limiter;
  }

  async quote(symbol: string): Promise<UsdQuote | null> {
    return parseQuote(await this.#get("/quote", { symbol }));
  }

  async metrics(symbol: string): Promise<Metrics | null> {
    return parseMetrics(await this.#get("/stock/metric", { symbol, metric: "all" }));
  }

  async analysts(symbol: string): Promise<AnalystView | null> {
    return parseRecommendations(await this.#get("/stock/recommendation", { symbol }));
  }

  async companyNews(symbol: string, from: string, to: string): Promise<CompanyHeadline[]> {
    return parseCompanyNews(await this.#get("/company-news", { symbol, from, to }));
  }

  async #get(path: string, params: Record<string, string>): Promise<unknown> {
    try {
      return await this.#http.json(`${BASE}${path}?${new URLSearchParams(params).toString()}`, {
        headers: { "X-Finnhub-Token": this.#key },
        limiter: this.#limiter,
      });
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) throw new FinnhubAuthError();
      throw error;
    }
  }
}
