import { describe, expect, it } from "vitest";
import { lowestTotalFor, PART_RULES } from "./scoreRules.ts";

describe("Regeln aus der Pipeline", () => {
  it("vier Teile ergeben zusammen 100 %", () => {
    expect(PART_RULES).toHaveLength(4);
    expect(PART_RULES.reduce((sum, rule) => sum + rule.weightPct, 0)).toBe(100);
  });

  it("findet die Schwellen der Signale", () => {
    expect(lowestTotalFor("schwach")).toBe(0);
    expect(lowestTotalFor("mittel")).toBeGreaterThan(0);
    expect(lowestTotalFor("stark")).toBeGreaterThan(lowestTotalFor("mittel"));
  });
});
