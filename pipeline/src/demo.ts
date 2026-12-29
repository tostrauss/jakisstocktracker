import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  SCHEMA_VERSION,
  type DailyReport,
  type Group,
  type NewsItem,
  type PickHistoryEntry,
  type Quote,
  type SourceStatus,
  type UniverseStock,
} from "../../shared/types.ts";
import { isValidIsin } from "./config.ts";
import { addDays } from "./dates.ts";
import { consensusOf, type Metrics } from "./finnhub.ts";
import { rank, signalFor, toDailyPick, type Candidate } from "./pick.ts";
import { scoreStock, type StockData } from "./score.ts";
import { isMain } from "./run.ts";

/*
 * Beispieldaten für den ersten Start ohne Schlüssel. Alles ist erfunden: Firmen, Quellen,
 * Schlagzeilen und Kurse. Die ISINs beginnen mit XX00, dieses Land gibt es nicht.
 * Gerechnet wird mit derselben Bewertung wie im echten Lauf.
 */

const DATE = "2026-12-29";
const GENERATED_AT = "2026-12-29T06:24:00.000Z";
const FX = { usdPerEur: 1.1, asOf: "2026-12-28" };
const COUNTRY = "Musterland";

function demoIsin(number: number): string {
  const base = `XX00${String(number).padStart(7, "0")}`;
  for (let digit = 0; digit < 10; digit++) {
    if (isValidIsin(`${base}${digit}`)) return `${base}${digit}`;
  }
  throw new Error("Keine Prüfziffer gefunden.");
}

interface DemoCompany {
  symbol: string;
  name: string;
  groups: Group[];
  sector: string;
  priceEur: number;
  changePct: number;
  /** strongBuy, buy, hold, sell, strongSell */
  ratings: [number, number, number, number, number] | null;
  metrics: Omit<Metrics, "marketCapM" | "high52" | "low52"> & { highEur: number; lowEur: number };
}

const COMPANIES: readonly DemoCompany[] = [
  {
    symbol: "MUWK", name: "Musterwerk AG", groups: ["core", "dividend"], sector: "Industrie",
    priceEur: 84.2, changePct: 1.4, ratings: [9, 11, 5, 1, 0],
    metrics: {
      pe: 18.4, dividendYield: 2.9, beta: 1.34, highEur: 88.5, lowEur: 58.9, return13Week: 14.2,
      return26Week: 19.8, return52Week: 27.5, vsSp500Week13: 8.1, roe: 19.6, netMargin: 12.3, revenueGrowth: 9.4,
    },
  },
  {
    symbol: "BSPL", name: "Beispiel Software SE", groups: ["tech"], sector: "Technologie",
    priceEur: 142.75, changePct: -0.8, ratings: [12, 9, 6, 2, 0],
    metrics: {
      pe: 41.7, dividendYield: null, beta: 1.46, highEur: 171.3, lowEur: 96.4, return13Week: 9.8,
      return26Week: 12.4, return52Week: 31.2, vsSp500Week13: 3.7, roe: 24.1, netMargin: 21.8, revenueGrowth: 17.6,
    },
  },
  {
    symbol: "PRBK", name: "Probebank Holding", groups: ["core", "dividend"], sector: "Finanzen",
    priceEur: 31.4, changePct: 0.3, ratings: [4, 10, 9, 2, 1],
    metrics: {
      pe: 9.2, dividendYield: 4.8, beta: 1.05, highEur: 33.1, lowEur: 23.8, return13Week: 6.3,
      return26Week: 8.9, return52Week: 18.4, vsSp500Week13: 0.4, roe: 12.7, netMargin: 22.5, revenueGrowth: 4.1,
    },
  },
  {
    symbol: "FIKT", name: "Fiktiva Pharma", groups: ["core"], sector: "Gesundheit",
    priceEur: 67.9, changePct: 0.6, ratings: [6, 8, 7, 1, 0],
    metrics: {
      pe: 22.6, dividendYield: 1.7, beta: 0.68, highEur: 74.2, lowEur: 55.1, return13Week: 2.1,
      return26Week: -1.4, return52Week: 8.3, vsSp500Week13: -3.6, roe: 21.3, netMargin: 18.9, revenueGrowth: 6.2,
    },
  },
  {
    symbol: "TSTE", name: "Testwind Energie", groups: ["small"], sector: "Energie",
    priceEur: 12.35, changePct: -5.2, ratings: [2, 1, 1, 0, 0],
    metrics: {
      pe: -14.2, dividendYield: null, beta: 1.92, highEur: 21.8, lowEur: 8.7, return13Week: -11.6,
      return26Week: -4.2, return52Week: 16.9, vsSp500Week13: -17.8, roe: -6.4, netMargin: -8.1, revenueGrowth: 28.7,
    },
  },
  {
    symbol: "PLTZ", name: "Platzhalter Handel", groups: ["core"], sector: "Zyklischer Konsum",
    priceEur: 53.1, changePct: -0.2, ratings: [3, 5, 12, 4, 1],
    metrics: {
      pe: 16.1, dividendYield: 2.2, beta: 0.94, highEur: 66.4, lowEur: 47.2, return13Week: -7.4,
      return26Week: -9.1, return52Week: -12.8, vsSp500Week13: -13.3, roe: 14.8, netMargin: 4.6, revenueGrowth: 1.2,
    },
  },
];

