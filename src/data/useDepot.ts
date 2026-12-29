import { useCallback, useMemo, useState } from "react";
import type { Quote } from "../../shared/types.ts";
import {
  buildSnapshot,
  DepotParseError,
  findGaps,
  mergeTransactions,
  parseTradeRepublicCsv,
} from "../depot/index.ts";
import type { DepotSnapshot } from "../depot/types.ts";
import { viennaDay } from "../lib/dates.ts";
import { deleteDepot, loadDepot, saveDepot, type StoredDepot } from "../lib/depotStorage.ts";
import { instruments } from "./instruments.ts";

export type ImportResult =
  | {
      status: "ok";
      /** Neu dazugekommene Wertpapierbuchungen. */
      added: number;
      total: number;
      ignoredCashRows: number;
      warnings: string[];
      stored: boolean;
    }
  | { status: "error"; message: string };

export interface DepotController {
  depot: StoredDepot | null;
  snapshot: DepotSnapshot | null;
  /** Gespeicherte Daten waren unlesbar und wurden nicht übernommen. */
  storedDataCorrupt: boolean;
  importCsv: (text: string) => ImportResult;
  setManualPrice: (symbol: string, priceEur: number) => boolean;
  clearManualPrice: (symbol: string) => boolean;
  clear: () => void;
}

const UNREADABLE =
  "Die Datei lässt sich nicht lesen. Hol den Transaktionsexport noch einmal aus Trade Republic und versuch es erneut.";

const NOTHING_FOUND =
  "In dieser Datei stehen keine Käufe oder Verkäufe. Nimm im Export einen längeren Zeitraum und versuch es erneut.";

export function useDepot(quotes: Record<string, Quote>): DepotController {
  const [initial] = useState(loadDepot);
  const [depot, setDepot] = useState<StoredDepot | null>(
    initial.status === "ok" ? initial.value : null,
  );
  const [storedDataCorrupt, setCorrupt] = useState(initial.status === "corrupt");

  const today = viennaDay(new Date());
  const snapshot = useMemo(() => {
    if (depot === null) return null;
    try {
      return buildSnapshot(depot.transactions, quotes, instruments, depot.manualPrices, today);
    } catch {
      return null;
    }
  }, [depot, quotes, today]);

  const importCsv = useCallback(
    (text: string): ImportResult => {
      try {
        const parsed = parseTradeRepublicCsv(text);
        const before = depot?.transactions ?? [];
        if (parsed.transactions.length === 0 && before.length === 0) {
          return { status: "error", message: NOTHING_FOUND };
        }
        const transactions = mergeTransactions(before, parsed.transactions);
        const next: StoredDepot = {
          v: 1,
          importedAt: new Date().toISOString(),
          transactions,
          manualPrices: depot?.manualPrices ?? {},
        };
        const stored = saveDepot(next);
        setDepot(next);
        setCorrupt(false);
        return {
          status: "ok",
          added: transactions.length - before.length,
          total: transactions.length,
          ignoredCashRows: parsed.ignoredCashRows,
          // Lücken zeigen sich erst im ganzen Depot, nicht in einem einzelnen Teilexport.
          warnings: [...parsed.warnings, ...findGaps(transactions)],
          stored,
        };
      } catch (error) {
        return {
          status: "error",
          message: error instanceof DepotParseError ? error.message : UNREADABLE,
        };
      }
    },
    [depot],
  );

  const update = useCallback(
    (manualPrices: StoredDepot["manualPrices"]): boolean => {
      if (depot === null) return false;
      const next = { ...depot, manualPrices };
      setDepot(next);
      return saveDepot(next);
    },
    [depot],
  );

  const setManualPrice = useCallback(
    (symbol: string, priceEur: number) =>
      update({
        ...depot?.manualPrices,
        [symbol]: { priceEur, asOf: viennaDay(new Date()) },
      }),
    [depot, update],
  );

  const clearManualPrice = useCallback(
    (symbol: string) => {
      const { [symbol]: _removed, ...rest } = depot?.manualPrices ?? {};
      return update(rest);
    },
    [depot, update],
  );

  const clear = useCallback(() => {
    deleteDepot();
    setDepot(null);
    setCorrupt(false);
  }, []);

  return {
    depot,
    snapshot,
    storedDataCorrupt: storedDataCorrupt || (depot !== null && snapshot === null),
    importCsv,
    setManualPrice,
    clearManualPrice,
    clear,
  };
}
