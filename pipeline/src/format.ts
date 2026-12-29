/** Zahlen in österreichischer Schreibweise und kleine Rechenhilfen. */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Rundet auf `digits` Stellen und vermeidet -0. */
export function round(value: number, digits = 0): number {
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  return rounded === 0 ? 0 : rounded;
}

export function num(value: number, digits = 1): string {
  const rounded = round(value, digits);
  const text = Math.abs(rounded).toFixed(digits).replace(".", ",");
  return rounded < 0 ? `-${text}` : text;
}

export function signed(value: number, digits = 1): string {
  const rounded = round(value, digits);
  return rounded > 0 ? `+${num(rounded, digits)}` : num(rounded, digits);
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Lineare Zwischenwerte über Stützpunkte, außerhalb gilt der Randwert. */
export function interpolate(points: readonly (readonly [number, number])[], x: number): number {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) throw new Error("Stützpunkte fehlen.");
  if (x <= first[0]) return first[1];
  if (x >= last[0]) return last[1];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a && b && x <= b[0]) {
      return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
    }
  }
  return last[1];
}