const SOURCES: readonly SourceStatus[] = [
  { id: "demo-blatt", name: "Beispielblatt", url: "https://example.com/blatt", ok: true, itemCount: 6, error: null },
  { id: "demo-boerse", name: "Musterbörse Online", url: "https://example.com/boerse", ok: true, itemCount: 5, error: null },
  { id: "demo-markets", name: "Demo Markets Daily", url: "https://example.com/markets", ok: true, itemCount: 4, error: null },
];

/** Quelle, Stunden vor dem Bericht, Stimmung, Kürzel der Firmen, Überschrift */
const HEADLINES: readonly (readonly [number, number, number, readonly string[], string])[] = [
  [0, 2, 62, ["MUWK"], "Musterwerk AG gewinnt Großauftrag für erfundene Fabriken"],
  [1, 3, 48, ["MUWK"], "Musterwerk hebt Jahresziel leicht an"],
  [2, 5, 55, ["MUWK"], "Musterwerk shares climb after made-up order"],
  [0, 4, 35, [], "Notenbank von Musterland lässt Leitzins unverändert"],
  [2, 6, 28, [], "Example central bank signals steady rates"],
  [1, 7, -52, ["TSTE"], "Testwind Energie verschiebt Windpark und warnt vor Kosten"],
  [2, 8, -44, ["TSTE"], "Testwind falls as fictional wind farm is delayed"],
  [0, 9, 41, ["BSPL"], "Beispiel Software meldet starkes Wachstum mit Übungsprogrammen"],
  [1, 11, 12, ["BSPL"], "Beispiel Software plant neues Büro in Musterstadt"],
  [0, 13, -18, ["PLTZ"], "Platzhalter Handel spürt ruhiges Weihnachtsgeschäft"],
  [2, 15, 22, ["FIKT"], "Fiktiva Pharma reports progress in invented trial"],
  [1, 18, 30, ["PRBK"], "Probebank erhöht erfundene Dividende"],
  [0, 21, -26, [], "Ölpreis in Musterland steigt den dritten Tag"],
  [1, 24, 5, [], "Musterbörse schließt fast unverändert"],
  [0, 28, 9, [], "Verbraucher in Musterland sind etwas zuversichtlicher"],
];

