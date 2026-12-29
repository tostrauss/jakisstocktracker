import type { AnalystView, EtfExposure, Instrument, Quote } from "../../../shared/types.ts";
import type { AssetClass, DepotTransaction } from "../types.ts";

/** Baut erfundene Exporte im exakten Format. Alle Namen, ISINs und IBANs sind ausgedacht. */

export const COLUMNS = [
  "datetime",
  "date",
  "account_type",
  "category",
  "type",
  "asset_class",
  "name",
  "symbol",
  "shares",
  "price",
  "amount",
  "fee",
  "tax",
  "currency",
  "original_amount",
  "original_currency",
  "fx_rate",
  "description",
  "transaction_id",
  "counterparty_name",
  "counterparty_iban",
  "payment_reference",
  "mcc_code",
] as const;

export type CsvRow = Partial<Record<(typeof COLUMNS)[number], string>>;

const quote = (value: string): string => `"${value.replaceAll('"', '""')}"`;

export function csv(
  rows: readonly CsvRow[],
  { delimiter = ",", newline = "\n" }: { delimiter?: string; newline?: string } = {},
): string {
  const lines = [COLUMNS.map(quote), ...rows.map((row) => COLUMNS.map((c) => quote(row[c] ?? "")))];
  return lines.map((cells) => cells.join(delimiter)).join(newline) + newline;
}

/** Zeile zu einer erfundenen Aktie. Ohne Angabe ist es ein Kauf von 1 Stück um 100 €. */
export function row(values: CsvRow = {}): CsvRow {
  const datetime = values.datetime ?? "2025-03-03T10:00:00.000000Z";
  return {
    datetime,
    date: datetime.slice(0, 10),
    account_type: "DEFAULT",
    category: "TRADING",
    type: "BUY",
    asset_class: "STOCK",
    name: "Musterwerk AG",
    symbol: "AT0000000002",
    shares: "1.0000000000",
    price: "100.00",
    amount: "-100.00",
    currency: "EUR",
    ...values,
  };
}

let counter = 0;

/** Fertige Buchung für Tests, die ohne CSV auskommen. */
export function tx(values: Partial<DepotTransaction> = {}): DepotTransaction {
  counter += 1;
  const date = values.date ?? values.datetime?.slice(0, 10) ?? "2025-03-03";
  return {
    id: `t${String(counter).padStart(5, "0")}`,
    datetime: `${date}T10:00:00.000Z`,
    date,
    kind: "buy",
    symbol: "AT0000000002",
    name: "Musterwerk AG",
    assetClass: "STOCK",
    shares: 1,
    amount: -100,
    fee: 0,
    tax: 0,
    price: 100,
    savingsPlan: false,
    ...values,
  };
}

/** Eine Position, gekauft um genau diesen Wert zum Kurs 1 €. */
export function position(
  symbol: string,
  assetClass: AssetClass,
  value: number,
  values: Partial<DepotTransaction> = {},
): DepotTransaction {
  return tx({
    symbol,
    name: `Name ${symbol}`,
    assetClass,
    shares: value,
    amount: -value,
    price: 1,
    ...values,
  });
}

export function quoteFor(symbol: string, priceEur: number, values: Partial<Quote> = {}): Quote {
  return {
    isin: symbol,
    symbol,
    name: `Name ${symbol}`,
    priceEur,
    changePct: null,
    asOf: "2025-03-10",
    source: "finnhub",
    analyst: null,
    ...values,
  };
}

export function analyst(consensus: number): AnalystView {
  return {
    strongBuy: 1,
    buy: 1,
    hold: 1,
    sell: 0,
    strongSell: 0,
    total: 3,
    consensus,
    period: "2025-03-01",
  };
}

export function etf(isin: string, exposure?: EtfExposure, ter?: number): Instrument {
  return {
    isin,
    name: `Name ${isin}`,
    kind: "etf",
    provider: "alphavantage",
    symbol: `${isin}.DEX`,
    currency: "EUR",
    ...(exposure === undefined ? {} : { exposure }),
    ...(ter === undefined ? {} : { ter }),
  };
}
