import type { UniverseStock } from "../../shared/types.ts";

/** Wendungen, in denen ein Firmenname etwas anderes meint. Sie werden vor der Suche entfernt. */
const OTHER_MEANING: readonly RegExp[] = [
  /\b(oracle of omaha|orakel von omaha)\b/giu,
  /\b(big apple|apple hospitality|apple (pie|juice|cider|orchards?))\b/giu,
  /\bcoca[- ]cola (hbc|europacific\w*|consolidated|femsa)\b/giu,
  /\bamazon (rainforest|river|basin|jungle|region|deforestation|tribes?)\b/giu,
  /\b(gulf intel|intel (chief|agenc\w+|officials?|officers?|community|committee|briefings?|sharing|leaks?))\b/giu,
  /\bdeutschen?[- ]bank[- ](park|stadion|arena|open)\w*/giu,
  /\b(whatsapp|facebook|instagram)[- ](betrug|betrüger|post|gruppe|nachricht|masche|account|konto|star|influencer|nutzer|seite|video|live|hack|scam|user|group|page|message)\w*/giu,
  /(?<!\p{L})(auf|über|per|via|on|in|bei) (whatsapp|facebook|instagram)\b/giu,
  /\b(das|kleines?|kleine|im) (kleine )?alphabet\b|\balphabet (der|des|soup)\b/giu,
  /\bgoogle (searches|search trends|trends|maps)\b|\bgoogle-(suchanfragen|bewertung\w*|suche nach)\b/giu,
  /\bnetflix[- ](serien?|series|films?|filme|doku\w*|shows?|movies?|drama|stars?|hit)\b/giu,
  /\bdisney[- ](prinzessin\w*|princess\w*|films?|filme|movies?|stars?)\b/giu,
  /\bups (and|&|und) downs\b/giu,
  /\bunter der linde\b|\blinde (müller|schmidt)\b/giu,
  /\bcaterpillars?\b(?= (outbreak|infestation|larvae|plague))/giu,
  /\bge (vernova|healthcare)\b/giu,
  /\bmerck kgaa\b/giu,
  /\bnovo holdings\b|\bsantander (consumer|holdings)\b/giu,
  /\bmeta[- ]?(analys[ei]s|analysen?|studien?|ebene|data|daten)\b/giu,
  /\b(h-?1b|student|work|tourist|travel|golden|entry|transit) visas?\b|\bvisas? (rules?|fees?|applications?|applicants?|bans?|programs?|holders?|restrictions?|waivers?|interviews?|requirements?|processing)\b|\bvisa-?(pflicht|antrag|anträge|freiheit|regeln|vergabe)\b/giu,
  // "Price Target Raised" meint nicht die Handelskette
  /\b(price|profit|sales|earnings|growth|inflation|analysts?|analyst's|delivery|revenue|margin|emissions?|climate|takeover|buyout|acquisition|street|its|their|new|raises?|lifts?|cuts?|hikes?|trims?|boosts?|lowers?|slashes|above|below|on|\d+ ?%) targets?\b/giu,
  /\btargets? (price|date|range|zone|audience|funds?|rate)\b/giu,
];

/** Steht so etwas im Titel, geht es nicht um das Unternehmen. */
const VETO: Readonly<Record<string, RegExp>> = {
  RACE: /\b(formel[- ]?1|formula (1|one)|f1|grand prix|scuderia|leclerc|hamilton|rennen|qualifying|pole position|le mans|unfall|ferrari-fahrer)\b/iu,
  META: /\bpolizei\b|\bbetrugsmasche\b/iu,
};

/** Bei Firmennachrichten steht das Unternehmen fest, dort reichen auch diese kurzen Namen. */
const COMPANY_NEWS_NAMES: Readonly<Record<string, readonly string[]>> = {
  MRK: ["Merck"],
  GE: ["GE", "General Electric"],
  LLY: ["Lilly"],
  UNH: ["United Health"],
  "BRK.B": ["Berkshire", "Buffett"],
  NVO: ["Novo"],
  GO: ["Grocery Outlet"],
};

/** Banken tauchen oft nur als Absender einer Meinung auf. */
const BANKS = new Set(["JPM", "GS", "BAC", "DB", "UBS", "SAN", "BBVA", "ING"]);
const OPINION =
  /(?<!\p{L})(kursziel|ziel|belässt|stuft|einstufung|hebt .{1,40} auf|senkt .{1,40} auf|buy|neutral|overweight|underweight|outperform|equal[- ]weight|price targets?|upgrades?|downgrades?|initiates?|reiterates?|analyst\w*|strateg\w*|economists?|ökonom\w*|volkswirt\w*|expert\w*|studie|umfrage|survey|warnt|warnen|warns?|sees?|sieht|sehen|erwarte[nt]|expects?|rechne[nt]|says?|sagt|prognostizier\w*|forecasts?|predicts?|recommends?|empfiehlt|empfehlen|rät|raten|glaubt|believes?|bullish|bearish|likes?|favou?rs?|top picks?)(?!\p{L})/iu;
const OWN_BUSINESS =
  "aktien?|stock|shares?|earnings|profits?|results|revenue|gewinne?|umsatz|quartal\\w*|bilanz|zahlen|chef\\w*|ceo|dividend\\w*|stellen\\w*|filial\\w*";

/** Wörter direkt nach einem mehrdeutigen Namen, die ein Unternehmen verraten. */
const COMPANY_VERB =
  /^(?:'?s)?[ -](?:aktien?|stock|shares|earnings|sales|profits?|revenue|results|ceo|cfo|reports?|posts?|beats?|misses|says|unveils?|launch(es)?|raises|lifts|boosts|cuts|slashes|trims|falls?|drops?|sinks|slides|slips|slumps?|plunges|tumbles|rises|jumps|surges|soars|climbs|gains|rallies|plans|warns|expects|names|hires|wins|loses|settles|sues|buys|acquires|sells|opens|closes|faces|agrees|announces|expands|invests|partners|delays|recalls|pays|investors|board|guidance|outlook|dividend|steigert|verdient|enttäuscht|steigt|fällt|sinkt|plant|meldet|will|hebt|senkt|baut|streicht|überrascht|übertrifft|verfehlt|kauft|verkauft|investiert|startet|legt|zahlt|muss|droht|warnt|erwartet|erhöht|kürzt|springt|stürzt|bricht|gewinnt|verliert|macht|schließt|eröffnet|einigt|klagt|profitiert|stellt|wächst|schrumpft|entlässt)(?![\p{L}])/iu;
/** Nur am Anfang der Überschrift eindeutig: "Meta to lay off staff". */
const COMPANY_VERB_AT_START = /^(?:'?s)?[ ](?:to|is|has|will|wird|ist|hat)(?![\p{L}])/iu;

const APOSTROPHES = /[’‘`´]/g;

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Kürzel wie SAP müssen genau so geschrieben sein. Bei Namen zählt der erste Buchstabe,
 * damit "Meta Stock" und "META STOCK" passen, "apple" als Obst aber nicht.
 * Statt eines Leerzeichens ist auch ein Bindestrich erlaubt: "Novo-Nordisk-Aktie".
 */
function aliasSource(alias: string): string {
  const text = alias.replace(APOSTROPHES, "'");
  const isAcronym = !/\p{Ll}/u.test(text);
  const body = [...text]
    .map((c, i) => {
      if (c === " ") return "[ -]";
      if (isAcronym || i === 0 || !/\p{L}/u.test(c)) return escape(c);
      return `[${c.toLowerCase()}${c.toUpperCase()}]`;
    })
    .join("");
  const before = isAcronym ? "(?<![\\p{L}\\p{N}&-])" : "(?<![\\p{L}\\p{N}])";
  return `${before}${body}`;
}

const AFTER = "(?:'?[sS])?(?![\\p{L}\\p{N}&])";

function aliasPattern(alias: string): RegExp {
  return new RegExp(`${aliasSource(alias)}${AFTER}`, "gu");
}

function cleaned(title: string): string {
  return OTHER_MEANING.reduce(
    (text, pattern) => text.replace(pattern, " # "),
    title.replace(APOSTROPHES, "'"),
  );
}

/** "(NASDAQ: AAPL)", "(NYSE:V)" oder "$TSLA". Nackte Großbuchstaben zählen nie als Kürzel. */
export function tickersInTitle(title: string): string[] {
  const found = new Set<string>();
  for (const m of title.matchAll(/\b(?:NASDAQ|NYSE|NasdaqGS|Nasdaq)\s*:\s*([A-Z]{1,5}(?:[.-][A-Z])?)\b/g)) {
    if (m[1]) found.add(m[1].replace("-", "."));
  }
  for (const m of title.matchAll(/(?<![\p{L}\p{N}])\$([A-Z]{1,5})(?![\p{L}\p{N}])/gu)) {
    if (m[1]) found.add(m[1]);
  }
  return [...found];
}

/** Namen wie "Target" oder "Visa", die nur mit Zusatz in der Konfiguration stehen. */
function ambiguousNames(stock: UniverseStock): string[] {
  return stock.aliases
    .filter((a) => a.endsWith("-Aktie"))
    .map((a) => a.slice(0, -"-Aktie".length))
    // "On" ist als Wort zu häufig, dafür gibt es keine sichere Regel.
    .filter((name) => name.length > 2 || /\d/.test(name));
}

/** Mehrdeutiger Name mit Firmenwort dahinter: "Target enttäuscht", "Visa verdient mehr". */
function namesAmbiguously(name: string, text: string, anywhere: boolean): boolean {
  for (const match of text.matchAll(aliasPattern(name))) {
    const start = match.index;
    const rest = text.slice(start + name.length);
    const atStart = /^\W*$/u.test(text.slice(0, start)) || /[:|–—]\s*$/u.test(text.slice(0, start));
    if ((atStart || anywhere) && COMPANY_VERB.test(rest)) return true;
    if (atStart && COMPANY_VERB_AT_START.test(rest)) return true;
  }
  return false;
}

/** Eine Bank äußert sich nur über andere, ihre eigenen Geschäfte kommen nicht vor. */
function isBankOpinion(stock: UniverseStock, title: string): boolean {
  const text = title.replace(APOSTROPHES, "'");
  if (!BANKS.has(stock.symbol) || !OPINION.test(text)) return false;
  const names = [...stock.aliases, ...ambiguousNames(stock)].map(aliasSource).join("|");
  const own = new RegExp(
    `(?:${names})(?:'?s?)[ -](?:${OWN_BUSINESS})(?!\\p{L})` +
      `|(?:${OWN_BUSINESS})(?: der| von| of| at| bei)+ (?:${names})` +
      `|(?:${names}) (?:is |was |wird )?(?:downgraded|upgraded|herabgestuft|hochgestuft)`,
    "iu",
  );
  return !own.test(text);
}

export type Matcher = (title: string, tickers?: readonly string[]) => string[];

/** Baut eine Funktion, die zu einer Schlagzeile die passenden ISINs liefert. */
export function createMatcher(universe: readonly UniverseStock[]): Matcher {
  const bySymbol = new Map(universe.map((s) => [s.symbol, s]));
  const patterns = universe
    .flatMap((stock) => stock.aliases.map((alias) => ({ stock, alias, pattern: aliasPattern(alias) })))
    // Lange Namen zuerst, damit "J&J Snack Foods" nicht als Johnson & Johnson zählt.
    .sort((a, b) => b.alias.length - a.alias.length);
  const ambiguous = universe.flatMap((stock) => ambiguousNames(stock).map((name) => ({ stock, name })));

  return (title, tickers = []) => {
    const found = new Set<string>();
    for (const ticker of tickersInTitle(title)) {
      const stock = bySymbol.get(ticker);
      if (stock) found.add(stock.isin);
    }
    // Feeds hängen oft viele Kürzel an. Dann zählen nur Firmen aus der Überschrift, sonst die erstgenannte.
    const tagged = tickers.map((t) => bySymbol.get(t.replace("-", ".")));
    const inTitle = tagged.filter((s) => s !== undefined && mentionsCompany(s, title));
    const fromFeed = tagged.length > 1 && inTitle.length > 0 ? inTitle : tagged.slice(0, 1);
    for (const stock of fromFeed) if (stock) found.add(stock.isin);

    const add = (stock: UniverseStock): void => {
      if (VETO[stock.symbol]?.test(title) || isBankOpinion(stock, title)) return;
      found.add(stock.isin);
    };
    let text = cleaned(title);
    for (const { stock, pattern } of patterns) {
      const masked = text.replace(pattern, " # ");
      if (masked === text) continue;
      text = masked;
      add(stock);
    }
    for (const { stock, name } of ambiguous) {
      if (namesAmbiguously(name, text, false)) add(stock);
    }
    return [...found];
  };
}

/**
 * Prüfung für Firmennachrichten von Finnhub. Dort steht das Unternehmen schon fest,
 * deshalb reicht auch ein sonst mehrdeutiger Name wie "Target", wenn der Zusammenhang passt.
 */
export function mentionsCompany(stock: UniverseStock, title: string): boolean {
  if (tickersInTitle(title).includes(stock.symbol)) return true;
  if (VETO[stock.symbol]?.test(title)) return false;
  if (isBankOpinion(stock, title)) return false;
  const text = cleaned(title);
  const names = [...stock.aliases, ...(COMPANY_NEWS_NAMES[stock.symbol] ?? [])];
  if (names.some((name) => aliasPattern(name).test(text))) return true;
  if (new RegExp(`(?<![\\p{L}\\p{N}&])${escape(stock.symbol)}[ -](?:[Ss]tock|[Ss]hares|Aktie)`, "u").test(text)) return true;
  return ambiguousNames(stock).some(
    (name) =>
      namesAmbiguously(name, text, true) ||
      new RegExp(`^(?:(?:is|why|will|can|does) )?${aliasSource(name)}(?:'?s)?(?:[ :,?]|$)`, "u").test(text),
  );
}
