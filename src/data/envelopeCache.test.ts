import { afterEach, describe, expect, it, vi } from "vitest";
import { encryptJson } from "../../shared/crypto.ts";
import { cacheEnvelope, hasSeenRealReport, loadCachedEnvelope } from "./envelopeCache.ts";

const URL = "./data/latest.enc.json";

function stubBrowser() {
  const files = new Map<string, Response>();
  const texts = new Map<string, string>();
  vi.stubGlobal("caches", {
    open: async () => ({
      match: async (url: string) => files.get(url)?.clone(),
      put: async (url: string, response: Response) => void files.set(url, response),
    }),
  });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => texts.get(key) ?? null,
    setItem: (key: string, value: string) => void texts.set(key, value),
  });
  return files;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Speicher für den letzten Bericht", () => {
  it("gibt den Bericht verschlüsselt zurück und merkt sich, dass es echte Daten gab", async () => {
    stubBrowser();
    const envelope = await encryptJson({ a: 1 }, "test-code-nur-hier");
    expect(hasSeenRealReport()).toBe(false);
    expect(await loadCachedEnvelope(URL)).toBeNull();
    await cacheEnvelope(URL, envelope);
    expect(await loadCachedEnvelope(URL)).toEqual(envelope);
    expect(hasSeenRealReport()).toBe(true);
  });

  it("ignoriert Müll im Speicher", async () => {
    const files = stubBrowser();
    files.set(URL, new Response("<html>"));
    expect(await loadCachedEnvelope(URL)).toBeNull();
    files.set(URL, Response.json({ v: 9 }));
    expect(await loadCachedEnvelope(URL)).toBeNull();
  });

  it("läuft auch ohne Cache-Speicher", async () => {
    const envelope = await encryptJson({ a: 1 }, "test-code-nur-hier");
    vi.stubGlobal("caches", undefined);
    await cacheEnvelope(URL, envelope);
    expect(await loadCachedEnvelope(URL)).toBeNull();
  });
});
