import { describe, expect, it } from "vitest";
import { historyEntry } from "../test/sampleReport.ts";
import { buildTrackRecord } from "./trackRecord.ts";

const day = (index: number) => `2026-12-${String(index).padStart(2, "0")}`;

describe("buildTrackRecord", () => {
  it("rechnet den Abstand zum S&P 500 in Prozentpunkten", () => {
    const [row] = buildTrackRecord([historyEntry()], "2026-12-29").rows;
    expect(row?.changePct).toBeCloseTo(10);
    expect(row?.benchmarkPct).toBeCloseTo(2);
    expect(row?.diffPp).toBeCloseTo(8);
  });

  it("lässt die heutige Aktie weg und sortiert neu vor alt", () => {
    const history = [1, 3, 2, 29].map((n) => historyEntry({ date: day(n) }));
    const { rows } = buildTrackRecord(history, "2026-12-29");
    expect(rows.map((row) => row.date)).toEqual([day(3), day(2), day(1)]);
  });

  it("zählt Zeilen ohne Kurs nicht mit", () => {
    const record = buildTrackRecord(
      [historyEntry({ latestPriceEur: null }), historyEntry({ date: day(2), benchmarkEurAtPick: null })],
      "2026-12-29",
    );
    expect(record.rows).toHaveLength(2);
    expect(record.evaluated).toBe(0);
    expect(record.averageDiffPp).toBeNull();
    expect(record.hitRatePct).toBeNull();
  });

  it("nennt eine Trefferquote erst ab zehn ausgewerteten Aktien", () => {
    const history = Array.from({ length: 10 }, (_, index) =>
      historyEntry({ date: day(index + 1), latestPriceEur: index < 4 ? 110 : 90 }),
    );
    expect(buildTrackRecord(history.slice(0, 9), "2026-12-29").hitRatePct).toBeNull();
    const record = buildTrackRecord(history, "2026-12-29");
    expect(record.ahead).toBe(4);
    expect(record.hitRatePct).toBeCloseTo(40);
  });

  it("wertet Gleichstand nicht als Treffer", () => {
    const record = buildTrackRecord(
      [historyEntry({ latestPriceEur: 100, latestBenchmarkEur: 500 })],
      "2026-12-29",
    );
    expect(record.evaluated).toBe(1);
    expect(record.ahead).toBe(0);
  });
});
