import type { NewsItem, NewsTopic } from "../../shared/types.ts";
import { plural, signed } from "./format.ts";
import { titleKey } from "./feeds.ts";
import { averageSentiment } from "./sentiment.ts";

export const MAX_TOPICS = 5;

const STOPWORDS = new Set(
  `der die das den dem des ein eine einen einem einer und oder aber auch auf aus bei bis durch für gegen im in
   ins ist mit nach nicht noch nur ob ohne seit sich sie sind über um unter vom von vor war was wegen weiter wenn
   wer wie wird werden zu zum zur am an als er es hat haben ihr ihre mehr neue neuer neues neuen so was welche
   aktie aktien börse the a an and or but of on in to for from with by at as is are was were be been has have had
   it its this that these those will would could can may after before over under more new says say why how what
   when who stock stocks shares share market markets here s`.split(/\s+/),
);

function keywords(title: string): Set<string> {
  return new Set(
    titleKey(title)
      .split(" ")
      .filter((w) => w.length > 2 && !STOPWORDS.has(w))
      .map((w) => (w.length > 7 ? w.slice(0, 7) : w)),
  );
}

function overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  return shared / (a.size + b.size - shared);
}

function sameStory(a: NewsItem, b: NewsItem, wordsA: Set<string>, wordsB: Set<string>): boolean {
  const similarity = overlap(wordsA, wordsB);
  if (similarity >= 0.34) return true;
  return a.isins.some((isin) => b.isins.includes(isin)) && similarity >= 0.15;
}

/** Themen ohne KI: ähnliche Schlagzeilen bündeln, nach Zahl der Quellen und Aktualität reihen. */
export function clusterTopics(news: readonly NewsItem[]): NewsTopic[] {
  const newestFirst = [...news].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const clusters: { items: NewsItem[]; words: Set<string>[] }[] = [];
  for (const item of newestFirst) {
    const words = keywords(item.title);
    const home = clusters.find((c) =>
      c.items.some((other, i) => sameStory(item, other, words, c.words[i] ?? new Set())),
    );
    if (home) {
      home.items.push(item);
      home.words.push(words);
    } else {
      clusters.push({ items: [item], words: [words] });
    }
  }
  const sourceCount = (items: readonly NewsItem[]): number => new Set(items.map((i) => i.sourceId)).size;
  return clusters
    .map((c) => c.items)
    // Die Reihung ist stabil, bei gleicher Quellenzahl steht das neuere Thema vorn.
    .sort((a, b) => sourceCount(b) - sourceCount(a))
    .slice(0, MAX_TOPICS)
    .flatMap((items) => {
      const lead = items.find((i) => i.language === "de") ?? items[0];
      if (!lead) return [];
      return [
        {
          headline: lead.title,
          summary: null,
          whyItMatters: null,
          sentiment: averageSentiment(items.map((i) => i.sentiment)),
          newsIds: items.map((i) => i.id),
        },
      ];
    });
}

/** Stimmungstext aus Zählung und S&P-500-Bewegung. */
export function describeMood(
  news: readonly NewsItem[],
  benchmarkChangePct: number | null,
): { score: number; text: string } {
  const benchmark =
    benchmarkChangePct === null
      ? ""
      : ` Der S&P 500 veränderte sich am letzten Handelstag um ${signed(benchmarkChangePct)} % (gemessen am ETF SPY).`;
  if (news.length === 0) {
    return { score: 0, text: `Heute liegen keine Schlagzeilen vor.${benchmark}` };
  }
  const score = averageSentiment(news.map((n) => n.sentiment));
  const label =
    score >= 25 ? "positiv" : score >= 8 ? "leicht positiv" : score > -8 ? "ausgeglichen" : score > -25 ? "leicht negativ" : "negativ";
  const good = news.filter((n) => n.sentiment > 10).length;
  const bad = news.filter((n) => n.sentiment < -10).length;
  return {
    score,
    text: `Die Stimmung in ${plural(news.length, "Schlagzeile", "Schlagzeilen")} ist ${label}: ${good} positiv, ${bad} negativ, ${news.length - good - bad} neutral.${benchmark}`,
  };
}
