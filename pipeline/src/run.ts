import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { MIN_CODE_LENGTH } from "../../shared/crypto.ts";
import {
  SCHEMA_VERSION,
  type DailyPick,
  type DailyReport,
  type Instrument,
  type NewsItem,
  type NewsTopic,
  type Quote,
  type UniverseStock,
} from "../../shared/types.ts";
import { fetchAlphaVantageQuotes, type AlphaVantageResult } from "./alphavantage.ts";
import { loadConfig, parseExtraInstruments, withExtraInstruments } from "./config.ts";
import { addDays, daysBetween, isIsoDay, maxNewsAgeHours, viennaDate } from "./dates.ts";
import { loadFxRate, type FxRate } from "./ecb.ts";
import { cleanText, cleanUrl, collectFeeds, dedupe, isClickbait, newsId, type RawNews } from "./feeds.ts";
import { FinnhubAuthError, FinnhubClient, type CompanyHeadline } from "./finnhub.ts";
import { plural, round } from "./format.ts";
import { HttpClient, RateLimiter, realSleep, redact, type FetchLike, type Sleep } from "./http.ts";
import { DEFAULT_MODEL, failureReason, fetchDigest, type Digest } from "./llm.ts";
import { loadMarketData, mapPool, type MarketData } from "./market.ts";
import { createMatcher, mentionsCompany } from "./matching.ts";
import { isEligible, rank, SHORTLIST_SIZE, toDailyPick, type Candidate } from "./pick.ts";
import { hasEnoughData, scoreStock, type ScoredHeadline } from "./score.ts";
import { headlineSentiment } from "./sentiment.ts";
import { loadPreviousState, saveReport, updateHistory, type FreshPrice } from "./state.ts";
import { clusterTopics, describeMood } from "./topics.ts";

const FINNHUB_INTERVAL_MS = Math.ceil(60_000 / 55);
export const ALPHAVANTAGE_INTERVAL_MS = 13_000;
const ALPHAVANTAGE_MAX_CALLS = 24;

const MAX_NEWS = 40;
const MAX_NEWS_PER_SOURCE = 15;
const COMPANY_NEWS_DAYS = 7;
/** Neueste Schlagzeilen je Aktie, die in die Bewertung eingehen. */
const MAX_HEADLINES_PER_STOCK = 10;
const MAX_PICK_NEWS = 5;
/** Ältere Ersatzkurse helfen im Depot nicht mehr. */
const MAX_CARRIED_QUOTE_DAYS = 10;
/** Darunter ist die Auswahl nicht mehr aussagekräftig. */
const MIN_QUOTE_SHARE = 1 / 3;
/** Ab diesem Anteil fehlgeschlagener oder leerer Antworten gibt es einen Hinweis. */
const MANY_FAILED_SHARE = 0.1;
const MANY_EMPTY_SHARE = 0.5;

export type Env = Readonly<Record<string, string | undefined>>;

export interface RunOptions {
  env: Env;
  fetch: FetchLike;
  now: () => Date;
  sleep: Sleep;
  configDir: string;
  outputFile: string;
  /** Landet im öffentlichen Actions-Protokoll: nur Zahlen und Status, nie Inhalte. */
  log: (line: string) => void;
}

export interface Secrets {
  finnhubKey: string;
  appCode: string;
  alphaVantageKey: string | null;
  anthropicKey: string | null;
  anthropicModel: string;
}

function optional(env: Env, key: string): string | null {
  const value = env[key]?.trim();
  return value ? value : null;
}

