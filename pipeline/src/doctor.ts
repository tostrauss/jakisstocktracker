import { resolve } from "node:path";
import type { Instrument } from "../../shared/types.ts";
import { AlphaVantageLimitError, fetchAlphaVantageQuote } from "./alphavantage.ts";
import { loadConfig, parseExtraInstruments } from "./config.ts";
import { maxNewsAgeHours, viennaDate } from "./dates.ts";
import { ECB_URL, parseEcbXml } from "./ecb.ts";
import { readFeed } from "./feeds.ts";
import { FinnhubAuthError, FinnhubClient } from "./finnhub.ts";
import { HttpClient, HttpError, RateLimiter, realSleep, type FetchLike, type Sleep } from "./http.ts";
import { API_VERSION, DEFAULT_MODEL } from "./llm.ts";
import { ALPHAVANTAGE_INTERVAL_MS, isMain, readSecrets, secretValues, type Env } from "./run.ts";
import { loadPreviousState } from "./state.ts";

export interface CheckResult {
  name: string;
  /** "aus" heißt: freiwillig und nicht eingerichtet. */
  state: "ok" | "fehler" | "aus";
  hint: string;
  required: boolean;
}

export interface DoctorOptions {
  env: Env;
  fetch: FetchLike;
  sleep: Sleep;
  now: () => Date;
  configDir: string;
  outputFile: string;
}

/** Prüft jeden Schlüssel und jede Quelle genau einmal. */
export async function runDoctor(options: DoctorOptions): Promise<CheckResult[]> {
  const { env } = options;
  const http = new HttpClient({ fetch: options.fetch, sleep: options.sleep, secrets: secretValues(env) });
  const now = options.now();
  const results: CheckResult[] = [];
  const check = async (name: string, required: boolean, run: () => Promise<string>): Promise<void> => {
    try {
      results.push({ name, required, state: "ok", hint: await run() });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unbekannter Fehler.";
      results.push({ name, required, state: "fehler", hint: http.redact(message) });
    }
  };
  const off = (name: string, hint: string): void => {
    results.push({ name, required: false, state: "aus", hint });
  };

  const config = await loadConfig(options.configDir);
  await check("Pflicht-Secrets", true, async () => {
    readSecrets(env);
    return "FINNHUB_API_KEY und APP_CODE sind eingetragen.";
  });
  const appCode = env.APP_CODE?.trim();
  if (appCode) {
    await check("Letzter Bericht", true, async () => {
      const state = await loadPreviousState(options.outputFile, appCode);
      return `Der Code passt. Einträge in der Bilanz: ${state.history.length}.`;
    });
  }
  const finnhubKey = env.FINNHUB_API_KEY?.trim();
  if (finnhubKey) {
    await check("Finnhub", true, async () => {
      const client = new FinnhubClient(http, finnhubKey, new RateLimiter({ minIntervalMs: 0 }));
      try {
        if ((await client.quote("AAPL")) === null) throw new Error("Finnhub antwortet, liefert aber keinen Kurs.");
      } catch (error) {
        if (error instanceof FinnhubAuthError) throw error;
        throw new Error(`${error instanceof Error ? error.message : ""} Später noch einmal versuchen.`.trim());
      }
      return "Der Schlüssel funktioniert.";
    });
  }
  const alphaKey = env.ALPHAVANTAGE_API_KEY?.trim();
  // Ein gemeinsames Tempolimit für alle Abrufe, sonst meldet der Anbieter ein Limit, das keines ist.
  const alphaLimiter = new RateLimiter({ minIntervalMs: ALPHAVANTAGE_INTERVAL_MS, sleep: options.sleep });
  const probe = config.instruments.find((i) => i.provider === "alphavantage");
  const ownTitles = env.EXTRA_INSTRUMENTS?.trim() ? readOwnTitles(env.EXTRA_INSTRUMENTS) : null;
  const ownAlpha = ownTitles?.filter((i) => i.provider === "alphavantage") ?? [];
  if (!alphaKey) {
    off("Alpha Vantage", "Freiwillig. Ohne ALPHAVANTAGE_API_KEY fehlen Tageskurse für ETFs.");
  } else if (probe && ownAlpha.length === 0) {
    // Eigene Titel prüfen den Schlüssel schon mit, das spart einen der 25 Abrufe pro Tag.
    await check("Alpha Vantage", false, async () => {
      try {
        const quote = await fetchAlphaVantageQuote(http, alphaKey, probe.symbol, alphaLimiter);
        if (quote === null) throw new Error("Alpha Vantage antwortet, kennt aber den Testwert nicht.");
      } catch (error) {
        if (error instanceof AlphaVantageLimitError) {
          throw new Error("Tageslimit erreicht oder Schlüssel falsch. Morgen noch einmal prüfen.");
        }
        throw error;
      }
      return "Der Schlüssel funktioniert. Diese Prüfung hat einen der 25 Abrufe pro Tag verbraucht.";
    });
  }
  if (env.EXTRA_INSTRUMENTS?.trim()) {
    // Das Protokoll ist öffentlich, daher nur Zahlen und keine Kürzel.
    await check("Eigene Depottitel", false, async () => {
      const extra = parseExtraInstruments(env.EXTRA_INSTRUMENTS);
      const alpha = extra.filter((i) => i.provider === "alphavantage");
      if (alpha.length > 0 && !alphaKey) {
        throw new Error("Dafür fehlt das Secret ALPHAVANTAGE_API_KEY.");
      }
      const unknown: number[] = [];
      for (const [index, instrument] of extra.entries()) {
        if (instrument.provider !== "alphavantage" || !alphaKey) continue;
        const quote = await fetchAlphaVantageQuote(http, alphaKey, instrument.symbol, alphaLimiter);
        if (quote === null) unknown.push(index + 1);
      }
      if (unknown.length > 0) {
        throw new Error(`Für Eintrag ${unknown.join(", ")} gibt es keinen Kurs. Bitte das Kürzel prüfen.`);
      }
      return `Einträge gelesen: ${extra.length}, davon bei Alpha Vantage geprüft: ${alpha.length}.`;
    });
  }
  const anthropicKey = env.ANTHROPIC_API_KEY?.trim();
  if (!anthropicKey) {
    off("KI-Zusammenfassung", "Freiwillig. Ohne ANTHROPIC_API_KEY kommen die Themen aus festen Regeln.");
  } else {
    await check("KI-Zusammenfassung", false, async () => {
      // Diese Abfrage prüft Schlüssel und Modellnamen, ohne Text zu erzeugen.
      const model = env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL;
      try {
        await http.json(`https://api.anthropic.com/v1/models/${encodeURIComponent(model)}`, {
          headers: { "x-api-key": anthropicKey, "anthropic-version": API_VERSION },
        });
      } catch (error) {
        if (error instanceof HttpError && error.status === 401) {
          throw new Error("Der Schlüssel ANTHROPIC_API_KEY wird abgelehnt.");
        }
        if (error instanceof HttpError && error.status === 404) {
          throw new Error("Das Modell aus ANTHROPIC_MODEL gibt es nicht.");
        }
        throw error;
      }
      return "Schlüssel und Modell passen.";
    });
  }
  await check("Wechselkurs der EZB", true, async () => {
    if (parseEcbXml(await http.text(ECB_URL)) === null) throw new Error("Die EZB-Datei enthält keinen Dollarkurs.");
    return "Der Dollarkurs ist da.";
  });
  const maxAge = maxNewsAgeHours(viennaDate(now));
  for (const feed of config.feeds) {
    await check(`Quelle ${feed.name}`, false, async () => {
      const count = readFeed(await http.text(feed.url), feed, now, maxAge).length;
      if (count === 0) throw new Error(`Erreichbar, aber ohne passende Meldung aus den letzten ${maxAge} Stunden.`);
      return `Passende frische Meldungen: ${count}.`;
    });
  }
  return results;
}

