import { round } from "./format.ts";
import {
  BARRIERS,
  CONCESSIVE,
  INTENSIFIER,
  NEGATION_AFTER,
  NEGATION_BEFORE,
  NEUTRAL_PHRASES,
  NOT_COMPOUND,
  PHRASES,
  REWRITES,
  SUFFIXES,
  TOPICS,
  WORDS,
  type Kind,
  type Language,
} from "./lexicon.ts";

/**
 * Stimmung einer Schlagzeile nach festen Regeln, ohne KI.
 * Ein Richtungswort wird umgedreht, wenn es sich auf eine Last bezieht: "Inflation sinkt" ist gut.
 */

/** Verneinung dreht die Wirkung um und schwächt sie etwas ab. */
const NEGATED = -0.7;
const CONCESSION = 0.4;
/** So viele Wörter dürfen zwischen Richtungswort und Bezug liegen. */
const REACH = 5;

interface Meaning {
  kind: Kind;
  weight: number;
}

interface Entry extends Meaning {
  stem: string;
  prefix: boolean;
}

function buildLexicon(language: Language): Entry[] {
  return Object.entries(WORDS[language])
    .flatMap(([kind, weights]) =>
      Object.entries(weights).flatMap(([weight, words]) =>
        words
          .split(/\s+/)
          .filter((w) => w !== "")
          .map((w) => ({
            kind: kind as Kind,
            weight: Number(weight),
            stem: w.replace(/\*$/, ""),
            prefix: w.endsWith("*"),
          })),
      ),
    )
    .sort((a, b) => b.stem.length - a.stem.length || Number(a.prefix) - Number(b.prefix));
}

const LEXICONS: Readonly<Record<Language, readonly Entry[]>> = {
  de: buildLexicon("de"),
  en: buildLexicon("en"),
};

const MARK = /^§(auf|ab|gut|schlecht|sanft|last|offen)(\d)$/u;

function lookup(token: string, language: Language): Meaning | null {
  const mark = MARK.exec(token);
  if (mark) return { kind: mark[1] as Kind, weight: Number(mark[2]) };
  const exact = LEXICONS[language].find((e) => !e.prefix && token === e.stem);
  if (exact) return exact;
  const entry = LEXICONS[language].find((e) => e.prefix && token.startsWith(e.stem));
  if (language === "en" || NOT_COMPOUND.test(token)) return entry ?? null;
  // Bei Zusammensetzungen entscheidet das Ende: "Gewinneinbruch" ist kein Gewinn.
  for (const [suffix, kind, weight] of SUFFIXES) {
    const match = suffix.exec(token);
    // Reicht der bekannte Wortanfang schon in die Endung hinein, ist er genauer: "Gaspreise".
    if (!match || match.index < 3 || (entry && entry.stem.length > match.index)) continue;
    const base = lookup(token.slice(0, match.index).replace(/(s|en|n)$/u, ""), language);
    const first = base ?? lookup(token.slice(0, match.index), language);
    if (kind !== "auf" && kind !== "ab") return { kind, weight };
    if (first?.kind === "offen") return first;
    // "Kostensenkung" ist gut, "Zinserhöhung" schlecht
    if (first?.kind === "last") return { kind: kind === "ab" ? "gut" : "schlecht", weight };
    // "Umsatzrückgang geringer als befürchtet" ist gut, deshalb gilt der Rückgang selbst als Last.
    return kind === "ab" ? { kind: "last", weight } : { kind: "gut", weight };
  }
  return entry ?? null;
}

