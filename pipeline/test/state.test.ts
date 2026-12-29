import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addDays, isUsTradingDay, usTradingDaysBetween } from "../src/dates.ts";
import type { DailyReport } from "../../shared/types.ts";
import { buildDemoReport } from "../src/demo.ts";
import { loadPreviousState, MAX_HISTORY, saveReport, splitDivisor, updateHistory } from "../src/state.ts";
import { historyEntry, TODAY } from "./helpers.ts";

const CODE = "berg-tennis-kaffee";
let directory: string;
let file: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "bericht-"));
  file = join(directory, "latest.enc.json");
});
afterEach(() => rm(directory, { recursive: true, force: true }));

describe("Letzter Bericht", () => {
  it("beginnt ohne Datei neu", async () => {
    expect(await loadPreviousState(file, CODE)).toEqual({ history: [], fx: null, quotes: {}, last: null });
  });

  it("kommt nach dem Speichern vollständig zurück und hinterlässt keine Reste", async () => {
    const report = buildDemoReport();
    await saveReport(file, report, CODE);
    const state = await loadPreviousState(file, CODE);
    expect(state.history).toEqual(report.history);
    expect(state.fx).toEqual(report.fx);
    expect(state.last?.pick).toEqual(report.pick);
    expect(await readdir(directory)).toEqual(["latest.enc.json"]);
    expect(await readFile(file, "utf8")).not.toContain("Musterwerk");
  });

  it("bricht bei falschem Code ab und rührt die Datei nicht an", async () => {
    await saveReport(file, buildDemoReport(), CODE);
    const before = await readFile(file, "utf8");
    await expect(loadPreviousState(file, "ganz-anderer-code")).rejects.toThrow(/APP_CODE passt nicht/);
    expect(await readFile(file, "utf8")).toBe(before);
  });

  it("bricht bei beschädigter Datei ab", async () => {
    await writeFile(file, "{ kaputt");
    await expect(loadPreviousState(file, CODE)).rejects.toThrow(/beschädigt/);
  });
});

describe("Bilanz", () => {
  const pick = buildDemoReport().pick;
  if (!pick) throw new Error("Beispieldaten ohne Aktie des Tages.");
  const ISIN = "US0378331005";
  const fresh = (priceEur: number, changePct = 1) => new Map([[ISIN, { priceEur, changePct, asOf: "2026-12-28" }]]);
  const stored = (priceEur: number, asOf = "2026-12-24"): DailyReport["quotes"] => ({
    [ISIN]: { isin: ISIN, symbol: "AAPL", name: "Apple", priceEur, changePct: 0, asOf, source: "finnhub", analyst: null },
  });

  it("zieht Aktie und Vergleich gemeinsam nach", () => {
    const [entry] = updateHistory([historyEntry()], { date: TODAY, pick: null }, fresh(112), 530, {});
    expect(entry).toMatchObject({ priceEurAtPick: 100, latestPriceEur: 112, latestBenchmarkEur: 530 });
  });

  it("lässt beide stehen, wenn der Vergleichswert fehlt", () => {
    const old = historyEntry();
    expect(updateHistory([old], { date: TODAY, pick: null }, fresh(112), null, {})).toEqual([old]);
  });

  it("behält die erste Auswahl eines Tages, auch wenn ein zweiter Lauf eine andere brächte", () => {
    const history = [historyEntry({ date: TODAY }), historyEntry({ date: "2026-12-28" })];
    const updated = updateHistory(history, { date: TODAY, pick }, fresh(105), 510, {});
    expect(updated.map((h) => [h.date, h.isin])).toEqual([
      [TODAY, ISIN],
      ["2026-12-28", ISIN],
    ]);
    expect(updated[0]).toMatchObject({ priceEurAtPick: 100, benchmarkEurAtPick: 500, latestPriceEur: 105 });
  });

  it("kürzt auf 180 Einträge, die ältesten fallen weg", () => {
    const history = Array.from({ length: 200 }, (_, i) => historyEntry({ date: addDays(TODAY, -i - 1) }));
    const updated = updateHistory(history, { date: TODAY, pick }, new Map(), 500, {});
    expect(updated).toHaveLength(MAX_HISTORY);
    expect(updated[0]?.date).toBe(TODAY);
    expect(updated.at(-1)?.date).toBe(addDays(TODAY, -179));
  });

  describe("Aktiensplits", () => {
    const at = (priceEur: number, changePct: number, asOf = "2026-12-28") => ({ priceEur, changePct, asOf });
    const before = { priceEur: 100, asOf: "2026-12-24" }; // letzter Handelstag vor Weihnachten

    it.each([
      ["3:2", at(66.9, 0.4), 1.5],
      ["2:1", at(50.4, 1), 2],
      ["10:1 mit anderem Wechselkurs", at(10.3, 1.5), 10],
      ["Zusammenlegung 1:10", at(990, -1), 1 / 10],
    ])("erkennt %s am Tag danach", (_name, price, expected) => {
      expect(splitDivisor(before, price)).toBe(expected);
    });

    it.each([
      ["Sturz um 33 %", at(67, -33)],
      ["Sturz um 50 %", at(50, -50)],
      ["Sturz um 90 %", at(10, -90)],
      ["normaler Tag", at(97, -3)],
      ["zweiter Lauf am selben Handelstag", at(66, 1, "2026-12-24")],
    ])("verwechselt %s nicht mit einem Split", (_name, price) => {
      expect(splitDivisor(before, price)).toBe(1);
    });

    it("ist nach ausgefallenen Läufen vorsichtig, weil ein Sturz dazwischen liegen kann", () => {
      const old = { priceEur: 100, asOf: "2026-12-21" };
      expect(splitDivisor(old, at(66, 1))).toBe(1);
      expect(splitDivisor(old, at(50, 1))).toBe(1);
      expect(splitDivisor(old, at(10, 1))).toBe(10);
      expect(splitDivisor(undefined, at(10, 1))).toBe(1);
      expect(splitDivisor({ priceEur: 100, asOf: "kaputt" }, at(10, 1))).toBe(1);
    });

    it("rechnet alte Einträge um, auch wenn der Vergleichswert an dem Tag fehlt", () => {
      const history = [historyEntry({ priceEurAtPick: 90, latestPriceEur: 100 })];
      const run = (benchmark: number | null) =>
        updateHistory(history, { date: TODAY, pick: null }, fresh(50.5), benchmark, stored(100))[0];
      expect(run(510)).toMatchObject({ priceEurAtPick: 45, latestPriceEur: 50.5, latestBenchmarkEur: 510 });
      expect(run(null)).toMatchObject({ priceEurAtPick: 45, latestPriceEur: 50, latestBenchmarkEur: 500 });
    });

    it("kennt den Kalender der New Yorker Börse", () => {
      expect(isUsTradingDay("2026-11-26")).toBe(false); // Thanksgiving
      expect(isUsTradingDay("2026-07-03")).toBe(false); // 4. Juli fällt auf Samstag
      expect(isUsTradingDay("2026-12-24")).toBe(true);
      expect(isUsTradingDay("2026-05-25")).toBe(false); // Memorial Day
      expect(usTradingDaysBetween("2026-12-24", "2026-12-28")).toBe(1);
      expect(usTradingDaysBetween("2026-12-28", "2026-12-28")).toBe(0);
    });
  });
});
