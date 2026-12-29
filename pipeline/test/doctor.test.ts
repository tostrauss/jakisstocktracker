import { describe, expect, it } from "vitest";
import { formatResults, isHealthy, runDoctor } from "../src/doctor.ts";
import type { FetchLike } from "../src/http.ts";
import type { Env } from "../src/run.ts";
import { fixture, json, noSleep, NOW } from "./helpers.ts";

const env = {
  FINNHUB_API_KEY: "finnhub-schluessel-1",
  APP_CODE: "berg-tennis-kaffee",
  ALPHAVANTAGE_API_KEY: "ALPHASCHLUESSEL2",
  ANTHROPIC_API_KEY: "sk-ant-schluessel-3",
} satisfies Env;

const rss =
  "<rss><channel><item><title>Börse freundlich</title><category>Wirtschaft</category><link>https://a.example.com/1</link><pubDate>Mon, 28 Dec 2026 20:00:00 GMT</pubDate></item></channel></rss>";

const fetch: FetchLike = async (raw) => {
  const { host } = new URL(raw);
  if (host === "finnhub.io") return json({ c: 100, dp: 1, pc: 99, t: 1_798_491_600 });
  if (host === "www.alphavantage.co") return json({ Information: `Key ${env.ALPHAVANTAGE_API_KEY} limit` });
  if (host === "api.anthropic.com") return json({ error: {} }, 401);
  if (host === "www.ecb.europa.eu") return new Response(fixture("ecb.xml"));
  return new Response(rss);
};

const run = (environment: Env) =>
  runDoctor({ env: environment, fetch, sleep: noSleep, now: () => NOW, configDir: "config", outputFile: "/gibt/es/nicht" });

describe("Prüfung der Einrichtung", () => {
  it("zeigt je Teil OK oder Fehler mit Hinweis und nie einen Schlüssel", async () => {
    const results = await run(env);
    const text = formatResults(results);
    expect(text).toMatch(/OK +Finnhub: Der Schlüssel funktioniert\./);
    expect(text).toMatch(/Fehler +Alpha Vantage: Tageslimit erreicht/);
    expect(text).toMatch(/Fehler +KI-Zusammenfassung: Der Schlüssel ANTHROPIC_API_KEY wird abgelehnt\./);
    for (const secret of Object.values(env)) expect(text).not.toContain(secret);
    // Freiwillige Teile dürfen fehlen
    expect(isHealthy(results, 3)).toBe(true);
  });

  it("fragt bei Alpha Vantage im erlaubten Tempo und spart bei eigenen Titeln den Testabruf", async () => {
    const asked: string[] = [];
    const waits: number[] = [];
    const countingFetch: FetchLike = async (raw, init) => {
      const url = new URL(raw);
      if (url.host !== "www.alphavantage.co") return fetch(raw, init);
      asked.push(url.searchParams.get("symbol") ?? "");
      return json({ "Global Quote": { "05. price": "10", "07. latest trading day": "2026-12-28", "08. previous close": "10" } });
    };
    const check = (environment: Env) =>
      runDoctor({
        env: environment,
        fetch: countingFetch,
        sleep: async (ms) => void waits.push(ms),
        now: () => NOW,
        configDir: "config",
        outputFile: "/gibt/es/nicht",
      });

    const own = await check({ ...env, EXTRA_INSTRUMENTS: "DE000BASF111:BAS.DEX:EUR,DE0005190003:BMW.DEX:EUR" });
    expect(asked).toEqual(["BAS.DEX", "BMW.DEX"]);
    expect(waits).toHaveLength(1);
    expect(waits[0]).toBeGreaterThan(12_000);
    expect(own.some((r) => r.name === "Alpha Vantage")).toBe(false);
    expect(own.find((r) => r.name === "Eigene Depottitel")?.state).toBe("ok");
    expect(formatResults(own)).not.toMatch(/BAS|BMW|DE000/);

    asked.length = 0;
    // Ohne prüfbare eigene Titel gibt es wieder genau einen Testabruf
    for (const extra of ["US0378331005:AAPL:USD", "kaputt"]) await check({ ...env, EXTRA_INSTRUMENTS: extra });
    expect(asked).toHaveLength(2);
  });

  it("schlägt ohne Pflicht-Secrets fehl", async () => {
    const results = await run({});
    expect(isHealthy(results, 3)).toBe(false);
    expect(formatResults(results)).toContain("Das Secret FINNHUB_API_KEY fehlt.");
    expect(results.find((r) => r.name === "Alpha Vantage")?.state).toBe("aus");
  });
});
