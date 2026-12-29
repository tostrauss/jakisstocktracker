import { createHash } from "node:crypto";
import { XMLParser } from "fast-xml-parser";
import type { SourceStatus } from "../../shared/types.ts";
import type { FeedConfig } from "./config.ts";
import { plural } from "./format.ts";
import type { HttpClient } from "./http.ts";

/** Schlagzeile aus einem Feed. Beschreibungstexte werden bewusst nicht übernommen. */
export interface RawNews {
  id: string;
  sourceId: string;
  sourceName: string;
  title: string;
  url: string;
  publishedAt: string;
  language: "de" | "en";
  /** Börsenkürzel, falls die Quelle sie mitliefert. */
  tickers: string[];
}

export interface FeedResult {
  items: RawNews[];
  statuses: SourceStatus[];
  healthy: number;
  warnings: string[];
}

const MAX_TITLE_CHARS = 300;
const FUTURE_TOLERANCE_MS = 60 * 60 * 1000;

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", shy: "",
  auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß",
  euro: "€", pound: "£", yen: "¥", cent: "¢", sect: "§", deg: "°", middot: "·", bull: "•",
  ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", sbquo: "‚", ldquo: "“",
  rdquo: "”", bdquo: "„", laquo: "«", raquo: "»", lsaquo: "‹", rsaquo: "›",
  copy: "©", reg: "®", trade: "™", times: "×", frac12: "½", plusmn: "±",
  aacute: "á", agrave: "à", acirc: "â", atilde: "ã", aring: "å", aelig: "æ", ccedil: "ç",
  eacute: "é", egrave: "è", ecirc: "ê", euml: "ë", iacute: "í", igrave: "ì", icirc: "î",
  iuml: "ï", ntilde: "ñ", oacute: "ó", ograve: "ò", ocirc: "ô", otilde: "õ", oslash: "ø",
  uacute: "ú", ugrave: "ù", ucirc: "û", yacute: "ý", Eacute: "É", Oslash: "Ø", Aring: "Å",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,30});/gi, (whole, body: string) => {
    if (body.startsWith("#")) {
      const hex = body[1] === "x" || body[1] === "X";
      const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
      const valid = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
      return valid ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[body] ?? whole;
  });
}

/** Macht aus Feed-Text reinen Text. Zwei Durchgänge, weil viele Feeds doppelt kodieren. */
export function cleanText(raw: string): string {
  return decodeEntities(decodeEntities(raw))
    .replace(/<\/?[a-z!][^>]*>/gi, " ")
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Nur https, ohne Zugangsdaten, ohne Sprungmarke und Werbeparameter. */
export function cleanUrl(raw: string): string | null {
  const text = decodeEntities(raw).trim();
  if (!URL.canParse(text)) return null;
  const url = new URL(text);
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return null;
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_.*|mod|siteid|rss|ref|cmpid|at_medium|at_campaign)$/i.test(key)) {
      url.searchParams.delete(key);
    }
  }
  return url.toString();
}

export function titleKey(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function urlKey(url: string): string {
  const parsed = new URL(url);
  return `${parsed.host.replace(/^www\./, "")}${parsed.pathname.replace(/\/$/, "")}${parsed.search}`;
}

export function newsId(sourceId: string, url: string): string {
  return `n${createHash("sha256").update(`${sourceId}|${urlKey(url)}`).digest("hex").slice(0, 12)}`;
}

/** Entfernt Meldungen mit gleicher Adresse oder gleicher Überschrift, die erste gewinnt. */
export function dedupe<T extends { title: string; url: string }>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const keys = [`t:${titleKey(item.title)}`, `u:${urlKey(item.url)}`];
    if (keys.some((key) => seen.has(key))) return false;
    for (const key of keys) seen.add(key);
    return true;
  });
}

/** Klickköder und Kaufaufrufe sagen nichts über ein Unternehmen aus. */
const CLICKBAIT =
  /\b(should you buy|better (buy|stock)|prediction:|millionaire|no-brainer|dirt.cheap|hand over fist|stocks? to buy|buy now|buy the dip|if you['’]d invested|would be worth|magnificent stocks?|jetzt (kaufen|einsteigen)|geheimtipp|kursrakete|vervielfach\w*)\b/iu;

export function isClickbait(title: string): boolean {
  return CLICKBAIT.test(title);
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  parseTagValue: false,
  parseAttributeValue: false,
  processEntities: false,
  trimValues: true,
});

type Node = Record<string, unknown>;

function asNode(value: unknown): Node | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Node) : null;
}

function asList(value: unknown): unknown[] {
  if (value === undefined || value === null || value === "") return [];
  return Array.isArray(value) ? value : [value];
}

function textOf(value: unknown): string {
  const first = Array.isArray(value) ? value[0] : value;
  if (typeof first === "string") return first;
  if (typeof first === "number") return String(first);
  const node = asNode(first);
  return node && typeof node["#text"] === "string" ? node["#text"] : "";
}

interface ParsedItem {
  title: string;
  link: string;
  date: string;
  categories: string[];
  tickers: string[];
}

