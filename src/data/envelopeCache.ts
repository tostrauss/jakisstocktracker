import { isEnvelope } from "../../shared/crypto.ts";
import type { EncryptedEnvelope } from "../../shared/types.ts";
import { readText, writeText } from "../lib/storage.ts";

/** Denselben Speicher füllt auch der Service Worker, siehe vite.config.ts. */
export const DATA_CACHE = "tagesdaten";

const SEEN_KEY = "echte-daten";

/** Der zuletzt geladene Bericht auf diesem Handy, weiterhin verschlüsselt. */
export async function loadCachedEnvelope(url: string): Promise<EncryptedEnvelope | null> {
  try {
    const cache = await caches.open(DATA_CACHE);
    const response = await cache.match(url, { ignoreVary: true });
    const value: unknown = response ? await response.json() : null;
    return isEnvelope(value) ? value : null;
  } catch {
    return null;
  }
}

/** Legt den Bericht ab, auch beim ersten Besuch, wenn noch kein Service Worker läuft. */
export async function cacheEnvelope(url: string, envelope: EncryptedEnvelope): Promise<void> {
  writeText(SEEN_KEY, "1");
  try {
    const cache = await caches.open(DATA_CACHE);
    await cache.put(url, Response.json(envelope));
  } catch {
    // Ohne diesen Speicher fehlt nur die Ansicht ohne Netz.
  }
}

/** Gab es hier schon einmal einen echten Bericht, sind Beispieldaten für immer tabu. */
export function hasSeenRealReport(): boolean {
  return readText(SEEN_KEY) !== null;
}
