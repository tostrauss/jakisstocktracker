import type { Instrument, Quote } from "../../shared/types.ts";
import { hasCurrentPrice } from "./freshness.ts";
import { buildHoldings } from "./holdings.ts";
import { daysBetween } from "./order.ts";
import { rateDepot } from "./rating.ts";
import type {
  AssetClass,
  DepotSnapshot,
  DepotTransaction,
  Holding,
  ManualPrice,
  PriceOrigin,
  ValuedHolding,
} from "./types.ts";

export const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  STOCK: "Aktien",
  FUND: "ETFs und Fonds",
  BOND: "Anleihen",
  CRYPTO: "Krypto",
  DERIVATIVE: "Derivate",
  PRIVATE_FUND: "Private Märkte",
  OTHER: "Sonstiges",
};

/** Ab dieser Abweichung vom letzten Handel gilt ein Kurs als unglaubwürdig (0.5 = 50 %). */
const SUSPICIOUS_DEVIATION = 0.5;
/** Nur ein Handel aus diesem Zeitraum taugt als Vergleich. */
const COMPARISON_DAYS = 60;
/** Anleihekurse sind Bruchteile des Nennwerts. Ein Wert darüber ist als Prozentkurs gemeint. */
const BOND_PERCENT_THRESHOLD = 5;

interface PricePoint {
  priceEur: number;
  asOf: string;
}

interface ChosenPrice {
  priceEur: number | null;
  origin: PriceOrigin;
  asOf: string | null;
  /** Der gelieferte Kurs passt nicht zum letzten Handel und wurde verworfen. */
  quoteRejected: boolean;
}

/**
 * Bewertet das Depot. Alle Prozentwerte bleiben ungerundet, erst die Anzeige rundet. Der Tag
 * entscheidet nur darüber, welche Kurse noch als aktuell zählen.
 */
