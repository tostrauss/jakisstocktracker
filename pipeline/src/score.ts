import type {
  AnalystView,
  RiskLevel,
  ScorePart,
  StockScore,
  UniverseStock,
} from "../../shared/types.ts";
import { clamp, interpolate, num, plural, round, signed } from "./format.ts";
import type { Metrics, UsdQuote } from "./finnhub.ts";

export interface ScoredHeadline {
  sentiment: number;
  publishedAt: string;
}

/** Alles, was für eine Aktie an Zahlen vorliegt. */
export interface StockData {
  stock: UniverseStock;
  quote: UsdQuote | null;
  metrics: Metrics | null;
  analyst: AnalystView | null;
  headlines: ScoredHeadline[];
}

type PartKey = ScorePart["key"];

export const WEIGHTS: Readonly<Record<PartKey, number>> = {
  news: 30,
  analysts: 25,
  trend: 25,
  fundamentals: 20,
};

const LABELS: Readonly<Record<PartKey, string>> = {
  news: "Nachrichten",
  analysts: "Analysten",
  trend: "Kurstrend",
  fundamentals: "Firmenzahlen",
};

/** Unter dieser Zahl zählt der Konsens nur anteilig. */
export const FULL_ANALYST_COUNT = 5;
export const MAX_RISK_PENALTY = 15;
const HALF_LIFE_DAYS = 3;
const NEUTRAL = 50;

interface PartResult {
  value: number | null;
  explanation: string;
}

function toValue(raw: number): number {
  return round(clamp(raw, 0, 100));
}

/**
 * Rückt gute Werte zur Mitte, wenn nur ein Teil der Daten vorliegt. Schlechte Werte bleiben,
 * denn fehlende Daten sollen nie ein Vorteil sein.
 */
export function dampByCoverage(value: number, coverage: number): number {
  return value > NEUTRAL ? NEUTRAL + (value - NEUTRAL) * clamp(coverage, 0, 1) : value;
}

/** Verlust laut Kurs-Gewinn-Verhältnis oder Nettomarge. Das KGV fehlt bei Verlust oft ganz. */
export function isLossMaking(metrics: Metrics | null): boolean {
  if (!metrics) return false;
  return (metrics.pe !== null && metrics.pe <= 0) || (metrics.netMargin !== null && metrics.netMargin < 0);
}

export function scoreNews(headlines: readonly ScoredHeadline[], now: Date): PartResult {
  if (headlines.length === 0) {
    // Finnhub liefert vor allem Nachrichten zu US-Firmen. Fehlende Nachrichten dürfen weder helfen noch schaden.
    return { value: NEUTRAL, explanation: "Keine Schlagzeile gefunden, zählt neutral." };
  }
  let weighted = 0;
  let weights = 0;
  for (const item of headlines) {
    const ageDays = Math.max(0, (now.getTime() - Date.parse(item.publishedAt)) / 86_400_000);
    const weight = 0.5 ** (ageDays / HALF_LIFE_DAYS);
    weighted += item.sentiment * weight;
    weights += weight;
  }
  const average = weights === 0 ? 0 : weighted / weights;
  // Wenige Schlagzeilen sind ein schwaches Signal und werden zur Mitte gezogen.
  const damped = (average * headlines.length) / (headlines.length + 2);
  return {
    value: toValue(50 + damped / 2),
    explanation: `${plural(headlines.length, "Schlagzeile", "Schlagzeilen")} aus den letzten 7 Tagen, Stimmung ${signed(average, 0)} auf der Skala von -100 bis +100.`,
  };
}

export function scoreAnalysts(view: AnalystView | null): PartResult {
  if (view === null || view.total === 0) {
    return { value: null, explanation: "Keine Analystenmeinungen verfügbar." };
  }
  const trust = Math.min(1, view.total / FULL_ANALYST_COUNT);
  const positive = view.strongBuy + view.buy;
  const few = trust < 1 ? " Das sind wenige Meinungen, sie zählen nur anteilig." : "";
  return {
    value: toValue(50 + (view.consensus * trust) / 2),
    explanation: `${positive} von ${plural(view.total, "Analyst", "Analysten")} bewerten die Aktie positiv, Konsens ${signed(view.consensus, 0)} von 100.${few}`,
  };
}

/** Lage im Jahresband von 0 (Tief) bis 1 (Hoch). Null, wenn Kurs und Band nicht zusammenpassen. */
export function rangePosition(price: number | null, metrics: Metrics | null): number | null {
  const high = metrics?.high52 ?? null;
  const low = metrics?.low52 ?? null;
  if (price === null || high === null || low === null || high <= low) return null;
  if (price > high * 1.3 || price < low * 0.7) return null;
  return clamp((price - low) / (high - low), 0, 1);
}

