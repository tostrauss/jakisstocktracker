import type { DailyPick, PickHistoryEntry, Signal, StockScore, UniverseStock } from "../../shared/types.ts";
import { daysBetween } from "./dates.ts";
import type { FxRate } from "./ecb.ts";
import { num, plural, round } from "./format.ts";
import { hasEnoughData, isLossMaking, marketCapUsdM, rangePosition, type StockData } from "./score.ts";

export const SHORTLIST_SIZE = 20;
export const NO_REPEAT_DAYS = 14;
export const SECTOR_WINDOW = 5;
export const MAX_PER_SECTOR = 2;
export const MIN_MARKET_CAP_USD_M = 300;
const MAX_REASONS = 4;
/** Bei so schlechten Nachrichten oder so einem Tagesverlust gibt es höchstens das Signal "mittel". */
export const CAP_NEWS_VALUE = 35;
export const CAP_DAY_LOSS_PCT = 5;

export interface Candidate {
  data: StockData;
  score: StockScore;
}

export function signalFor(total: number): Signal {
  return total >= 70 ? "stark" : total >= 55 ? "mittel" : "schwach";
}

/** Wie signalFor, aber nie "stark" nach einem Kurssturz oder bei sehr schlechten Nachrichten. */
export function signalForCandidate({ data, score }: Candidate): Signal {
  const signal = signalFor(score.total);
  const news = score.parts.find((p) => p.key === "news")?.value ?? null;
  const isCapped = (news !== null && news < CAP_NEWS_VALUE) || isSharpLoss(data);
  return signal === "stark" && isCapped ? "mittel" : signal;
}

function isSharpLoss(data: StockData): boolean {
  return data.quote?.changePct != null && data.quote.changePct < -CAP_DAY_LOSS_PCT;
}

/** Beste zuerst. Bei Gleichstand zählt weniger Risiko, dann das Kürzel, damit das Ergebnis fest ist. */
export function rank(candidates: readonly Candidate[]): Candidate[] {
  return [...candidates].sort(
    (a, b) =>
      b.score.total - a.score.total ||
      a.score.riskPenalty - b.score.riskPenalty ||
      a.score.symbol.localeCompare(b.score.symbol),
  );
}

/** Frühere Auswahl ohne den heutigen Tag, neueste zuerst. */
function pastPicks(history: readonly PickHistoryEntry[], today: string): PickHistoryEntry[] {
  return history.filter((h) => h.date < today).sort((a, b) => b.date.localeCompare(a.date));
}

export function isEligible(
  candidate: Candidate,
  history: readonly PickHistoryEntry[],
  universe: readonly UniverseStock[],
  today: string,
): boolean {
  const { data, score } = candidate;
  if (data.quote === null || !hasEnoughData(score, data.headlines.length)) return false;
  const cap = marketCapUsdM(data.stock, data.metrics);
  if (cap === null ? data.stock.groups.includes("small") : cap < MIN_MARKET_CAP_USD_M) return false;
  const past = pastPicks(history, today);
  if (past.some((h) => h.isin === score.isin && daysBetween(h.date, today) < NO_REPEAT_DAYS)) return false;
  const sectorOf = new Map(universe.map((s) => [s.isin, s.sector]));
  const sameSector = past.slice(0, SECTOR_WINDOW).filter((h) => sectorOf.get(h.isin) === score.sector);
  return sameSector.length < MAX_PER_SECTOR;
}

