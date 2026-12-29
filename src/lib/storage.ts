/**
 * Zugriff auf localStorage, der nie wirft: Im privaten Modus oder bei vollem Speicher
 * läuft die App weiter und merkt sich eben nichts.
 */

const PREFIX = "jakis-stock-tracker:";

export function readText(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

export function writeText(key: string, value: string): boolean {
  try {
    localStorage.setItem(PREFIX + key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key: string): boolean {
  try {
    localStorage.removeItem(PREFIX + key);
    return true;
  } catch {
    return false;
  }
}

export type StoredJson<T> =
  | { status: "empty" }
  | { status: "ok"; value: T }
  | { status: "corrupt" };

/** Liest JSON und lässt nur durch, was die Prüfung besteht. */
export function readJson<T>(key: string, parse: (value: unknown) => T | null): StoredJson<T> {
  const text = readText(key);
  if (text === null) return { status: "empty" };
  try {
    const value = parse(JSON.parse(text));
    return value === null ? { status: "corrupt" } : { status: "ok", value };
  } catch {
    return { status: "corrupt" };
  }
}

export function writeJson(key: string, value: unknown): boolean {
  return writeText(key, JSON.stringify(value));
}