/** Tage vor dem Bericht, Kürzel, Name, Punkte, Kurs damals, Kurs jetzt, S&P-Vergleich damals */
const PAST_PICKS: readonly (readonly [number, string, string, number, number, number, number])[] = [
  [1, "PRBK", "Probebank Holding", 63, 31.3, 31.4, 578.2],
  [4, "BSPL", "Beispiel Software SE", 68, 145.9, 142.75, 576.9],
  [5, "FIKT", "Fiktiva Pharma", 58, 66.8, 67.9, 575.1],
  [6, "PLTZ", "Platzhalter Handel", 52, 54.6, 53.1, 577.4],
  [7, "TSTE", "Testwind Energie", 56, 14.1, 12.35, 571.8],
  [8, "ATRP", "Attrappen Logistik", 71, 38.2, 41.05, 569.5],
  [11, "SCHN", "Scheinwerk Medien", 60, 22.4, 22.1, 566.3],
  [12, "ERFD", "Erfunda Chemie", 57, 91.5, 95.3, 568.7],
  [13, "UEBG", "Übungsbau AG", 72, 47.8, 52.6, 563.9],
  [14, "NIRG", "Nirgendwo Reisen", 55, 18.9, 17.2, 561.2],
  [15, "PHAN", "Phantasia Lebensmittel", 59, 64.1, 66.7, 564.8],
];
const BENCHMARK_NOW = 579.6;

function toCandidate(company: DemoCompany, index: number, news: readonly NewsItem[], now: Date): Candidate {
  const { highEur, lowEur, ...metrics } = company.metrics;
  const stock: UniverseStock = {
    isin: demoIsin(index + 1),
    symbol: company.symbol,
    name: company.name,
    groups: company.groups,
    sector: company.sector,
    country: COUNTRY,
    aliases: [company.name],
  };
  const [strongBuy, buy, hold, sell, strongSell] = company.ratings ?? [0, 0, 0, 0, 0];
  const counts = { strongBuy, buy, hold, sell, strongSell };
  const data: StockData = {
    stock,
    quote: {
      priceUsd: company.priceEur * FX.usdPerEur,
      changePct: company.changePct,
      previousCloseUsd: null,
      asOf: "2026-12-28",
    },
    metrics: { ...metrics, marketCapM: null, high52: highEur * FX.usdPerEur, low52: lowEur * FX.usdPerEur },
    analyst: company.ratings
      ? {
          ...counts,
          total: strongBuy + buy + hold + sell + strongSell,
          consensus: consensusOf(counts),
          period: "2026-12-01",
        }
      : null,
    headlines: news.filter((n) => n.isins.includes(stock.isin)),
  };
  return { data, score: scoreStock(data, now) };
}

