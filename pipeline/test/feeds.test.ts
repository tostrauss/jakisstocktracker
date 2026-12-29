import { describe, expect, it } from "vitest";
import type { FeedConfig } from "../src/config.ts";
import { maxNewsAgeHours } from "../src/dates.ts";
import { cleanText, cleanUrl, collectFeeds, isClickbait, parseFeedXml, readFeed } from "../src/feeds.ts";
import type { FetchLike } from "../src/http.ts";
import { client, fixture, NOW } from "./helpers.ts";

const feed = (overrides: Partial<FeedConfig> = {}): FeedConfig => ({
  id: "test",
  name: "Test",
  url: "https://news.example.com/rss",
  homepage: "https://news.example.com/",
  language: "de",
  role: "main",
  includeCategories: [],
  excludeTitlePatterns: [],
  ...overrides,
});

describe("RSS 2.0", () => {
  const items = readFeed(fixture("rss2.xml"), feed(), NOW, 48);

  it("dekodiert Zeichen, entfernt HTML und säubert den Link", () => {
    expect(items[0]).toMatchObject({
      title: "Apple & Microsoft steigen – Börse freundlich",
      url: "https://news.example.com/a?id=7",
      publishedAt: "2026-12-28T17:30:00.000Z",
      tickers: ["AAPL", "MSFT"],
    });
  });

  it("behält nur frische Meldungen mit https-Link und ohne Doppelte", () => {
    expect(items.map((i) => i.title)).toEqual([
      "Apple & Microsoft steigen – Börse freundlich",
      "Zweite gute Meldung über Siemens",
    ]);
  });

  it("übernimmt keinen Beschreibungstext", () => {
    expect(JSON.stringify(items)).not.toContain("GEHEIMER");
  });
});

describe("RSS 1.0 (RDF)", () => {
  it("nutzt dc:date und behält nur die gewünschte Rubrik", () => {
    const items = readFeed(fixture("rdf.xml"), feed({ includeCategories: ["Wirtschaft"] }), NOW, 48);
    expect(items.map((i) => i.title)).toEqual([
      "Leitzins bleibt unverändert",
      "Industrie meldet mehr Aufträge",
    ]);
    expect(items[0]?.publishedAt).toBe("2026-12-28T19:15:00.000Z");
    expect(items[1]?.url).toBe("https://example.org/stories/3/");
  });
});

describe("Bausteine", () => {
  it("lehnt fremde Inhalte ab", () => {
    expect(() => parseFeedXml("<html><body>Wartung</body></html>")).toThrow(/kein RSS-Feed/);
  });

  it("löst doppelt kodierte Zeichen auf", () => {
    expect(cleanText("K&amp;ouml;ln &amp;amp; Bonn&nbsp;")).toBe("Köln & Bonn");
  });

  it("lässt nur https ohne Zugangsdaten durch", () => {
    expect(cleanUrl("https://user:pw@example.com/")).toBeNull();
    expect(cleanUrl("http://example.com/")).toBeNull();
    expect(cleanUrl("data:text/html,x")).toBeNull();
    expect(cleanUrl("https://example.com/x?utm_medium=rss")).toBe("https://example.com/x");
  });

  it("erkennt Klickköder", () => {
    expect(isClickbait("Should You Buy Nvidia Before January?")).toBe(true);
    expect(isClickbait("Nvidia raises outlook")).toBe(false);
  });

  it("erlaubt rund um Wochenende und Feiertage ältere Meldungen", () => {
    expect(maxNewsAgeHours("2026-12-29")).toBe(48); // Dienstag, Montag war Handelstag
    expect(maxNewsAgeHours("2026-12-28")).toBe(96); // Montag
    expect(maxNewsAgeHours("2026-04-03")).toBe(96); // Karfreitag
    expect(maxNewsAgeHours("2026-04-07")).toBe(96); // Dienstag nach Ostermontag
    expect(maxNewsAgeHours("2026-06-10")).toBe(48);
  });
});

describe("Reservequellen", () => {
  const rss = (title: string): string =>
    `<rss><channel><item><title>${title}</title><link>https://x.example.com/${encodeURIComponent(title)}</link><pubDate>Mon, 28 Dec 2026 20:00:00 GMT</pubDate></item></channel></rss>`;
  const feeds = [
    feed({ id: "h1", url: "https://h1.example.com/" }),
    feed({ id: "h2", url: "https://h2.example.com/" }),
    feed({ id: "h3", url: "https://h3.example.com/" }),
    feed({ id: "r1", url: "https://r1.example.com/", role: "backup" }),
    feed({ id: "r2", url: "https://r2.example.com/", role: "backup" }),
  ];
  const collect = async (broken: string[]) => {
    const asked: string[] = [];
    const fetch: FetchLike = async (url) => {
      const id = new URL(url).host.slice(0, 2);
      asked.push(id);
      return broken.includes(id) ? new Response("", { status: 404 }) : new Response(rss(`Meldung ${id}`));
    };
    const result = await collectFeeds(client(fetch), { requiredHealthy: 3, feeds }, NOW, 48);
    return { asked, result };
  };

  it("fragt sie nur, wenn Hauptquellen ausfallen, und nur so viele wie nötig", async () => {
    const all = await collect([]);
    expect(all.asked).toEqual(["h1", "h2", "h3"]);
    expect(all.result.warnings).toEqual([]);

    const one = await collect(["h3"]);
    expect(one.asked).toEqual(["h1", "h2", "h3", "r1"]);
    expect(one.result.healthy).toBe(3);
    expect(one.result.statuses.find((s) => s.id === "h3")).toMatchObject({
      ok: false,
      itemCount: 0,
      error: "h3.example.com antwortet mit Status 404.",
    });
  });

  it("warnt, wenn weniger als drei Quellen liefern", async () => {
    const { result } = await collect(["h2", "h3", "r1"]);
    expect(result.healthy).toBe(2);
    expect(result.items).toHaveLength(2);
    expect(result.warnings).toEqual([
      "Heute haben nur 2 Nachrichtenquellen frische Meldungen geliefert. Geplant sind mindestens 3.",
    ]);
  });
});
