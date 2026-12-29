import type { AssetClass, DepotTransaction, ManualPrice } from "../depot/types.ts";
import {
  bool,
  calendarDay,
  dict,
  filledText,
  list,
  nullable,
  num,
  oneOf,
  positive,
  text,
  timestamp,
  type Reader,
} from "./guards.ts";
import { readJson, removeKey, writeJson, type StoredJson } from "./storage.ts";

const KEY = "depot";

/** Was vom Depot am Handy bleibt: nur ausgewertete Wertpapierbuchungen, nie die CSV-Datei. */
export interface StoredDepot {
  v: 1;
  importedAt: string;
  transactions: DepotTransaction[];
  manualPrices: Record<string, ManualPrice>;
}

const assetClass: Reader<AssetClass> = oneOf(
  "STOCK",
  "FUND",
  "BOND",
  "CRYPTO",
  "DERIVATIVE",
  "PRIVATE_FUND",
  "OTHER",
);

const transaction: Reader<DepotTransaction> = (value, path) => {
  const o = dict(value, path);
  return {
    id: filledText(o.id, `${path}.id`),
    datetime: timestamp(o.datetime, `${path}.datetime`),
    date: calendarDay(o.date, `${path}.date`),
    kind: oneOf("buy", "sell", "split", "receipt", "removal", "income")(o.kind, `${path}.kind`),
    symbol: filledText(o.symbol, `${path}.symbol`),
    name: text(o.name, `${path}.name`),
    assetClass: assetClass(o.assetClass, `${path}.assetClass`),
    shares: num(o.shares, `${path}.shares`),
    amount: num(o.amount, `${path}.amount`),
    fee: num(o.fee, `${path}.fee`),
    tax: num(o.tax, `${path}.tax`),
    price: nullable(num)(o.price, `${path}.price`),
    savingsPlan: bool(o.savingsPlan, `${path}.savingsPlan`),
  };
};

const manualPrice: Reader<ManualPrice> = (value, path) => {
  const o = dict(value, path);
  return {
    priceEur: positive(o.priceEur, `${path}.priceEur`),
    asOf: calendarDay(o.asOf, `${path}.asOf`),
  };
};

export function parseStoredDepot(value: unknown): StoredDepot | null {
  const o = dict(value, "depot");
  if (o.v !== 1) return null;
  const manualPrices: Record<string, ManualPrice> = {};
  for (const [symbol, raw] of Object.entries(dict(o.manualPrices, "manualPrices"))) {
    manualPrices[symbol] = manualPrice(raw, `manualPrices.${symbol}`);
  }
  return {
    v: 1,
    importedAt: timestamp(o.importedAt, "importedAt"),
    transactions: list(transaction)(o.transactions, "transactions"),
    manualPrices,
  };
}

export function loadDepot(): StoredJson<StoredDepot> {
  return readJson(KEY, parseStoredDepot);
}

export function saveDepot(depot: StoredDepot): boolean {
  return writeJson(KEY, depot);
}

export function deleteDepot(): boolean {
  return removeKey(KEY);
}
