/** Kleine Bausteine zum Prüfen fremder JSON-Daten. */

export type Dict = Record<string, unknown>;

export class ShapeError extends Error {
  constructor(path: string, expected: string) {
    super(`${path}: ${expected} erwartet`);
    this.name = "ShapeError";
  }
}

export type Reader<T> = (value: unknown, path: string) => T;

export function isDict(value: unknown): value is Dict {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const dict: Reader<Dict> = (value, path) => {
  if (!isDict(value)) throw new ShapeError(path, "Objekt");
  return value;
};

export const text: Reader<string> = (value, path) => {
  if (typeof value !== "string") throw new ShapeError(path, "Text");
  return value;
};

export const filledText: Reader<string> = (value, path) => {
  if (typeof value !== "string" || value.trim() === "") throw new ShapeError(path, "Text");
  return value;
};

export const num: Reader<number> = (value, path) => {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new ShapeError(path, "Zahl");
  return value;
};

export const positive: Reader<number> = (value, path) => {
  const result = num(value, path);
  if (result <= 0) throw new ShapeError(path, "positive Zahl");
  return result;
};

export const count: Reader<number> = (value, path) => {
  const result = num(value, path);
  if (result < 0) throw new ShapeError(path, "Anzahl");
  return result;
};

export const bool: Reader<boolean> = (value, path) => {
  if (typeof value !== "boolean") throw new ShapeError(path, "Ja/Nein-Wert");
  return value;
};

export const calendarDay: Reader<string> = (value, path) => {
  const result = text(value, path);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result) || Number.isNaN(Date.parse(result))) {
    throw new ShapeError(path, "Kalendertag");
  }
  return result;
};

export const timestamp: Reader<string> = (value, path) => {
  const result = text(value, path);
  if (Number.isNaN(Date.parse(result))) throw new ShapeError(path, "Zeitpunkt");
  return result;
};

export function oneOf<const T extends string>(...allowed: T[]): Reader<T> {
  return (value, path) => {
    const match = allowed.find((entry) => entry === value);
    if (match === undefined) throw new ShapeError(path, allowed.join(" oder "));
    return match;
  };
}

export function clamped(min: number, max: number): Reader<number> {
  return (value, path) => Math.min(max, Math.max(min, num(value, path)));
}

/** Fehlend oder null wird zu null, alles andere muss passen. */
export function nullable<T>(reader: Reader<T>): Reader<T | null> {
  return (value, path) => (value === null || value === undefined ? null : reader(value, path));
}

/** Jeder Eintrag muss passen. */
export function list<T>(reader: Reader<T>): Reader<T[]> {
  return (value, path) => {
    if (!Array.isArray(value)) throw new ShapeError(path, "Liste");
    return value.map((entry, index) => reader(entry, `${path}[${index}]`));
  };
}

/** Kaputte Einträge fallen weg, der Rest bleibt benutzbar. */
export function lenientList<T>(reader: Reader<T>, onDrop: (error: ShapeError) => void): Reader<T[]> {
  return (value, path) => {
    if (!Array.isArray(value)) throw new ShapeError(path, "Liste");
    return value.flatMap((entry, index) => {
      try {
        return [reader(entry, `${path}[${index}]`)];
      } catch (error) {
        if (!(error instanceof ShapeError)) throw error;
        onDrop(error);
        return [];
      }
    });
  };
}
