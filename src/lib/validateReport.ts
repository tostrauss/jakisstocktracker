import {
  SCHEMA_VERSION,
  type AnalystView,
  type DailyPick,
  type DailyReport,
  type NewsItem,
  type NewsTopic,
  type PickHistoryEntry,
  type Quote,
  type ScorePart,
  type SourceStatus,
  type StockScore,
} from "../../shared/types.ts";
import {
  bool,
  calendarDay,
  clamped,
  count,
  dict,
  filledText,
  isDict,
  lenientList,
  list,
  nullable,
  num,
  oneOf,
  positive,
  ShapeError,
  text,
  timestamp,
  type Reader,
} from "./guards.ts";

/** Die Daten stammen aus einer anderen Version als die App. */
export class SchemaVersionError extends Error {
  constructor() {
    super("Die Daten passen nicht zur Version der App.");
    this.name = "SchemaVersionError";
  }
}

const sentiment = clamped(-100, 100);
const points = clamped(0, 100);
const risk = oneOf("niedrig", "mittel", "hoch");
const signal = oneOf("stark", "mittel", "schwach");
const group = oneOf("core", "tech", "dividend", "small");

const analyst: Reader<AnalystView> = (value, path) => {
  const o = dict(value, path);
  return {
    strongBuy: count(o.strongBuy, `${path}.strongBuy`),
    buy: count(o.buy, `${path}.buy`),
    hold: count(o.hold, `${path}.hold`),
    sell: count(o.sell, `${path}.sell`),
    strongSell: count(o.strongSell, `${path}.strongSell`),
    total: count(o.total, `${path}.total`),
    consensus: sentiment(o.consensus, `${path}.consensus`),
    period: text(o.period, `${path}.period`),
  };
};

const quote: Reader<Quote> = (value, path) => {
  const o = dict(value, path);
  const result: Quote = {
    isin: filledText(o.isin, `${path}.isin`),
    symbol: text(o.symbol, `${path}.symbol`),
    name: filledText(o.name, `${path}.name`),
    priceEur: positive(o.priceEur, `${path}.priceEur`),
    changePct: nullable(num)(o.changePct, `${path}.changePct`),
    asOf: calendarDay(o.asOf, `${path}.asOf`),
    source: oneOf("finnhub", "alphavantage")(o.source, `${path}.source`),
    analyst: nullable(analyst)(o.analyst, `${path}.analyst`),
  };
  if (typeof o.sector === "string") result.sector = o.sector;
  if (typeof o.country === "string") result.country = o.country;
  if (o.risk !== undefined && o.risk !== null) result.risk = risk(o.risk, `${path}.risk`);
  if (typeof o.score === "number") result.score = points(o.score, `${path}.score`);
  return result;
};

const newsItem: Reader<NewsItem> = (value, path) => {
  const o = dict(value, path);
  return {
    id: filledText(o.id, `${path}.id`),
    sourceId: filledText(o.sourceId, `${path}.sourceId`),
    sourceName: filledText(o.sourceName, `${path}.sourceName`),
    title: filledText(o.title, `${path}.title`),
    url: text(o.url, `${path}.url`),
    publishedAt: timestamp(o.publishedAt, `${path}.publishedAt`),
    language: oneOf("de", "en")(o.language, `${path}.language`),
    sentiment: sentiment(o.sentiment, `${path}.sentiment`),
    isins: list(text)(o.isins, `${path}.isins`),
  };
};

const topic: Reader<NewsTopic> = (value, path) => {
  const o = dict(value, path);
  return {
    headline: filledText(o.headline, `${path}.headline`),
    summary: nullable(filledText)(o.summary, `${path}.summary`),
    whyItMatters: nullable(filledText)(o.whyItMatters, `${path}.whyItMatters`),
    sentiment: sentiment(o.sentiment, `${path}.sentiment`),
    newsIds: list(text)(o.newsIds, `${path}.newsIds`),
  };
};

const source: Reader<SourceStatus> = (value, path) => {
  const o = dict(value, path);
  return {
    id: filledText(o.id, `${path}.id`),
    name: filledText(o.name, `${path}.name`),
    url: text(o.url, `${path}.url`),
    ok: bool(o.ok, `${path}.ok`),
    itemCount: count(o.itemCount, `${path}.itemCount`),
    error: nullable(text)(o.error, `${path}.error`),
  };
};

const scorePart: Reader<ScorePart> = (value, path) => {
  const o = dict(value, path);
  return {
    key: oneOf("news", "analysts", "trend", "fundamentals")(o.key, `${path}.key`),
    label: filledText(o.label, `${path}.label`),
    value: nullable(points)(o.value, `${path}.value`),
    weight: count(o.weight, `${path}.weight`),
    explanation: text(o.explanation, `${path}.explanation`),
  };
};