export function buildSnapshot(
  transactions: readonly DepotTransaction[],
  quotes: Readonly<Record<string, Quote>>,
  instruments: readonly Instrument[],
  manualPrices: Readonly<Record<string, ManualPrice>>,
  today: string = new Date().toISOString().slice(0, 10),
): DepotSnapshot {
  const { open, closed } = buildHoldings(transactions);
  const instrumentByIsin = new Map(instruments.map((entry) => [entry.isin, entry]));
  const lastSplits = findLastSplits(transactions);

  const valued = open.map((holding): ValuedHolding => {
    const quote = quotes[holding.symbol] ?? null;
    const chosen = choosePrice(
      holding,
      quote,
      manualPrices[holding.symbol] ?? null,
      lastSplits.get(holding.symbol) ?? "",
    );
    const valueEur =
      chosen.priceEur === null ? holding.costEur : holding.shares * chosen.priceEur;
    const gainEur = chosen.priceEur === null ? null : valueEur - holding.costEur;
    const instrument = instrumentByIsin.get(holding.symbol);
    return {
      ...holding,
      priceEur: chosen.priceEur,
      priceOrigin: chosen.origin,
      priceAsOf: chosen.asOf,
      // Mit einem eigenen Kurs ist die Prüfung erledigt, die Warnung wäre dann nur noch Lärm.
      priceSuspicious: chosen.quoteRejected && chosen.origin !== "manuell",
      valueEur,
      gainEur,
      gainPct: gainEur !== null && holding.costEur > 0 ? (gainEur / holding.costEur) * 100 : null,
      weightPct: 0,
      // Ein unglaubwürdiger Kurs gehört wohl zu einem anderen Wertpapier, die Analysten dann auch.
      analyst: chosen.quoteRejected ? null : (quote?.analyst ?? null),
      quote,
      etf:
        instrument?.kind === "etf"
          ? { ter: instrument.ter ?? null, exposure: instrument.exposure ?? null }
          : null,
    };
  });

  const totalValueEur = sum(valued.map((holding) => holding.valueEur));
  const share = (value: number): number => (totalValueEur > 0 ? (value / totalValueEur) * 100 : 0);
  const holdings = valued
    .map((holding) => ({ ...holding, weightPct: share(holding.valueEur) }))
    .sort((a, b) => b.valueEur - a.valueEur || a.name.localeCompare(b.name, "de"));

  const totalCostEur = sum(open.map((holding) => holding.costEur));
  const totalGainEur = totalValueEur - totalCostEur;
  const everything = [...open, ...closed];

  return {
    holdings,
    closed: closed.sort(
      (a, b) =>
        b.lastActivityDate.localeCompare(a.lastActivityDate) ||
        a.name.localeCompare(b.name, "de"),
    ),
    totalValueEur,
    totalCostEur,
    totalGainEur,
    totalGainPct: totalCostEur > 0 ? (totalGainEur / totalCostEur) * 100 : null,
    totalFeesEur: sum(everything.map((holding) => holding.feesEur)),
    totalIncomeEur: sum(everything.map((holding) => holding.incomeEur)),
    totalRealizedEur: sum(everything.map((holding) => holding.realizedEur)),
    pricedPct: share(
      sum(
        holdings
          .filter((holding) => hasCurrentPrice(holding, today))
          .map((holding) => holding.valueEur),
      ),
    ),
    allocation: buildAllocation(holdings, share),
    rating: rateDepot(holdings, transactions, today),
  };
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function findLastSplits(transactions: readonly DepotTransaction[]): Map<string, string> {
  const dates = new Map<string, string>();
  for (const { kind, symbol, date } of transactions) {
    if (kind === "split" && date > (dates.get(symbol) ?? "")) dates.set(symbol, date);
  }
  return dates;
}

/** Verwirft leere Kurse und solche aus der Zeit vor einem Split, denn sie passen nicht mehr. */
function usablePrice(
  point: PricePoint | null,
  holding: Holding,
  lastSplit: string,
): PricePoint | null {
  if (!point || !Number.isFinite(point.priceEur) || point.priceEur <= 0) return null;
  if (point.asOf.slice(0, 10) < lastSplit) return null;
  const isPercent = holding.assetClass === "BOND" && point.priceEur > BOND_PERCENT_THRESHOLD;
  return { priceEur: isPercent ? point.priceEur / 100 : point.priceEur, asOf: point.asOf };
}

function choosePrice(
  holding: Holding,
  rawQuote: Quote | null,
  rawManual: ManualPrice | null,
  lastSplit: string,
): ChosenPrice {
  const quote = usablePrice(rawQuote, holding, lastSplit);
  const ownPrice = usablePrice(rawManual, holding, lastSplit);
  // Ein eigener Eintrag gilt nur bis zum nächsten Handel, danach ist der Handelspreis näher dran.
  const manual =
    ownPrice && ownPrice.asOf.slice(0, 10) >= (holding.lastTradeDate ?? "") ? ownPrice : null;
  const quoteRejected = quote !== null && isSuspicious(quote, holding, manual);

  // Bei gleichem Tag gilt der eigene Eintrag, denn er wurde bewusst gemacht.
  if (quote && !quoteRejected && (!manual || quote.asOf.slice(0, 10) > manual.asOf.slice(0, 10))) {
    return { priceEur: quote.priceEur, origin: "aktuell", asOf: quote.asOf, quoteRejected };
  }
  if (manual) {
    return { priceEur: manual.priceEur, origin: "manuell", asOf: manual.asOf, quoteRejected };
  }
  if (holding.lastTradePriceEur !== null) {
    return {
      priceEur: holding.lastTradePriceEur,
      origin: "letzter-handel",
      asOf: holding.lastTradeDate,
      quoteRejected,
    };
  }
  return { priceEur: null, origin: "keiner", asOf: null, quoteRejected };
}

function deviates(price: number, reference: number): boolean {
  // Der kleine Zuschlag verhindert, dass genau 50 % durch Rundung als Überschreitung zählt.
  return Math.abs(price / reference - 1) > SUSPICIOUS_DEVIATION + 1e-9;
}

function isSuspicious(quote: PricePoint, holding: Holding, manual: PricePoint | null): boolean {
  const { lastTradePriceEur, lastTradeDate } = holding;
  if (lastTradePriceEur === null || lastTradeDate === null) return false;
  if (!(daysBetween(quote.asOf, lastTradeDate) <= COMPARISON_DAYS)) return false;
  if (!deviates(quote.priceEur, lastTradePriceEur)) return false;
  // Bestätigt ein eigener Eintrag den Kurs, hat sich der Markt wirklich so stark bewegt.
  return manual === null || deviates(quote.priceEur, manual.priceEur);
}

function buildAllocation(
  holdings: readonly ValuedHolding[],
  share: (value: number) => number,
): DepotSnapshot["allocation"] {
  const values = new Map<AssetClass, number>();
  for (const { assetClass, valueEur } of holdings) {
    values.set(assetClass, (values.get(assetClass) ?? 0) + valueEur);
  }
  return [...values]
    .map(([assetClass, valueEur]) => ({
      assetClass,
      label: ASSET_CLASS_LABELS[assetClass],
      valueEur,
      pct: share(valueEur),
    }))
    .sort((a, b) => b.valueEur - a.valueEur);
}
