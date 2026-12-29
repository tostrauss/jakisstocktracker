import { describe, expect, it } from "vitest";
import {
  daysBetween,
  formatDay,
  formatLongDay,
  formatRelativeStamp,
  formatStamp,
  isStale,
  viennaDay,
} from "./dates.ts";

describe("Datum in Wien", () => {
  it("rechnet Zeitpunkte in Wiener Zeit um", () => {
    expect(viennaDay(new Date("2026-12-28T23:30:00Z"))).toBe("2026-12-29");
    expect(viennaDay(new Date("2026-07-01T22:30:00Z"))).toBe("2026-07-02");
    expect(formatStamp("2026-12-29T05:12:00Z")).toBe("29.12.2026, 06:12 Uhr");
  });

  it("schreibt Tage aus", () => {
    expect(formatLongDay("2026-12-29")).toBe("Dienstag, 29. Dezember 2026");
    expect(formatDay("2026-01-05")).toBe("05.01.2026");
    expect(formatDay("kaputt")).toBe("unbekannt");
  });

  it("nennt heute und gestern beim Namen", () => {
    const now = new Date("2026-12-29T10:00:00Z");
    expect(formatRelativeStamp("2026-12-29T07:15:00Z", now)).toBe("heute, 08:15");
    expect(formatRelativeStamp("2026-12-28T16:40:00Z", now)).toBe("gestern, 17:40");
    expect(formatRelativeStamp("2026-12-24T08:00:00Z", now)).toBe("24.12., 09:00");
  });

  it("zählt Kalendertage auch über die Zeitumstellung", () => {
    expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
    expect(daysBetween("2026-03-30", "2026-03-28")).toBe(-2);
  });

  it("hält einen Bericht erst nach mehr als zwei Tagen für veraltet", () => {
    expect(isStale("2026-12-27", new Date("2026-12-29T22:00:00Z"))).toBe(false);
    expect(isStale("2026-12-26", new Date("2026-12-29T06:00:00Z"))).toBe(true);
  });
});
