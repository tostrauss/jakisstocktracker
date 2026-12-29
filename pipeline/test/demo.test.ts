import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { isValidIsin } from "../src/config.ts";
import { buildDemoReport } from "../src/demo.ts";

const report = buildDemoReport();

describe("Beispieldaten", () => {
  it("sind als Beispiel markiert und füllen jeden Bereich", () => {
    expect(report.demo).toBe(true);
    expect(report.pick?.metrics.marketCapEurBn).not.toBeNull();
    expect(report.pick?.cons.length).toBeGreaterThan(0);
    expect(report.runnersUp).toHaveLength(3);
    expect(report.history).toHaveLength(12);
    expect(report.topics).toHaveLength(5);
    expect(report.news).toHaveLength(15);
    expect(report.sources).toHaveLength(3);
    expect(report.warnings).toHaveLength(1);
  });

  it("nutzen nur erfundene ISINs und Links auf example.com", () => {
    const isins = [
      ...Object.keys(report.quotes),
      ...report.history.map((h) => h.isin),
      ...report.news.flatMap((n) => n.isins),
      ...report.runnersUp.map((r) => r.isin),
    ];
    expect(isins.every((isin) => isin.startsWith("XX00") && isValidIsin(isin))).toBe(true);
    expect([...report.news, ...report.sources].every((x) => x.url.startsWith("https://example.com/"))).toBe(true);
  });

  it("stimmen mit der mitgelieferten Datei überein", async () => {
    expect(JSON.parse(await readFile("public/data/demo.json", "utf8"))).toEqual(report);
  });
});