/** Null bei ungültigem Aufbau. Die genaue Meldung kommt aus der eigenen Prüfung. */
function readOwnTitles(raw: string): Instrument[] | null {
  try {
    return parseExtraInstruments(raw);
  } catch {
    return null;
  }
}

export function formatResults(results: readonly CheckResult[]): string {
  const label = { ok: "OK    ", fehler: "Fehler", aus: "Aus   " } as const;
  return results.map((r) => `${label[r.state]}  ${r.name}: ${r.hint}`).join("\n");
}

/** Nur Pflichtteile und zu wenige Nachrichtenquellen lassen die Prüfung scheitern. */
export function isHealthy(results: readonly CheckResult[], requiredFeeds: number): boolean {
  const feedsOk = results.filter((r) => r.name.startsWith("Quelle ") && r.state === "ok").length;
  return results.every((r) => !r.required || r.state === "ok") && feedsOk >= requiredFeeds;
}

if (isMain(import.meta.url)) {
  const configDir = resolve("config");
  const results = await runDoctor({
    env: process.env,
    fetch: (url, init) => fetch(url, init),
    sleep: realSleep,
    now: () => new Date(),
    configDir,
    outputFile: resolve("public/data/latest.enc.json"),
  });
  console.log(formatResults(results));
  const { requiredHealthy } = await loadConfig(configDir);
  if (!isHealthy(results, requiredHealthy)) {
    console.error("Mindestens ein nötiger Teil funktioniert nicht.");
    process.exit(1);
  }
}
