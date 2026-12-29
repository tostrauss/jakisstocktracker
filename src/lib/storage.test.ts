import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DepotTransaction } from "../depot/types.ts";
import { forgetStoredCode, loadCode, saveCode } from "./codeStorage.ts";
import { deleteDepot, loadDepot, saveDepot, type StoredDepot } from "./depotStorage.ts";
import { loadTheme, saveTheme } from "./theme.ts";

class MemoryStorage {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

const transaction: DepotTransaction = {
  id: "t1",
  datetime: "2026-11-03T09:00:00Z",
  date: "2026-11-03",
  kind: "buy",
  symbol: "XX0000000001",
  name: "Muster AG",
  assetClass: "STOCK",
  shares: 2,
  amount: -168.4,
  fee: -1,
  tax: 0,
  price: 84.2,
  savingsPlan: false,
};

const depot: StoredDepot = {
  v: 1,
  importedAt: "2026-12-29T09:00:00.000Z",
  transactions: [transaction],
  manualPrices: { XX0000000001: { priceEur: 90, asOf: "2026-12-29" } },
};

let memory: MemoryStorage;

beforeEach(() => {
  memory = new MemoryStorage();
  vi.stubGlobal("localStorage", memory);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function storedKey(): string {
  const [key] = memory.data.keys();
  if (key === undefined) throw new Error("nichts gespeichert");
  return key;
}

describe("Depotspeicher", () => {
  it("speichert, lädt und löscht", () => {
    expect(loadDepot()).toEqual({ status: "empty" });
    expect(saveDepot(depot)).toBe(true);
    expect(loadDepot()).toEqual({ status: "ok", value: depot });
    deleteDepot();
    expect(loadDepot()).toEqual({ status: "empty" });
  });

  it("übernimmt nur bekannte Felder", () => {
    const extra = { ...transaction, counterparty_iban: "AT00" } as DepotTransaction;
    saveDepot({ ...depot, transactions: [extra] });
    expect(loadDepot()).toEqual({ status: "ok", value: depot });
  });

  it.each([
    "kein json",
    "null",
    "[]",
    '{"v":2,"transactions":[],"manualPrices":{}}',
    '{"v":1,"importedAt":"2026-12-29T09:00:00Z","transactions":[{"id":"x"}],"manualPrices":{}}',
    '{"v":1,"importedAt":"2026-12-29T09:00:00Z","transactions":[],"manualPrices":{"A":{"priceEur":-1,"asOf":"2026-12-29"}}}',
  ])("erkennt beschädigte Daten: %s", (text) => {
    saveDepot(depot);
    memory.setItem(storedKey(), text);
    expect(loadDepot()).toEqual({ status: "corrupt" });
  });
});

describe("Code und Darstellung", () => {
  it("merkt sich den Code und vergisst ihn wieder", () => {
    expect(loadCode()).toBeNull();
    saveCode("ein langer code");
    expect(loadCode()).toBe("ein langer code");
    forgetStoredCode();
    expect(loadCode()).toBeNull();
    expect(memory.data.size).toBe(0);
  });

  it("fällt bei unbekannter Darstellung auf System zurück", () => {
    saveTheme("dunkel");
    expect(loadTheme()).toBe("dunkel");
    memory.setItem(storedKey(), "lila");
    expect(loadTheme()).toBe("system");
  });
});

describe("gesperrter Speicher", () => {
  it("wirft nie", () => {
    const deny = () => {
      throw new DOMException("denied", "SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: deny, setItem: deny, removeItem: deny });
    expect(loadDepot()).toEqual({ status: "empty" });
    expect(saveDepot(depot)).toBe(false);
    expect(deleteDepot()).toBe(false);
    expect(loadCode()).toBeNull();
    expect(saveCode("x")).toBe(false);
    expect(loadTheme()).toBe("system");
  });
});
