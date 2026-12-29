import { describe, expect, it } from "vitest";
import { CallBudgetError, HttpClient, HttpError, RateLimiter, redact, type FetchLike } from "../src/http.ts";
import { client, json, noSleep } from "./helpers.ts";

const KEY = "geheim-1234567890";

describe("Schwärzung", () => {
  it("entfernt bekannte Schlüssel überall", () => {
    expect(redact(`Fehler mit ${KEY} und nochmal ${KEY}`, [KEY])).toBe("Fehler mit *** und nochmal ***");
    expect(redact("https://x.example/?q=a%2Fb%2Bc12", ["a/b+c12"])).toBe("https://x.example/?q=***");
  });

  it("entfernt auch unbekannte Schlüssel nach ihrem Muster", () => {
    expect(redact("https://finnhub.io/api?symbol=A&token=abc123&x=1")).toBe(
      "https://finnhub.io/api?symbol=A&token=***&x=1",
    );
    expect(redact("/query?function=GLOBAL_QUOTE&apikey=ABCDEF")).toBe("/query?function=GLOBAL_QUOTE&apikey=***");
    expect(redact('{"x-api-key":"sk-ant-abc","ok":1}')).toBe('{"x-api-key":"***","ok":1}');
    expect(redact("X-Finnhub-Token: abc123")).toBe("X-Finnhub-Token: ***");
  });

  it("nennt in Fehlern nur den Host, nie Adresse oder Ursache", async () => {
    const url = `https://www.alphavantage.co/query?apikey=${KEY}`;
    const failing: FetchLike[] = [
      async () => new Response("", { status: 403 }),
      async () => {
        throw new TypeError(`fetch failed: ${url}`);
      },
    ];
    for (const fetch of failing) {
      const error = await client(fetch).text(url).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HttpError);
      expect(JSON.stringify(error) + String(error) + String((error as Error).cause)).not.toContain(KEY);
      expect(String(error)).toContain("www.alphavantage.co");
    }
  });
});

describe("Wiederholung", () => {
  const run = async (statuses: number[], headers: Record<string, string> = {}) => {
    const waits: number[] = [];
    let calls = 0;
    const http = new HttpClient({
      fetch: async () => {
        const status = statuses[calls] ?? 200;
        calls += 1;
        return new Response("ok", { status, headers });
      },
      sleep: async (ms) => void waits.push(ms),
    });
    const result = await http.text("https://api.example.com/").catch((e: unknown) => (e as HttpError).status);
    return { calls, waits, result };
  };

  it("versucht es bei 429 und 5xx mit wachsender Pause noch einmal", async () => {
    expect(await run([500, 503, 200])).toEqual({ calls: 3, waits: [1_000, 2_000], result: "ok" });
    expect((await run([429, 200])).waits).toEqual([15_000]);
    expect((await run([429, 200], { "retry-after": "7" })).waits).toEqual([7_000]);
  });

  it("gibt bei anderen Fehlern sofort und sonst nach drei Versuchen auf", async () => {
    expect(await run([404])).toEqual({ calls: 1, waits: [], result: 404 });
    expect((await run([500, 500, 500, 200])).calls).toBe(3);
  });

  it("wiederholt nach Zeitüberschreitung", async () => {
    let calls = 0;
    const http = client(async () => {
      calls += 1;
      if (calls === 1) throw new DOMException("zu langsam", "TimeoutError");
      return json({ a: 1 });
    });
    expect(await http.json("https://api.example.com/")).toEqual({ a: 1 });
  });
});

describe("Tempolimit", () => {
  it("hält den Abstand zwischen zwei Abrufen ein", async () => {
    const waits: number[] = [];
    const limiter = new RateLimiter({ minIntervalMs: 1_000, now: () => 0, sleep: async (ms) => void waits.push(ms) });
    await limiter.acquire();
    await limiter.acquire();
    await limiter.acquire();
    expect(waits).toEqual([1_000, 2_000]);
  });

  it("stoppt am Tageslimit", async () => {
    const limiter = new RateLimiter({ minIntervalMs: 0, maxCalls: 1, sleep: noSleep });
    await limiter.acquire();
    await expect(limiter.acquire()).rejects.toBeInstanceOf(CallBudgetError);
  });
});