export function readSecrets(env: Env): Secrets {
  const finnhubKey = optional(env, "FINNHUB_API_KEY");
  const appCode = optional(env, "APP_CODE");
  if (finnhubKey === null) throw new Error("Das Secret FINNHUB_API_KEY fehlt.");
  if (appCode === null) throw new Error("Das Secret APP_CODE fehlt.");
  if (appCode.length < MIN_CODE_LENGTH) {
    throw new Error(`Das Secret APP_CODE braucht mindestens ${MIN_CODE_LENGTH} Zeichen.`);
  }
  return {
    finnhubKey,
    appCode,
    alphaVantageKey: optional(env, "ALPHAVANTAGE_API_KEY"),
    anthropicKey: optional(env, "ANTHROPIC_API_KEY"),
    anthropicModel: optional(env, "ANTHROPIC_MODEL") ?? DEFAULT_MODEL,
  };
}

export function secretValues(env: Env): string[] {
  return ["FINNHUB_API_KEY", "APP_CODE", "ALPHAVANTAGE_API_KEY", "ANTHROPIC_API_KEY"].flatMap(
    (key) => optional(env, key) ?? [],
  );
}

function toNewsItem(raw: RawNews, isins: string[]): NewsItem {
  return {
    id: raw.id,
    sourceId: raw.sourceId,
    sourceName: raw.sourceName,
    title: raw.title,
    url: raw.url,
    publishedAt: raw.publishedAt,
    language: raw.language,
    sentiment: headlineSentiment(raw.title, raw.language),
    isins,
  };
}

