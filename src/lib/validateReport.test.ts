import { describe, expect, it } from "vitest";
import { sampleReport } from "../test/sampleReport.ts";
import { ShapeError } from "./guards.ts";
import { SchemaVersionError, validateReport } from "./validateReport.ts";

const viaJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

describe("validateReport", () => {
  it("lässt einen gültigen Bericht unverändert durch", () => {
    expect(validateReport(viaJson(sampleReport()))).toEqual(sampleReport());
  });

  it("akzeptiert einen Tag ohne Aktie", () => {
    expect(validateReport({ ...sampleReport(), pick: null }).pick).toBeNull();
  });

  it("meldet eine fremde Datenversion eigens", () => {
    expect(() => validateReport({ ...sampleReport(), schemaVersion: 2 })).toThrow(
      SchemaVersionError,
    );
  });

  it.each([null, [], "text", 7, {}])("lehnt %j ab", (value) => {
    expect(() => validateReport(value)).toThrow();
  });

  it("lehnt einen Bericht mit kaputter Aktie ab", () => {
    const report = sampleReport();
    const broken = { ...report, pick: { ...report.pick, priceEur: "84,20" } };
    expect(() => validateReport(broken)).toThrow(ShapeError);
  });

  it("wirft kaputte Listeneinträge weg und sagt es dazu", () => {
    const report = sampleReport();
    const result = validateReport({
      ...report,
      news: [...report.news, { id: "n2", title: 5 }, null],
      quotes: { ...report.quotes, YY: { priceEur: -1 } },
    });
    expect(result.news).toHaveLength(1);
    expect(Object.keys(result.quotes)).toEqual(["XX0000000001"]);
    expect(result.warnings).toEqual(["3 Einträge waren unlesbar und fehlen hier."]);
  });

  it("begrenzt Punkte und Stimmung auf ihren Bereich", () => {
    const report = sampleReport();
    const result = validateReport({
      ...report,
      marketMood: { score: 900, text: "" },
      runnersUp: [{ ...report.runnersUp[0], total: 140 }],
    });
    expect(result.marketMood.score).toBe(100);
    expect(result.runnersUp[0]?.total).toBe(100);
  });
});
