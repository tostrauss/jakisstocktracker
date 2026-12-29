import { describe, expect, it } from "vitest";
import {
  formatEuro,
  formatNumber,
  formatPercent,
  formatPoints,
  formatPrice,
  formatShares,
  parseEuroInput,
} from "./format.ts";

const plain = (text: string) => text.replaceAll("\u00a0", " ").replaceAll("\u2212", "-");

describe("Zahlen auf Österreichisch", () => {
  it("setzt Punkt und Komma richtig", () => {
    expect(plain(formatEuro(1234567.891))).toBe("1.234.567,89 €");
    expect(formatNumber(1234.5)).toBe("1.234,5");
    expect(formatShares(0.123456)).toBe("0,123456");
  });

  it("zeigt Vorzeichen nur, wenn gerundet etwas übrig bleibt", () => {
    expect(plain(formatEuro(12, { signed: true }))).toBe("+12,00 €");
    expect(plain(formatEuro(-12))).toBe("-12,00 €");
    expect(plain(formatEuro(-0.001, { signed: true }))).toBe("0,00 €");
    expect(plain(formatPercent(0.04, { signed: true }))).toBe("0,0 %");
    expect(plain(formatPoints(-3.26))).toBe("-3,3 Pp.");
  });

  it("gibt kleinen Kursen mehr Nachkommastellen", () => {
    expect(plain(formatPrice(84.2))).toBe("84,20 €");
    expect(plain(formatPrice(0.0712))).toBe("0,0712 €");
    expect(plain(formatPrice(0.000012))).toBe("0,000012 €");
  });
});

describe("parseEuroInput", () => {
  it.each([
    ["12,5", 12.5],
    ["12.5", 12.5],
    ["1.234,56", 1234.56],
    ["1.234", 1234],
    ["0.125", 0.125],
    [" 1 234,5 € ", 1234.5],
    ["98", 98],
  ])("liest %j", (input, expected) => {
    expect(parseEuroInput(input)).toBe(expected);
  });

  it.each(["", "abc", "-5", "0", "1,2,3", "1.23.4", "12,3.4", "1e5", "NaN"])(
    "lehnt %j ab",
    (input) => {
      expect(parseEuroInput(input)).toBeNull();
    },
  );
});