/** Liest RSS 2.0 und RSS 1.0 (RDF). Wirft, wenn der Inhalt kein Feed ist. */
export function parseFeedXml(xml: string): ParsedItem[] {
  let root: Node | null;
  try {
    root = asNode(parser.parse(xml));
  } catch {
    root = null;
  }
  const channel = asNode(asNode(root?.rss)?.channel);
  const rdf = asNode(root?.["rdf:RDF"]);
  if (!channel && !rdf) throw new Error("Der Inhalt ist kein RSS-Feed.");
  return asList(channel ? channel.item : rdf?.item).flatMap((entry) => {
    const item = asNode(entry);
    if (!item) return [];
    const about = item["@_rdf:about"];
    return [
      {
        title: cleanText(textOf(item.title)),
        link: textOf(item.link) || (typeof about === "string" ? about : ""),
        date: textOf(item.pubDate) || textOf(item["dc:date"]),
        categories: [...asList(item.category), ...asList(item["dc:subject"])]
          .map((c) => cleanText(textOf(c)))
          .filter((c) => c !== ""),
        tickers: asList(item["nasdaq:tickers"])
          .flatMap((t) => textOf(t).split(/[,;\s]+/))
          .map((t) => t.trim().toUpperCase())
          .filter((t) => /^[A-Z]{1,5}([.-][A-Z])?$/.test(t)),
      },
    ];
  });
}

/** Wendet Rubrik, Ausschlussregeln, Linkprüfung und Höchstalter an. */
export function readFeed(xml: string, feed: FeedConfig, now: Date, maxAgeHours: number): RawNews[] {
  const wanted = feed.includeCategories.map((c) => c.toLowerCase());
  const oldest = now.getTime() - maxAgeHours * 3_600_000;
  const items = parseFeedXml(xml).flatMap((item): RawNews[] => {
    if (item.title === "" || item.title.length > MAX_TITLE_CHARS) return [];
    if (wanted.length > 0 && !item.categories.some((c) => wanted.includes(c.toLowerCase()))) return [];
    if (feed.excludeTitlePatterns.some((p) => p.test(item.title)) || isClickbait(item.title)) return [];
    const url = cleanUrl(item.link);
    const published = Date.parse(item.date);
    if (url === null || !Number.isFinite(published)) return [];
    if (published < oldest || published > now.getTime() + FUTURE_TOLERANCE_MS) return [];
    return [
      {
        id: newsId(feed.id, url),
        sourceId: feed.id,
        sourceName: feed.name,
        title: item.title,
        url,
        publishedAt: new Date(Math.min(published, now.getTime())).toISOString(),
        language: feed.language,
        tickers: item.tickers,
      },
    ];
  });
  return dedupe(items);
}

async function fetchFeed(
  http: HttpClient,
  feed: FeedConfig,
  now: Date,
  maxAgeHours: number,
): Promise<{ items: RawNews[]; status: SourceStatus }> {
  const status = (items: RawNews[], error: string | null) => ({
    items,
    status: {
      id: feed.id,
      name: feed.name,
      url: feed.homepage,
      ok: error === null,
      itemCount: items.length,
      error,
    },
  });
  try {
    const xml = await http.text(feed.url, {
      headers: { Accept: "application/rss+xml, application/rdf+xml, application/xml, text/xml" },
      timeoutMs: 20_000,
    });
    const items = readFeed(xml, feed, now, maxAgeHours);
    return status(
      items,
      items.length > 0 ? null : `Keine passende Meldung aus den letzten ${maxAgeHours} Stunden.`,
    );
  } catch (error) {
    return status([], http.redact(error instanceof Error ? error.message : "Unbekannter Fehler."));
  }
}

/** Erst alle Hauptquellen, dann Reservequellen der Reihe nach, bis genug frische Quellen da sind. */
export async function collectFeeds(
  http: HttpClient,
  config: { requiredHealthy: number; feeds: readonly FeedConfig[] },
  now: Date,
  maxAgeHours: number,
): Promise<FeedResult> {
  const results = await Promise.all(
    config.feeds.filter((f) => f.role === "main").map((f) => fetchFeed(http, f, now, maxAgeHours)),
  );
  const healthyCount = (): number => results.filter((r) => r.status.ok).length;
  for (const feed of config.feeds.filter((f) => f.role === "backup")) {
    if (healthyCount() >= config.requiredHealthy) break;
    results.push(await fetchFeed(http, feed, now, maxAgeHours));
  }
  const healthy = healthyCount();
  const warnings: string[] = [];
  if (healthy < config.requiredHealthy) {
    const delivered =
      healthy === 0
        ? "Heute hat keine Nachrichtenquelle frische Meldungen geliefert."
        : `Heute ${healthy === 1 ? "hat" : "haben"} nur ${plural(healthy, "Nachrichtenquelle", "Nachrichtenquellen")} frische Meldungen geliefert.`;
    warnings.push(`${delivered} Geplant sind mindestens ${config.requiredHealthy}.`);
  }
  return {
    items: dedupe(results.flatMap((r) => r.items)),
    statuses: results.map((r) => r.status),
    healthy,
    warnings,
  };
}