function newestFirst(items: readonly NewsItem[]): NewsItem[] {
  return [...items].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

/** Neueste Meldungen, aber keine Quelle darf die Liste allein füllen. */
export function selectNews(items: readonly NewsItem[]): NewsItem[] {
  const perSource = new Map<string, number>();
  return newestFirst(items)
    .filter((item) => {
      const count = (perSource.get(item.sourceId) ?? 0) + 1;
      perSource.set(item.sourceId, count);
      return count <= MAX_NEWS_PER_SOURCE;
    })
    .slice(0, MAX_NEWS);
}

/** Übernimmt nur Schlagzeilen, die das Unternehmen wirklich nennen. */
export function toCompanyNews(
  stock: UniverseStock,
  headlines: readonly CompanyHeadline[],
  now: Date,
): NewsItem[] {
  const oldest = now.getTime() - COMPANY_NEWS_DAYS * 86_400_000;
  const items = headlines.flatMap((h): NewsItem[] => {
    const title = cleanText(h.title);
    const url = cleanUrl(h.url);
    const time = Date.parse(h.publishedAt);
    if (url === null || title === "" || title.length > 300 || isClickbait(title)) return [];
    if (time < oldest || time > now.getTime() + 3_600_000 || !mentionsCompany(stock, title)) return [];
    const sourceName = cleanText(h.sourceName) || "Finnhub";
    const slug = sourceName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return [
      {
        id: newsId("finnhub", url),
        sourceId: `firmen-${slug || "finnhub"}`,
        sourceName,
        title,
        url,
        publishedAt: h.publishedAt,
        language: "en",
        sentiment: headlineSentiment(title, "en"),
        isins: [stock.isin],
      },
    ];
  });
  return dedupe(newestFirst(items));
}

function toScored(items: readonly NewsItem[]): ScoredHeadline[] {
  return items.map((n) => ({ sentiment: n.sentiment, publishedAt: n.publishedAt }));
}

/** Hinweise, wenn bei vielen Aktien Kennzahlen oder Analystenmeinungen fehlen. */
function dataGapWarnings(market: MarketData, universeSize: number): string[] {
  const numbers = [...market.stocks.values()];
  const gaps = [
    { label: "Kennzahlen", missing: numbers.filter((n) => n.metrics === null).length, failed: market.failed.metrics },
    { label: "Analystenmeinungen", missing: numbers.filter((n) => n.analyst === null).length, failed: market.failed.analysts },
  ];
  return gaps
    .filter((g) => g.failed >= universeSize * MANY_FAILED_SHARE || g.missing >= universeSize * MANY_EMPTY_SHARE)
    .map((g) => `Für ${g.missing} von ${universeSize} Aktien fehlen heute ${g.label}. Ihre Punkte sagen weniger aus.`);
}

/** Übernimmt einen Kurs aus dem letzten Bericht, wenn er noch brauchbar ist. */
function carriedQuote(previous: Quote | undefined, today: string): Quote | null {
  if (!previous || typeof previous.priceEur !== "number" || !(previous.priceEur > 0)) return null;
  if (!isIsoDay(previous.asOf)) return null;
  const age = daysBetween(previous.asOf, today);
  if (age < 0 || age > MAX_CARRIED_QUOTE_DAYS) return null;
  const { score: _score, ...quote } = previous;
  return { ...quote, changePct: null };
}

interface QuoteInputs {
  universe: readonly UniverseStock[];
  instruments: readonly Instrument[];
  market: MarketData;
  alpha: AlphaVantageResult;
  fx: FxRate;
  candidates: ReadonlyMap<string, Candidate>;
  previous: DailyReport["quotes"];
  today: string;
}

/** Kurse fürs Depot: alle Aktien aus der Auswahl plus ETFs und Zusatztitel. */
function buildQuotes(input: QuoteInputs): { quotes: Record<string, Quote>; missing: string[] } {
  const quotes: Record<string, Quote> = {};
  const missing: string[] = [];
  const toEur = (usd: number): number => round(usd / input.fx.usdPerEur, 4);
  const percent = (value: number | null): number | null => (value === null ? null : round(value, 2));
  const useOld = (isin: string): boolean => {
    const old = carriedQuote(input.previous[isin], input.today);
    if (old) quotes[isin] = old;
    return old !== null;
  };

  for (const stock of input.universe) {
    const candidate = input.candidates.get(stock.isin);
    const quote = candidate?.data.quote;
    if (!candidate || !quote) {
      useOld(stock.isin);
      continue;
    }
    quotes[stock.isin] = {
      isin: stock.isin,
      symbol: stock.symbol,
      name: stock.name,
      priceEur: toEur(quote.priceUsd),
      changePct: percent(quote.changePct),
      asOf: quote.asOf,
      source: "finnhub",
      analyst: candidate.data.analyst,
      sector: stock.sector,
      country: stock.country,
      risk: candidate.score.risk,
      score: candidate.score.total,
    };
  }
  for (const instrument of input.instruments) {
    const base = {
      isin: instrument.isin,
      symbol: instrument.symbol,
      name: instrument.name,
      source: instrument.provider,
      analyst: null,
    };
    const usd = input.market.instruments.get(instrument.isin);
    const eur = input.alpha.quotes.get(instrument.isin);
    if (usd) {
      quotes[instrument.isin] = {
        ...base,
        priceEur: toEur(usd.priceUsd),
        changePct: percent(usd.changePct),
        asOf: usd.asOf,
      };
    } else if (eur) {
      const priceEur = instrument.currency === "EUR" ? round(eur.priceEur, 4) : toEur(eur.priceEur);
      quotes[instrument.isin] = { ...base, priceEur, changePct: percent(eur.changePct), asOf: eur.asOf };
    } else if (!useOld(instrument.isin)) {
      missing.push(instrument.name);
    }
  }
  return { quotes, missing };
}

/** Ein kompletter Tageslauf. Wirft, wenn kein brauchbarer Bericht entsteht, und lässt dann die alte Datei stehen. */
export async function runDaily(options: RunOptions): Promise<DailyReport> {
  const { env, sleep, log } = options;
  const secrets = readSecrets(env);
  const http = new HttpClient({ fetch: options.fetch, sleep, secrets: secretValues(env) });
  const now = options.now();
  const today = viennaDate(now);
  const warnings: string[] = [];

  const extra = parseExtraInstruments(env.EXTRA_INSTRUMENTS);
  const config = withExtraInstruments(await loadConfig(options.configDir), extra);
  const previous = await loadPreviousState(options.outputFile, secrets.appCode);
  log(`Tageslauf für ${today}, bisherige Einträge in der Bilanz: ${previous.history.length}`);

  const { fx, warnings: fxWarnings } = await loadFxRate(http, previous.fx, today);
  warnings.push(...fxWarnings);
  log(`Wechselkurs: ${fxWarnings.length === 0 ? "aktuell" : "Ersatz vom letzten Lauf"}`);

  const finnhub = new FinnhubClient(
    http,
    secrets.finnhubKey,
    new RateLimiter({ minIntervalMs: FINNHUB_INTERVAL_MS, sleep }),
  );
  const alphaInstruments = config.instruments.filter((i) => i.provider === "alphavantage");
  const noAlpha: AlphaVantageResult = { quotes: new Map(), missing: alphaInstruments, stopped: false };
  // Drei verschiedene Anbieter, jeder mit eigenem Tempolimit, daher gleichzeitig.
  const [feeds, market, alpha] = await Promise.all([
    collectFeeds(http, config, now, maxNewsAgeHours(today)),
    loadMarketData(finnhub, config.universe, config.instruments),
    secrets.alphaVantageKey === null
      ? noAlpha
      : fetchAlphaVantageQuotes(
          http,
          secrets.alphaVantageKey,
          alphaInstruments,
          new RateLimiter({
            minIntervalMs: ALPHAVANTAGE_INTERVAL_MS,
            maxCalls: ALPHAVANTAGE_MAX_CALLS,
            sleep,
          }),
        ),
  ]);
  warnings.push(...feeds.warnings);
  log(`Quellen: ${feeds.healthy} von ${feeds.statuses.length} frisch, ${feeds.items.length} Meldungen`);

  const quoteCount = [...market.stocks.values()].filter((s) => s.quote !== null).length;
  const { failed } = market;
  log(
    `Aktienkurse: ${quoteCount} von ${config.universe.length}, Fehlschläge: Kurse ${failed.quotes}, Kennzahlen ${failed.metrics}, Analysten ${failed.analysts}`,
  );
  if (quoteCount < config.universe.length * MIN_QUOTE_SHARE) {
    throw new Error("Finnhub hat zu wenige Kurse geliefert. Es entsteht kein neuer Bericht.");
  }
  if (quoteCount < config.universe.length) {
    warnings.push(
      `Für ${config.universe.length - quoteCount} von ${config.universe.length} Aktien gab es heute keinen Kurs. Sie standen nicht zur Auswahl.`,
    );
  }
  warnings.push(...dataGapWarnings(market, config.universe.length));
  log(`Depotkurse von Alpha Vantage: ${alpha.quotes.size} von ${alphaInstruments.length}`);

  // Erste Runde: Zahlen und Feed-Nachrichten nach festen Regeln
  const matcher = createMatcher(config.universe);
  let allNews = feeds.items.map((raw) => toNewsItem(raw, matcher(raw.title, raw.tickers)));
  let news = selectNews(allNews);
  const newsOf = (isin: string): NewsItem[] =>
    newestFirst(allNews.filter((n) => n.isins.includes(isin))).slice(0, MAX_HEADLINES_PER_STOCK);
  const candidates = new Map<string, Candidate>();
  const evaluate = (stock: UniverseStock, headlines: readonly NewsItem[]): void => {
    const numbers = market.stocks.get(stock.isin);
    if (!numbers) return;
    const data = { stock, ...numbers, headlines: toScored(headlines) };
    candidates.set(stock.isin, { data, score: scoreStock(data, now) });
  };
  for (const stock of config.universe) evaluate(stock, newsOf(stock.isin));
  const eligible = [...candidates.values()].filter((c) => isEligible(c, previous.history, config.universe, today));
  const shortlist = rank(eligible)
    .slice(0, SHORTLIST_SIZE)
    .map((c) => c.data.stock);
  // Die Aktie eines Tages ändert sich nie. Ein zweiter Lauf frischt nur ihre Daten auf.
  const fixedIsin = previous.history.find((h) => h.date === today)?.isin ?? null;
  const fixedStock = config.universe.find((s) => s.isin === fixedIsin);
  const reviewed = fixedStock && !shortlist.includes(fixedStock) ? [...shortlist, fixedStock] : shortlist;

  // Zweite Runde: Firmennachrichten für die engere Auswahl
  const companyNews = new Map<string, NewsItem[]>();
  let failedCompanyNews = 0;
  await mapPool(reviewed, 4, async (stock): Promise<void> => {
    let own: NewsItem[] = [];
    try {
      const headlines = await finnhub.companyNews(stock.symbol, addDays(today, -COMPANY_NEWS_DAYS), today);
      own = toCompanyNews(stock, headlines, now);
    } catch (error) {
      if (error instanceof FinnhubAuthError) throw error;
      failedCompanyNews += 1;
    }
    const combined = newestFirst(dedupe([...newsOf(stock.isin), ...own]));
    companyNews.set(stock.isin, combined.slice(0, MAX_HEADLINES_PER_STOCK));
  });
  log(`Engere Auswahl: ${reviewed.length}, ohne Firmennachrichten: ${failedCompanyNews}`);
  if (failedCompanyNews > 0) {
    warnings.push(
      `Für ${plural(failedCompanyNews, "Aktie", "Aktien")} der engeren Auswahl fehlen heute die Firmennachrichten.`,
    );
  }

  // Ein einziger KI-Aufruf bewertet Tages- und Firmenmeldungen. Ohne ihn gelten die festen Regeln.
  let digest: Digest | null = null;
  if (secrets.anthropicKey !== null && (news.length > 0 || companyNews.size > 0)) {
    const inNews = new Set(news.map((n) => n.id));
    const companyHeadlines = reviewed.flatMap((stock) =>
      (companyNews.get(stock.isin) ?? [])
        .filter((n) => !inNews.has(n.id))
        .map((n) => ({ id: n.id, title: n.title, company: stock.name })),
    );
    try {
      digest = await fetchDigest(
        http,
        { apiKey: secrets.anthropicKey, model: secrets.anthropicModel },
        news,
        companyHeadlines,
      );
      log(`KI: ${digest.topics.length} Themen, ${digest.sentiments.size} Bewertungen`);
    } catch (error) {
      log(`KI ausgefallen, es gelten feste Regeln. Grund: ${failureReason(error)}`);
    }
    if (news.length > 0 && !digest?.topics.length) {
      warnings.push("Die KI-Zusammenfassung ist heute ausgefallen. Die Themen kommen aus festen Regeln.");
    }
  } else {
    log("KI: nicht eingerichtet, es gelten feste Regeln");
  }
  if (digest) {
    const { sentiments } = digest;
    const judged = (n: NewsItem): NewsItem => ({ ...n, sentiment: sentiments.get(n.id) ?? n.sentiment });
    allNews = allNews.map(judged);
    news = news.map(judged);
    for (const [isin, items] of companyNews) companyNews.set(isin, items.map(judged));
  }
  const mood = digest?.mood ?? describeMood(news, market.benchmark?.changePct ?? null);
  const hasAiTopics = digest !== null && digest.topics.length > 0;
  const topics: NewsTopic[] = digest && hasAiTopics ? digest.topics : clusterTopics(news);

  // Endgültige Punkte und Auswahl
  for (const stock of config.universe) evaluate(stock, companyNews.get(stock.isin) ?? newsOf(stock.isin));
  const ranking = rank(shortlist.flatMap((stock) => candidates.get(stock.isin) ?? []));
  const fixed = fixedIsin === null ? undefined : candidates.get(fixedIsin);
  const canRefresh = fixed?.data.quote != null && hasEnoughData(fixed.score, fixed.data.headlines.length);
  const best = fixedIsin === null ? ranking[0] : canRefresh ? fixed : undefined;
  let pick: DailyPick | null = null;
  let pickNews: NewsItem[] = [];
  if (best) {
    pickNews = (companyNews.get(best.score.isin) ?? []).slice(0, MAX_PICK_NEWS);
    pick = toDailyPick(best, fx, pickNews.map((n) => n.id));
  } else if (fixedIsin !== null && previous.last?.date === today && previous.last.pick.isin === fixedIsin) {
    const { last } = previous;
    pick = last.pick;
    pickNews = last.news.filter((n) => last.pick.newsIds.includes(n.id));
    warnings.push("Zur Aktie des Tages gab es gerade keine neuen Daten. Gezeigt wird der Stand vom früheren Lauf.");
  }
  if (pick === null) {
    if (news.length === 0) throw new Error("Weder Nachrichten noch eine Auswahl. Es entsteht kein neuer Bericht.");
    warnings.push("Heute gibt es keine Aktie des Tages, weil keine Aktie alle Regeln mit genug Daten erfüllt.");
  }
  // Nach einem zweiten Lauf kann eine andere Aktie mehr Punkte haben. Sie wäre dann nicht Platz 2.
  const runnersUp = ranking
    .map((c) => c.score)
    .filter((s) => pick === null || (s.isin !== pick.isin && s.total <= pick.total))
    .slice(0, 3);
  const listed = new Set(news.map((n) => n.id));
  const reportNews = newestFirst([...news, ...pickNews.filter((n) => !listed.has(n.id))]);

  // Bilanz und Depotkurse
  const { quotes, missing } = buildQuotes({
    universe: config.universe,
    instruments: config.instruments,
    market,
    alpha,
    fx,
    candidates,
    previous: previous.quotes,
    today,
  });
  if (secrets.alphaVantageKey === null) {
    warnings.push("Ohne Schlüssel für Alpha Vantage gibt es keine Tageskurse für ETFs und europäische Zusatztitel.");
  } else if (missing.length > 0) {
    warnings.push(`Heute ohne Depotkurs: ${missing.join(", ")}.`);
  }
  const freshPrices = new Map<string, FreshPrice>();
  for (const { data } of candidates.values()) {
    if (data.quote) {
      freshPrices.set(data.stock.isin, {
        priceEur: round(data.quote.priceUsd / fx.usdPerEur, 4),
        changePct: data.quote.changePct,
        asOf: data.quote.asOf,
      });
    }
  }
  const benchmarkEur = market.benchmark ? round(market.benchmark.priceUsd / fx.usdPerEur, 4) : null;
  if (benchmarkEur === null) {
    warnings.push("Der Vergleichswert S&P 500 fehlt heute. Die Bilanz bleibt auf dem letzten Stand.");
  }

  const report: DailyReport = {
    schemaVersion: SCHEMA_VERSION,
    demo: false,
    date: today,
    generatedAt: now.toISOString(),
    summaryMode: hasAiTopics ? "ki" : "regeln",
    marketMood: mood,
    topics,
    news: reportNews,
    sources: feeds.statuses,
    pick,
    runnersUp,
    history: updateHistory(previous.history, { date: today, pick }, freshPrices, benchmarkEur, previous.quotes),
    quotes,
    fx,
    warnings,
  };
  await saveReport(options.outputFile, report, secrets.appCode);
  log(`Bericht gespeichert. Aktie des Tages: ${pick ? "ja" : "nein"}, Hinweise: ${warnings.length}`);
  return report;
}

export function isMain(moduleUrl: string): boolean {
  const entry = process.argv[1];
  return entry !== undefined && moduleUrl === pathToFileURL(resolve(entry)).href;
}

if (isMain(import.meta.url)) {
  try {
    await runDaily({
      env: process.env,
      fetch: (url, init) => fetch(url, init),
      now: () => new Date(),
      sleep: realSleep,
      configDir: resolve("config"),
      outputFile: resolve("public/data/latest.enc.json"),
      log: (line) => console.log(line),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unbekannter Fehler";
    console.error(`Abbruch: ${redact(message, secretValues(process.env))}`);
    // Sofort beenden, sonst warten noch laufende Abrufe ihr Tempolimit ab.
    process.exit(1);
  }
}