/** Beobachtungen aus den Daten, wichtigste zuerst. Nie eine Handlungsanweisung. */
export function buildReasons(candidate: Candidate): { pros: string[]; cons: string[] } {
  const { data, score } = candidate;
  const { metrics: m, analyst, quote, stock, headlines } = data;
  const pros: string[] = [];
  const cons: string[] = [];
  const news = score.parts.find((p) => p.key === "news");
  const cap = marketCapUsdM(stock, m);
  const position = rangePosition(quote?.priceUsd ?? null, m);

  // Das Wichtigste zuerst, denn am Ende bleiben nur vier Punkte übrig.
  if (isSharpLoss(data) && quote?.changePct != null) {
    cons.push(`Am letzten Handelstag brach der Kurs um ${num(-quote.changePct)} % ein.`);
  }
  const missing = score.parts
    .filter((p) => p.value === null || (p.key === "news" && headlines.length === 0))
    .map((p) => p.label);
  if (missing.length > 0) {
    cons.push(`Ohne Daten zu: ${missing.join(", ")}. Die Bewertung ist dadurch weniger sicher.`);
  }
  if (news?.value != null && headlines.length > 0) {
    const [pro, con] =
      headlines.length === 1
        ? ["Die einzige Schlagzeile der letzten 7 Tage ist positiv.", "Die einzige Schlagzeile der letzten 7 Tage ist negativ."]
        : [
            `Die Stimmung in ${headlines.length} Schlagzeilen der letzten 7 Tage ist überwiegend positiv.`,
            `Die Stimmung in ${headlines.length} Schlagzeilen der letzten 7 Tage ist eher negativ.`,
          ];
    if (news.value >= 58) pros.push(pro);
    if (news.value <= 45) cons.push(con);
  }
  const hasLoss = isLossMaking(m);
  if (hasLoss) cons.push("Das Unternehmen macht derzeit Verlust.");

  if (analyst) {
    const share = (analyst.strongBuy + analyst.buy) / analyst.total;
    const negative = analyst.sell + analyst.strongSell;
    if (share >= 0.6 && analyst.total >= 5) {
      pros.push(`${analyst.strongBuy + analyst.buy} von ${analyst.total} Analysten bewerten die Aktie positiv.`);
    }
    if (negative / analyst.total >= 0.15) {
      cons.push(`${negative} von ${plural(analyst.total, "Analyst", "Analysten")} bewerten die Aktie negativ.`);
    } else if (share < 0.4) {
      cons.push(`Nur ${analyst.strongBuy + analyst.buy} von ${plural(analyst.total, "Analyst", "Analysten")} bewerten die Aktie positiv.`);
    }
    if (analyst.total < 5) cons.push(`Nur ${plural(analyst.total, "Analyst beobachtet", "Analysten beobachten")} die Aktie.`);
  }
  if (m) {
    if (m.pe !== null && m.pe > 35) {
      cons.push(`Hohe Bewertung: Das Kurs-Gewinn-Verhältnis liegt bei ${num(m.pe)}.`);
    }
    if (m.pe !== null && !hasLoss && m.pe <= 15) {
      pros.push(`Vergleichsweise niedrige Bewertung mit einem Kurs-Gewinn-Verhältnis von ${num(m.pe)}.`);
    }
    if (m.return13Week !== null && m.return13Week >= 5) {
      pros.push(`Der Kurs steht ${num(m.return13Week)} % höher als vor 13 Wochen.`);
    }
    if (m.return13Week !== null && m.return13Week <= -5) {
      cons.push(`Der Kurs steht ${num(-m.return13Week)} % tiefer als vor 13 Wochen.`);
    }
    if (m.beta !== null && m.beta > 1.3) {
      cons.push(`Die Aktie schwankt stärker als der Gesamtmarkt (Beta ${num(m.beta, 2)}).`);
    }
    if (m.revenueGrowth !== null && m.revenueGrowth >= 8) {
      pros.push(`Der Umsatz ist im Jahresvergleich um ${num(m.revenueGrowth)} % gewachsen.`);
    }
    if (m.revenueGrowth !== null && m.revenueGrowth < 0) {
      cons.push(`Der Umsatz ist im Jahresvergleich um ${num(-m.revenueGrowth)} % gesunken.`);
    }
    if (m.netMargin !== null && m.netMargin >= 15) {
      pros.push(`Von 100 Euro Umsatz bleiben rund ${num(m.netMargin, 0)} Euro als Gewinn.`);
    }
    if (m.dividendYield !== null && m.dividendYield >= 2.5) {
      pros.push(`Die Dividendenrendite liegt bei ${num(m.dividendYield)} %.`);
    }
    if (m.beta !== null && m.beta > 0 && m.beta <= 0.8) {
      pros.push(`Die Aktie schwankt weniger als der Gesamtmarkt (Beta ${num(m.beta, 2)}).`);
    }
  }
  if (cap !== null && cap < 5_000) {
    cons.push(`Kleineres Unternehmen mit rund ${num(cap / 1000)} Mrd. Dollar Börsenwert. Solche Kurse schwanken oft stark.`);
  }
  if (!isSharpLoss(data) && quote?.changePct != null && quote.changePct <= -3) {
    cons.push(`Am letzten Handelstag fiel der Kurs um ${num(-quote.changePct)} %.`);
  }
  if (position !== null && position >= 0.95) {
    cons.push("Der Kurs liegt nahe am Jahreshoch. Ein Rückschlag ist dort schneller möglich.");
  }
  if (cons.length === 0) {
    const weakest = score.parts
      .filter((p) => p.value !== null)
      .sort((a, b) => (a.value ?? 0) - (b.value ?? 0))[0];
    if (weakest) {
      cons.push(`Am schwächsten ist der Teil „${weakest.label}“ mit ${weakest.value} von 100 Punkten.`);
    }
    if (stock.country === "USA") {
      cons.push("Die Aktie notiert in US-Dollar. Fällt der Dollar, sinkt der Wert in Euro.");
    }
  }
  if (pros.length === 0) {
    const strongest = score.parts
      .filter((p) => p.value !== null)
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0))[0];
    if (strongest) {
      pros.push(`Am stärksten ist der Teil „${strongest.label}“ mit ${strongest.value} von 100 Punkten.`);
    }
  }
  return { pros: pros.slice(0, MAX_REASONS), cons: cons.slice(0, MAX_REASONS) };
}

export function toDailyPick(candidate: Candidate, fx: FxRate, newsIds: string[]): DailyPick {
  const { data, score } = candidate;
  if (data.quote === null) throw new Error("Ohne Kurs gibt es keine Aktie des Tages.");
  const m = data.metrics;
  const cap = marketCapUsdM(data.stock, m);
  return {
    ...score,
    priceEur: round(data.quote.priceUsd / fx.usdPerEur, 4),
    priceAsOf: data.quote.asOf,
    signal: signalForCandidate(candidate),
    ...buildReasons(candidate),
    analyst: data.analyst,
    newsIds,
    metrics: {
      marketCapEurBn: cap === null ? null : round(cap / 1000 / fx.usdPerEur, 2),
      peRatio: m?.pe != null && !isLossMaking(m) ? round(m.pe, 1) : null,
      dividendYieldPct: m?.dividendYield == null ? null : round(m.dividendYield, 2),
      return13WeekPct: m?.return13Week == null ? null : round(m.return13Week, 1),
      return52WeekPct: m?.return52Week == null ? null : round(m.return52Week, 1),
      beta: m?.beta == null ? null : round(m.beta, 2),
    },
  };
}