function tokenize(text: string): string[] {
  return (
    text
      .toLowerCase()
      .replace(/[,;:!?"“”„()|–—]|\s-\s|\.(?=\s|$)/g, " | ")
      .match(/\||§[a-z]+\d|[\p{L}\p{N}]+(?:'[\p{L}]+)?/gu) ?? []
  );
}

function prepare(title: string, language: Language): string[] {
  let text = title.replace(/[’`´]/g, "'").replace(/\b([A-Z]\.){2,}/g, (m) => m.replaceAll(".", ""));
  for (const pattern of NEUTRAL_PHRASES[language]) text = text.replace(pattern, " ");
  for (const [pattern, word] of REWRITES[language]) text = text.replace(pattern, ` ${word} `);
  for (const [pattern, kind, weight] of PHRASES[language]) {
    text = text.replace(pattern, (match) => {
      // Der Bezug steht manchmal mitten in der Wendung: "gibt Umsatzrückgang nach" bleibt lesbar.
      const inner = kind === "auf" || kind === "ab" ? burdensIn(match, language) : "";
      return ` ${inner} §${kind}${weight} `;
    });
  }
  return tokenize(text);
}

/** Lasten innerhalb einer Wendung dürfen nicht verloren gehen: "geht die Inflation zurück". */
function burdensIn(text: string, language: Language): string {
  return tokenize(text)
    .filter((token) => {
      const kind = lookup(token, language)?.kind;
      return kind === "last" || kind === "offen";
    })
    .join(" ");
}

/** Stimmung von -100 bis +100, 0 ohne Treffer. */
export function headlineSentiment(title: string, language: Language): number {
  const tokens = prepare(title, language);
  const meanings = tokens.map((token) => (token === "|" ? null : lookup(token, language)));
  let segment = 0;
  const segments = tokens.map((token) => (BARRIERS[language].test(token) ? ++segment : segment));

  const isDirection = (i: number): boolean => meanings[i]?.kind === "auf" || meanings[i]?.kind === "ab";
  // Jedes Richtungswort bezieht sich auf das nächste Thema im selben Abschnitt, bei Gleichstand auf das folgende.
  // Eine Last wird nur einmal vergeben: In "Rising costs cut profit" gehört "cut" schon zum Gewinn.
  const reference = new Map<number, Kind>();
  const attached = new Set<number>();
  const isSubject = (i: number): boolean =>
    !attached.has(i) &&
    (meanings[i]?.kind === "last" || meanings[i]?.kind === "offen" || TOPICS[language].test(tokens[i] ?? ""));
  tokens.forEach((_, i) => {
    if (!isDirection(i)) return;
    for (let distance = 1; distance <= REACH; distance++) {
      const near = [i + distance, i - distance].find((j) => isSubject(j) && segments[j] === segments[i]);
      if (near === undefined) continue;
      const kind = meanings[near]?.kind;
      if (kind === "last" || kind === "offen") {
        reference.set(i, kind);
        attached.add(near);
      }
      return;
    }
  });

  const isJustEmphasis = (i: number): boolean =>
    meanings.some((m, j) => j !== i && segments[j] === segments[i] && m !== null && m.kind !== "gut" && m.kind !== "sanft");

  let concessive = false;
  let sum = 0;
  let soft = 0;
  let hasBad = false;
  tokens.forEach((token, i) => {
    if (BARRIERS[language].test(token)) concessive = CONCESSIVE[language].test(token);
    const meaning = meanings[i];
    if (!meaning) return;
    const factor = negationFactor(tokens, segments, i, language) * (concessive ? CONCESSION : 1);
    const { kind, weight } = meaning;
    if (kind === "sanft") {
      soft += weight * factor;
      return;
    }
    let value = 0;
    if (INTENSIFIER.test(token) && isJustEmphasis(i)) return;
    if (kind === "gut") value = weight;
    else if (kind === "schlecht") value = -weight;
    else if (kind === "last") value = attached.has(i) ? 0 : -weight;
    else if (kind === "auf" || kind === "ab") {
      const about = reference.get(i);
      const direction = kind === "auf" ? weight : -weight;
      value = about === "offen" ? 0 : about === "last" ? -direction : direction;
    }
    value *= factor;
    if (value < 0) hasBad = true;
    sum += value;
  });
  // Ein Gewinn, der schrumpft, ist keine gute Nachricht.
  if (!hasBad || soft < 0) sum += soft;
  return round((100 * sum) / (Math.abs(sum) + 2));
}

function negationFactor(
  tokens: readonly string[],
  segments: readonly number[],
  index: number,
  language: Language,
): number {
  const near = (from: number, to: number): string[] =>
    tokens.slice(Math.max(0, from), to).filter((_, k) => segments[Math.max(0, from) + k] === segments[index]);
  const after = NEGATION_AFTER[language];
  const negated =
    near(index - 3, index).some((t) => NEGATION_BEFORE[language].test(t)) ||
    (after !== null && near(index + 1, index + 3).some((t) => after.test(t)));
  return negated ? NEGATED : 1;
}

export function averageSentiment(values: readonly number[]): number {
  return values.length === 0 ? 0 : round(values.reduce((a, b) => a + b, 0) / values.length);
}
