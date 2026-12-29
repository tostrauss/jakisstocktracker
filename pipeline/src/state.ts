import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { decryptJson, encryptJson, isEnvelope, WrongCodeError } from "../../shared/crypto.ts";
import {
  SCHEMA_VERSION,
  type DailyPick,
  type DailyReport,
  type NewsItem,
  type PickHistoryEntry,
} from "../../shared/types.ts";
import { isIsoDay, usTradingDaysBetween } from "./dates.ts";
import { isPlausibleRate, type FxRate } from "./ecb.ts";
import { round } from "./format.ts";

export const MAX_HISTORY = 180;

/** Was der nächste Lauf vom letzten Bericht braucht. */
export interface PreviousState {
  history: PickHistoryEntry[];
  fx: FxRate | null;
  quotes: DailyReport["quotes"];
  /** Auswahl des letzten Laufs samt Meldungen, falls ein zweiter Lauf am selben Tag sie braucht. */
  last: { date: string; pick: DailyPick; news: NewsItem[] } | null;
}

export const EMPTY_STATE: PreviousState = { history: [], fx: null, quotes: {}, last: null };

function isNumberOrNull(value: unknown): boolean {
  return value === null || (typeof value === "number" && Number.isFinite(value));
}

function isHistoryEntry(value: unknown): value is PickHistoryEntry {
  if (typeof value !== "object" || value === null) return false;
  const e = value as Record<string, unknown>;
  return (
    isIsoDay(e.date) &&
    typeof e.isin === "string" &&
    typeof e.symbol === "string" &&
    typeof e.name === "string" &&
    (e.signal === "stark" || e.signal === "mittel" || e.signal === "schwach") &&
    typeof e.total === "number" &&
    typeof e.priceEurAtPick === "number" &&
    e.priceEurAtPick > 0 &&
    isNumberOrNull(e.benchmarkEurAtPick) &&
    isNumberOrNull(e.latestPriceEur) &&
    isNumberOrNull(e.latestBenchmarkEur)
  );
}

/** Liest den letzten Bericht. Fehlt die Datei, beginnt die Bilanz neu. Alles andere bricht ab. */
export async function loadPreviousState(file: string, code: string): Promise<PreviousState> {
  let content: string;
  try {
    content = await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return EMPTY_STATE;
    throw new Error("Der letzte Bericht lässt sich nicht lesen.");
  }
  let envelope: unknown;
  try {
    envelope = JSON.parse(content);
  } catch {
    envelope = null;
  }
  if (!isEnvelope(envelope)) {
    throw new Error(
      "Die Datei latest.enc.json ist beschädigt. Bitte eine ältere Fassung aus Git wiederherstellen oder die Datei löschen. Beim Löschen beginnt die Bilanz neu.",
    );
  }
  let report: Partial<DailyReport>;
  try {
    report = await decryptJson<Partial<DailyReport>>(envelope, code);
  } catch (error) {
    if (error instanceof WrongCodeError) {
      throw new Error(
        "APP_CODE passt nicht zum letzten Bericht. Bitte den alten Code wieder als Secret eintragen. Wer den Code wirklich wechseln will, löscht vorher public/data/latest.enc.json, dann beginnt die Bilanz neu.",
      );
    }
    throw new Error("Der letzte Bericht ist beschädigt und lässt sich nicht lesen.");
  }
  const fx = report.fx;
  return {
    history: Array.isArray(report.history) ? report.history.filter(isHistoryEntry) : [],
    fx: fx && isPlausibleRate(fx.usdPerEur) && isIsoDay(fx.asOf) ? fx : null,
    quotes: typeof report.quotes === "object" && report.quotes !== null ? report.quotes : {},
    last:
      report.pick && isIsoDay(report.date)
        ? { date: report.date, pick: report.pick, news: Array.isArray(report.news) ? report.news : [] }
        : null,
  };
}

export interface FreshPrice {
  priceEur: number;
  /** Tagesänderung laut Anbieter, bereits um Splits bereinigt. */
  changePct: number | null;
  asOf: string;
}

/** Bei einer Lücke zwischen den Läufen gelten nur diese deutlichen Verhältnisse. */
const LARGE_SPLIT_RATIOS = [4, 5, 6, 7, 8, 10, 15, 20, 25, 30, 40, 50];
const SPLIT_RATIOS = [1.5, 2, 3, ...LARGE_SPLIT_RATIOS];