export function scoreTrend(quote: UsdQuote | null, metrics: Metrics | null): PartResult {
  const returns: [number | null, number, number][] = [
    // Rendite in Prozent, Rendite für volle Punktzahl, Gewicht
    [metrics?.return13Week ?? null, 25, 30],
    [metrics?.return26Week ?? null, 40, 20],
    [metrics?.return52Week ?? null, 50, 15],
    [metrics?.vsSp500Week13 ?? null, 20, 20],
  ];
  if (returns.every(([value]) => value === null)) {
    return { value: null, explanation: "Keine Kursentwicklung verfügbar." };
  }
  let sum = 0;
  let weights = 0; // höchstens 100, der Rest fehlt
  for (const [value, full, weight] of returns) {
    if (value === null) continue;
    sum += (50 + (clamp(value, -full, full) / full) * 50) * weight;
    weights += weight;
  }
  const position = rangePosition(quote?.priceUsd ?? null, metrics);
  if (position !== null) {
    sum += position * 100 * 15;
    weights += 15;
  }
  const facts = [
    metrics?.return13Week == null ? null : `${signed(metrics.return13Week)} % in 13 Wochen`,
    metrics?.return52Week == null ? null : `${signed(metrics.return52Week)} % in 52 Wochen`,
    metrics?.vsSp500Week13 == null
      ? null
      : `${num(Math.abs(metrics.vsSp500Week13))} Prozentpunkte ${metrics.vsSp500Week13 >= 0 ? "besser" : "schlechter"} als der S&P 500 in 13 Wochen`,
  ].filter((f) => f !== null);
  const text = facts.length > 0 ? facts.join(", ") : `${signed(metrics?.return26Week ?? 0)} % in 26 Wochen`;
  return { value: toValue(dampByCoverage(sum / weights, weights / 100)), explanation: `Kurs ${text}.` };
}

export function scoreFundamentals(stock: UniverseStock, metrics: Metrics | null): PartResult {
  const values: number[] = [];
  const facts: string[] = [];
  if (metrics) {
    if (isLossMaking(metrics)) {
      values.push(15);
      facts.push("macht derzeit Verlust");
    } else if (metrics.pe !== null) {
      values.push(interpolate([[8, 80], [15, 75], [25, 60], [40, 42], [60, 28], [100, 15]], metrics.pe));
      facts.push(`Kurs-Gewinn-Verhältnis ${num(metrics.pe)}`);
    }
    if (metrics.netMargin !== null) {
      values.push(interpolate([[-10, 0], [0, 30], [10, 60], [20, 80], [35, 100]], metrics.netMargin));
      facts.push(`Nettomarge ${num(metrics.netMargin)} %`);
    }
    if (metrics.roe !== null) {
      values.push(interpolate([[-10, 5], [0, 25], [10, 50], [20, 75], [35, 100]], metrics.roe));
      facts.push(`Eigenkapitalrendite ${num(metrics.roe)} %`);
    }
    if (metrics.revenueGrowth !== null) {
      values.push(interpolate([[-15, 5], [0, 40], [10, 65], [25, 90], [40, 100]], metrics.revenueGrowth));
      facts.push(`Umsatz ${signed(metrics.revenueGrowth)} % zum Vorjahr`);
    }
    if (metrics.dividendYield !== null && stock.groups.includes("dividend")) {
      // Sehr hohe Renditen sind oft ein Warnzeichen und bekommen wieder weniger Punkte.
      values.push(interpolate([[0, 25], [2, 55], [4, 80], [6, 80], [10, 35]], metrics.dividendYield));
      facts.push(`Dividendenrendite ${num(metrics.dividendYield)} %`);
    }
  }
  if (values.length < 2) {
    return { value: null, explanation: "Zu wenige Firmenzahlen verfügbar." };
  }
  const text = facts.join(", ");
  const expected = stock.groups.includes("dividend") ? 5 : 4;
  return {
    value: toValue(dampByCoverage(values.reduce((a, b) => a + b, 0) / values.length, values.length / expected)),
    explanation: `${text.charAt(0).toUpperCase()}${text.slice(1)}.`,
  };
}

/** Börsenwert in Millionen Dollar. Bei Firmen außerhalb der USA ist die Währung des Anbieters unklar. */
export function marketCapUsdM(stock: UniverseStock, metrics: Metrics | null): number | null {
  return stock.country === "USA" ? (metrics?.marketCapM ?? null) : null;
}

