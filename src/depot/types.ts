import type { AnalystView, EtfExposure, Quote } from "../../shared/types.ts";

/** Wird ausschließlich lokal im Browser verarbeitet und gespeichert. */

export type AssetClass =
  | "STOCK"
  | "FUND"
  | "BOND"
  | "CRYPTO"
  | "DERIVATIVE"
  | "PRIVATE_FUND"
  | "OTHER";

/** Eine Wertpapierbuchung. Kontobewegungen, Namen und IBANs kommen hier nie vor. */
export interface DepotTransaction {
  id: string;
  datetime: string;
  date: string;
  kind: "buy" | "sell" | "split" | "receipt" | "removal" | "income";
  /** ISIN, bei Krypto das Kürzel. */
  symbol: string;
  name: string;
  assetClass: AssetClass;
  /** Vorzeichenbehaftete Änderung des Bestands, 0 bei Erträgen. */
  shares: number;
  /** Vorzeichenbehafteter Euro-Betrag ohne Gebühr und Steuer. */
  amount: number;
  /** Vorzeichenbehaftet, negativ = bezahlt. */
  fee: number;
  tax: number;
  price: number | null;
  savingsPlan: boolean;
}

export interface ParseResult {
  transactions: DepotTransaction[];
  /** Zahl der verworfenen Kontobewegungen (Karte, Überweisung usw.). */
  ignoredCashRows: number;
  /** Verständliche deutsche Hinweise, z. B. unbekannte Buchungsarten mit Stückzahl. */
  warnings: string[];
}

/** Datei ist kein Trade-Republic-Transaktionsexport. Message ist deutsch und nutzertauglich. */
export class DepotParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DepotParseError";
  }
}

export interface Holding {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  shares: number;
  /** Kaufkosten des aktuellen Bestands inkl. Gebühren, Durchschnittskostenmethode. */
  costEur: number;
  feesEur: number;
  incomeEur: number;
  realizedEur: number;
  firstBuy: string;
  lastTradePriceEur: number | null;
  lastTradeDate: string | null;
  /** Tag der letzten Buchung, die den Bestand verändert hat, auch Ausbuchungen. */
  lastActivityDate: string;
  orders: number;
}

export type PriceOrigin = "aktuell" | "manuell" | "letzter-handel" | "keiner";

export interface ValuedHolding extends Holding {
  priceEur: number | null;
  priceOrigin: PriceOrigin;
  priceAsOf: string | null;
  /**
   * Der gelieferte Kurs weicht so stark vom letzten Handel ab, dass er samt Analystenmeinungen
   * verworfen wurde. Mit einem eigenen Kurs ist das erledigt und wieder false.
   */
  priceSuspicious: boolean;
  valueEur: number;
  gainEur: number | null;
  gainPct: number | null;
  /** Anteil am Depotwert in Prozent. */
  weightPct: number;
  analyst: AnalystView | null;
  quote: Quote | null;
  etf: { ter: number | null; exposure: EtfExposure | null } | null;
}

export type Rating = "gut" | "okay" | "achtung" | "keine-daten";

export interface RatingCheck {
  key: "streuung" | "klumpen" | "mix" | "kosten" | "analysten" | "ueberschneidung" | "aktualitaet";
  title: string;
  rating: Rating;
  /** 0 bis 100, null bei "keine-daten". */
  score: number | null;
  weight: number;
  /** Beobachtung mit konkreten Zahlen. Keine Kauf- oder Verkaufsanweisung. */
  finding: string;
  /** Welche Regel dahintersteckt, in einem Satz. */
  rule: string;
}

export interface DepotRating {
  /** Gewichteter Schnitt der Prüfungen mit Daten, null bei leerem Depot oder zu wenig Daten. */
  score: number | null;
  verdict: string;
  checks: RatingCheck[];
}

export interface DepotSnapshot {
  holdings: ValuedHolding[];
  closed: Holding[];
  totalValueEur: number;
  totalCostEur: number;
  totalGainEur: number;
  totalGainPct: number | null;
  totalFeesEur: number;
  totalIncomeEur: number;
  /** Realisierter Gewinn oder Verlust aus offenen und abgeschlossenen Positionen. */
  totalRealizedEur: number;
  /** Anteil des Depotwerts mit höchstens 14 Tage altem Kurs, geliefert oder manuell, in Prozent. */
  pricedPct: number;
  allocation: { assetClass: AssetClass; label: string; valueEur: number; pct: number }[];
  rating: DepotRating;
}

export interface ManualPrice {
  priceEur: number;
  asOf: string;
}

/*
 * Öffentliche Funktionen in src/depot/index.ts:
 *   parseTradeRepublicCsv(text: string): ParseResult                (wirft DepotParseError)
 *   mergeTransactions(a, b): DepotTransaction[]                     (dedupliziert über id)
 *   findGaps(transactions): string[]                                (Hinweise zum ganzen Depot)
 *   buildSnapshot(transactions, quotes, instruments, manualPrices, today?): DepotSnapshot
 */