const stockScore: Reader<StockScore> = (value, path) => {
  const o = dict(value, path);
  return {
    isin: filledText(o.isin, `${path}.isin`),
    symbol: text(o.symbol, `${path}.symbol`),
    name: filledText(o.name, `${path}.name`),
    groups: list(group)(o.groups, `${path}.groups`),
    sector: text(o.sector, `${path}.sector`),
    country: text(o.country, `${path}.country`),
    total: points(o.total, `${path}.total`),
    parts: list(scorePart)(o.parts, `${path}.parts`),
    riskPenalty: num(o.riskPenalty, `${path}.riskPenalty`),
    risk: risk(o.risk, `${path}.risk`),
  };
};

const pick: Reader<DailyPick> = (value, path) => {
  const o = dict(value, path);
  const m = dict(o.metrics, `${path}.metrics`);
  const metric = (key: string) => nullable(num)(m[key], `${path}.metrics.${key}`);
  return {
    ...stockScore(o, path),
    priceEur: positive(o.priceEur, `${path}.priceEur`),
    priceAsOf: calendarDay(o.priceAsOf, `${path}.priceAsOf`),
    signal: signal(o.signal, `${path}.signal`),
    pros: list(filledText)(o.pros, `${path}.pros`),
    cons: list(filledText)(o.cons, `${path}.cons`),
    analyst: nullable(analyst)(o.analyst, `${path}.analyst`),
    newsIds: list(text)(o.newsIds, `${path}.newsIds`),
    metrics: {
      marketCapEurBn: metric("marketCapEurBn"),
      peRatio: metric("peRatio"),
      dividendYieldPct: metric("dividendYieldPct"),
      return13WeekPct: metric("return13WeekPct"),
      return52WeekPct: metric("return52WeekPct"),
      beta: metric("beta"),
    },
  };
};

const historyEntry: Reader<PickHistoryEntry> = (value, path) => {
  const o = dict(value, path);
  return {
    date: calendarDay(o.date, `${path}.date`),
    isin: filledText(o.isin, `${path}.isin`),
    symbol: text(o.symbol, `${path}.symbol`),
    name: filledText(o.name, `${path}.name`),
    signal: signal(o.signal, `${path}.signal`),
    total: points(o.total, `${path}.total`),
    priceEurAtPick: positive(o.priceEurAtPick, `${path}.priceEurAtPick`),
    benchmarkEurAtPick: nullable(positive)(o.benchmarkEurAtPick, `${path}.benchmarkEurAtPick`),
    latestPriceEur: nullable(positive)(o.latestPriceEur, `${path}.latestPriceEur`),
    latestBenchmarkEur: nullable(positive)(o.latestBenchmarkEur, `${path}.latestBenchmarkEur`),
  };
};

/**
 * Prüft den Tagesbericht, bevor ihn die Oberfläche zu sehen bekommt.
 * Der Kern muss stimmen. Einzelne kaputte Listeneinträge fallen weg und werden gemeldet.
 */
export function validateReport(value: unknown): DailyReport {
  const o = dict(value, "bericht");
  if (o.schemaVersion !== SCHEMA_VERSION) throw new SchemaVersionError();

  let dropped = 0;
  const drop = () => {
    dropped += 1;
  };

  const mood = dict(o.marketMood, "marketMood");
  const quotes: Record<string, Quote> = {};
  for (const [isin, raw] of Object.entries(dict(o.quotes, "quotes"))) {
    try {
      quotes[isin] = quote(raw, `quotes.${isin}`);
    } catch (error) {
      if (!(error instanceof ShapeError)) throw error;
      drop();
    }
  }

  const report: DailyReport = {
    schemaVersion: SCHEMA_VERSION,
    demo: bool(o.demo, "demo"),
    date: calendarDay(o.date, "date"),
    generatedAt: timestamp(o.generatedAt, "generatedAt"),
    summaryMode: oneOf("ki", "regeln")(o.summaryMode, "summaryMode"),
    marketMood: {
      score: sentiment(mood.score, "marketMood.score"),
      text: text(mood.text, "marketMood.text"),
    },
    topics: lenientList(topic, drop)(o.topics, "topics"),
    news: lenientList(newsItem, drop)(o.news, "news"),
    sources: lenientList(source, drop)(o.sources, "sources"),
    pick: nullable(pick)(o.pick, "pick"),
    runnersUp: lenientList(stockScore, drop)(o.runnersUp, "runnersUp"),
    history: lenientList(historyEntry, drop)(o.history, "history"),
    quotes,
    fx: isDict(o.fx)
      ? { usdPerEur: positive(o.fx.usdPerEur, "fx.usdPerEur"), asOf: text(o.fx.asOf, "fx.asOf") }
      : null,
    warnings: list(text)(o.warnings, "warnings"),
  };

  if (dropped > 0) {
    report.warnings.push(
      dropped === 1
        ? "Ein Eintrag war unlesbar und fehlt hier."
        : `${dropped} Einträge waren unlesbar und fehlen hier.`,
    );
  }
  return report;
}