/** Abzug von 0 bis 15 Punkten aus Schwankung, Firmengröße und Spannweite des Jahres. Fehlende Angaben zählen wie mittleres Risiko. */
export function assessRisk(
  stock: UniverseStock,
  metrics: Metrics | null,
): { penalty: number; level: RiskLevel } {
  const beta = metrics?.beta ?? null;
  const cap = marketCapUsdM(stock, metrics);
  const range =
    metrics && metrics.high52 !== null && metrics.low52 !== null && metrics.high52 > metrics.low52
      ? metrics.high52 / metrics.low52
      : null;
  const isSmall = stock.groups.includes("small");
  const betaPoints = beta === null ? 3 : interpolate([[1, 0], [1.5, 3], [2.2, 6]], Math.abs(beta));
  const capPoints =
    cap === null
      ? isSmall ? 4 : 0
      : interpolate([[1_000, 5], [2_000, 4], [10_000, 2], [50_000, 0]], cap);
  const rangePoints = range === null ? 2 : interpolate([[1.4, 0], [2, 2], [3, 4]], range);
  const penalty = round(clamp(betaPoints + capPoints + rangePoints, 0, MAX_RISK_PENALTY));
  const atLeastMedium = isSmall || (cap !== null && cap < 5_000) || (beta !== null && Math.abs(beta) > 1.3);
  const level: RiskLevel = penalty >= 8 ? "hoch" : penalty >= 4 || atLeastMedium ? "mittel" : "niedrig";
  return { penalty, level };
}

/** Verteilt das Gewicht fehlender Teile auf die übrigen, die Summe ergibt immer 100. */
export function effectiveWeights(available: readonly PartKey[]): Record<PartKey, number> {
  const result: Record<PartKey, number> = { news: 0, analysts: 0, trend: 0, fundamentals: 0 };
  const base = available.reduce((sum, key) => sum + WEIGHTS[key], 0);
  if (base === 0) return result;
  const exact = available.map((key) => ({ key, share: (WEIGHTS[key] / base) * 100 }));
  for (const { key, share } of exact) result[key] = Math.floor(share);
  let rest = 100 - Object.values(result).reduce((a, b) => a + b, 0);
  for (const { key } of [...exact].sort((a, b) => (b.share % 1) - (a.share % 1))) {
    if (rest <= 0) break;
    result[key] += 1;
    rest -= 1;
  }
  return result;
}

export function scoreStock(data: StockData, now: Date): StockScore {
  const { stock, quote, metrics, analyst, headlines } = data;
  const results: Record<PartKey, PartResult> = {
    news: scoreNews(headlines, now),
    analysts: scoreAnalysts(analyst),
    trend: scoreTrend(quote, metrics),
    fundamentals: scoreFundamentals(stock, metrics),
  };
  const keys = Object.keys(WEIGHTS) as PartKey[];
  const available = keys.filter((key) => results[key].value !== null);
  const weights = effectiveWeights(available);
  const weighted = keys.reduce((sum, key) => sum + ((results[key].value ?? 0) * weights[key]) / 100, 0);
  // Fehlt ein Teil, zählen die anderen mehr. Damit das kein Vorteil ist, rückt eine gute Summe zur Mitte.
  const coverage = available.reduce((sum, key) => sum + WEIGHTS[key], 0) / 100;
  const damped = dampByCoverage(weighted, coverage);
  const isDamped = round(weighted) > round(damped);
  const parts = keys.map(
    (key): ScorePart => ({
      key,
      label: LABELS[key],
      value: results[key].value,
      weight: weights[key],
      explanation:
        results[key].value === null && isDamped
          ? `${results[key].explanation} Das senkt die Gesamtpunkte.`
          : results[key].explanation,
    }),
  );
  const { penalty, level } = assessRisk(stock, metrics);
  return {
    isin: stock.isin,
    symbol: stock.symbol,
    name: stock.name,
    groups: stock.groups,
    sector: stock.sector,
    country: stock.country,
    total: round(clamp(damped - penalty, 0, 100)),
    parts,
    riskPenalty: penalty,
    risk: level,
  };
}

/** Mindestens zwei Teile mit echten Daten, einer davon Analysten oder Kurstrend. */
export function hasEnoughData(score: StockScore, headlineCount: number): boolean {
  const filled = score.parts
    .filter((p) => p.value !== null && (p.key !== "news" || headlineCount > 0))
    .map((p) => p.key);
  return filled.length >= 2 && (filled.includes("analysts") || filled.includes("trend"));
}