export function buildDemoReport(): DailyReport {
  const now = new Date(GENERATED_AT);
  const isinOf = (symbol: string): string => {
    const index = COMPANIES.findIndex((c) => c.symbol === symbol);
    if (index < 0) throw new Error(`Unbekanntes Beispiel: ${symbol}`);
    return demoIsin(index + 1);
  };
  const news = HEADLINES.map(([source, hours, sentiment, symbols, title], i): NewsItem => {
    const status = SOURCES[source];
    if (!status) throw new Error("Unbekannte Beispielquelle.");
    return {
      id: `demo-${i + 1}`,
      sourceId: status.id,
      sourceName: status.name,
      title,
      url: `https://example.com/meldung/${i + 1}`,
      publishedAt: new Date(now.getTime() - hours * 3_600_000).toISOString(),
      language: source === 2 ? "en" : "de",
      sentiment,
      isins: symbols.map(isinOf),
    };
  });

  const candidates = COMPANIES.map((c, i) => toCandidate(c, i, news, now));
  const ranking = rank(candidates);
  const best = ranking[0];
  if (!best) throw new Error("Keine Beispielaktie vorhanden.");
  const pickNews = news.filter((n) => n.isins.includes(best.score.isin)).map((n) => n.id);
  const plain = toDailyPick(best, FX, pickNews);
  const pick = { ...plain, metrics: { ...plain.metrics, marketCapEurBn: 18.4 } };

  const quotes: Record<string, Quote> = {};
  candidates.forEach(({ data, score }, i) => {
    const company = COMPANIES[i];
    if (!company || !data.quote) return;
    quotes[score.isin] = {
      isin: score.isin,
      symbol: score.symbol,
      name: score.name,
      priceEur: company.priceEur,
      changePct: company.changePct,
      asOf: data.quote.asOf,
      source: "finnhub",
      analyst: data.analyst,
      sector: score.sector,
      country: score.country,
      risk: score.risk,
      score: score.total,
    };
  });

  const past = PAST_PICKS.map(([daysAgo, symbol, name, total, before, current, benchmark], i): PickHistoryEntry => {
    const known = COMPANIES.findIndex((c) => c.symbol === symbol);
    return {
      date: addDays(DATE, -daysAgo),
      isin: demoIsin(known >= 0 ? known + 1 : 100 + i),
      symbol,
      name,
      signal: signalFor(total),
      total,
      priceEurAtPick: before,
      benchmarkEurAtPick: benchmark,
      latestPriceEur: current,
      latestBenchmarkEur: BENCHMARK_NOW,
    };
  });

  return {
    schemaVersion: SCHEMA_VERSION,
    demo: true,
    date: DATE,
    generatedAt: GENERATED_AT,
    summaryMode: "ki",
    marketMood: {
      score: 14,
      text: "Die erfundene Lage ist leicht positiv. Gute Firmenmeldungen stehen gegen teureres Öl.",
    },
    topics: [
      {
        headline: "Musterwerk bekommt einen großen Auftrag",
        summary: "Die erfundene Firma Musterwerk soll mehrere Fabriken ausstatten. Sie hebt deshalb ihr Jahresziel etwas an.",
        whyItMatters: "Ein großer Auftrag sorgt für planbaren Umsatz. Ob am Ende auch mehr Gewinn bleibt, ist offen.",
        sentiment: 55,
        newsIds: ["demo-1", "demo-2", "demo-3"],
      },
      {
        headline: "Zinsen in Musterland bleiben gleich",
        summary: "Die Notenbank des erfundenen Landes ändert den Leitzins nicht.",
        whyItMatters: "Gleiche Zinsen machen Kredite nicht teurer. Das hilft vor allem Firmen mit vielen Schulden.",
        sentiment: 31,
        newsIds: ["demo-4", "demo-5"],
      },
      {
        headline: "Testwind verschiebt einen Windpark",
        summary: "Ein erfundener Windpark wird später fertig. Die Firma rechnet mit höheren Kosten.",
        whyItMatters: "Kleine Firmen treffen Verzögerungen besonders hart, weil sie wenige Projekte haben.",
        sentiment: -48,
        newsIds: ["demo-6", "demo-7"],
      },
      {
        headline: "Beispiel Software wächst weiter",
        summary: "Die erfundene Softwarefirma verkauft mehr Programme und plant ein neues Büro.",
        whyItMatters: "Bei hoch bewerteten Aktien ist Wachstum schon im Kurs enthalten. Enttäuschungen fallen dann stärker auf.",
        sentiment: 27,
        newsIds: ["demo-8", "demo-9"],
      },
      {
        headline: "Öl wird teurer",
        summary: "Der Ölpreis im erfundenen Musterland steigt den dritten Tag.",
        whyItMatters: "Teure Energie belastet viele Firmen und Haushalte.",
        sentiment: -26,
        newsIds: ["demo-13"],
      },
    ],
    news,
    sources: SOURCES.map((s) => ({ ...s })),
    pick,
    runnersUp: ranking.slice(1, 4).map((c) => c.score),
    history: [
      {
        date: DATE,
        isin: pick.isin,
        symbol: pick.symbol,
        name: pick.name,
        signal: pick.signal,
        total: pick.total,
        priceEurAtPick: pick.priceEur,
        benchmarkEurAtPick: BENCHMARK_NOW,
        latestPriceEur: pick.priceEur,
        latestBenchmarkEur: BENCHMARK_NOW,
      },
      ...past,
    ],
    quotes,
    fx: FX,
    warnings: ["Das sind Beispieldaten. Alle Firmen, Kurse und Meldungen sind erfunden."],
  };
}

if (isMain(import.meta.url)) {
  const file = resolve("public/data/demo.json");
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(buildDemoReport(), null, 2)}\n`, "utf8");
  console.log("Beispieldaten geschrieben: public/data/demo.json");
}