/**
 * Erkennt Aktiensplits und liefert den Teiler für alte Kurse, sonst 1.
 *
 * Regel: Der Anbieter rechnet bei einem Split auch den Vortagesschluss um, bei einem Kurssturz nicht.
 * Verglichen wird deshalb unser gespeicherter Kurs mit dem Vortagesschluss von heute. Stammen beide vom
 * selben Handelstag, müssen sie gleich sein, bis auf den Wechselkurs. Weichen sie um ein typisches
 * Verhältnis ab (auch 3:2, Toleranz 4 %), war es ein Split. Liegt mehr als ein Handelstag dazwischen,
 * könnte es ein echter Sturz gewesen sein. Dann zählt erst ein Verhältnis ab 4:1.
 */
export function splitDivisor(stored: { priceEur: number; asOf: string } | undefined, fresh: FreshPrice): number {
  if (!stored || !isIsoDay(stored.asOf) || fresh.changePct === null || fresh.changePct <= -100) return 1;
  const days = usTradingDaysBetween(stored.asOf, fresh.asOf);
  if (days === 0) return 1;
  const previousClose = fresh.priceEur / (1 + fresh.changePct / 100);
  const jump = stored.priceEur / previousClose;
  const [ratios, tolerance] = days === 1 ? [SPLIT_RATIOS, 0.04] : [LARGE_SPLIT_RATIOS, 0.1];
  for (const ratio of ratios) {
    if (Math.abs(jump / ratio - 1) <= tolerance) return ratio;
    if (Math.abs(jump * ratio - 1) <= tolerance) return 1 / ratio;
  }
  return 1;
}

/**
 * Aktualisiert die Bilanz: Kurse nachziehen, heutige Auswahl ergänzen, auf 180 Einträge kürzen.
 * Neueste zuerst. Gibt es für heute schon einen Eintrag, bleibt er stehen, die Auswahl eines Tages ändert
 * sich nie. Aktie und Vergleich werden nur gemeinsam aktualisiert, damit beide vom selben Tag sind.
 */
export function updateHistory(
  history: readonly PickHistoryEntry[],
  today: { date: string; pick: DailyPick | null },
  prices: ReadonlyMap<string, FreshPrice>,
  benchmarkEur: number | null,
  previousQuotes: DailyReport["quotes"],
): PickHistoryEntry[] {
  const kept = history.map((entry): PickHistoryEntry => {
    const fresh = prices.get(entry.isin);
    if (!fresh) return entry;
    const divisor = splitDivisor(previousQuotes[entry.isin], fresh);
    // Ein Split wird auch dann eingerechnet, wenn der Vergleichswert heute fehlt.
    const adjusted: PickHistoryEntry =
      divisor === 1
        ? entry
        : {
            ...entry,
            priceEurAtPick: round(entry.priceEurAtPick / divisor, 4),
            latestPriceEur: entry.latestPriceEur === null ? null : round(entry.latestPriceEur / divisor, 4),
          };
    const needsBenchmark = entry.benchmarkEurAtPick !== null;
    if (needsBenchmark && benchmarkEur === null) return adjusted;
    return {
      ...adjusted,
      latestPriceEur: fresh.priceEur,
      latestBenchmarkEur: needsBenchmark ? benchmarkEur : entry.latestBenchmarkEur,
    };
  });
  const { pick } = today;
  const added: PickHistoryEntry[] =
    pick && !history.some((h) => h.date === today.date)
      ? [
          {
            date: today.date,
            isin: pick.isin,
            symbol: pick.symbol,
            name: pick.name,
            signal: pick.signal,
            total: pick.total,
            priceEurAtPick: pick.priceEur,
            benchmarkEurAtPick: benchmarkEur,
            latestPriceEur: pick.priceEur,
            latestBenchmarkEur: benchmarkEur,
          },
        ]
      : [];
  return [...added, ...kept].sort((a, b) => b.date.localeCompare(a.date)).slice(0, MAX_HISTORY);
}

/** Verschlüsselt den Bericht und tauscht die Datei in einem Schritt aus. */
export async function saveReport(file: string, report: DailyReport, code: string): Promise<void> {
  if (report.schemaVersion !== SCHEMA_VERSION) throw new Error("Der Bericht hat ein falsches Format.");
  const envelope = await encryptJson(report, code);
  await mkdir(dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify(envelope)}\n`, "utf8");
    await rename(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}
