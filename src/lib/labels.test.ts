import { describe, expect, it } from "vitest";
import type { ScorePart } from "../../shared/types.ts";
import { directionOf, moodOf, toneOf, weightPct } from "./labels.ts";

const part = (weight: number): ScorePart => ({
  key: "news",
  label: "Nachrichten",
  value: 50,
  weight,
  explanation: "",
});

describe("Beschriftungen", () => {
  it("rechnet Gewichte in Prozent um, egal in welcher Einheit", () => {
    expect(weightPct(part(0.3), [part(0.3), part(0.7)])).toBeCloseTo(30);
    expect(weightPct(part(30), [part(30), part(70)])).toBeCloseTo(30);
    expect(weightPct(part(0), [part(0)])).toBe(0);
  });

  it("zeigt keinen Pfeil für gerundet null", () => {
    expect(directionOf(0.04)).toBe("flat");
    expect(directionOf(-0.06)).toBe("down");
    expect(directionOf(0.06)).toBe("up");
  });

  it("benennt Stimmung in beide Richtungen gleich", () => {
    expect(moodOf(50).label).toBe("gut");
    expect(moodOf(-50).label).toBe("schlecht");
    expect(moodOf(0).direction).toBe("flat");
    expect(toneOf(15).label).toBe("positiv");
    expect(toneOf(-15).label).toBe("negativ");
  });
});
