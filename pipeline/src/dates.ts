/** Kalenderhilfen. Tage sind immer Text im Format YYYY-MM-DD. */

const DAY_MS = 86_400_000;

function dateIn(timeZone: string, at: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function viennaDate(at: Date): string {
  return dateIn("Europe/Vienna", at);
}

/** Börsentag in New York, damit ein Schlusskurs nie auf den falschen Tag fällt. */
export function newYorkDate(at: Date): string {
  return dateIn("America/New_York", at);
}

export function isIsoDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(value);
}

/** 2026-12-28 wird zu 28.12.2026. */
export function germanDate(day: string): string {
  return day.split("-").reverse().join(".");
}

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Ganze Tage von `from` bis `to`, negativ wenn `to` davor liegt. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** Ostersonntag nach der Gaußschen Osterformel (Variante von Meeus). */
function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Feste Feiertage, an denen in Europa oder den USA kaum Börsennachrichten erscheinen. */
const FIXED_HOLIDAYS = new Set(["01-01", "05-01", "07-04", "12-24", "12-25", "12-26", "12-31"]);

export function isQuietDay(day: string): boolean {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  if (weekday === 0 || weekday === 6) return true;
  if (FIXED_HOLIDAYS.has(day.slice(5))) return true;
  const easter = easterSunday(Number(day.slice(0, 4)));
  return day === addDays(easter, -2) || day === addDays(easter, 1);
}

function nthWeekday(year: number, month: number, weekday: number, n: number): string {
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const shift = (weekday - new Date(`${first}T00:00:00Z`).getUTCDay() + 7) % 7;
  return addDays(first, shift + (n - 1) * 7);
}

/** Feiertag am Samstag wird am Freitag nachgeholt, am Sonntag am Montag. */
function observed(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === 6 ? addDays(day, -1) : weekday === 0 ? addDays(day, 1) : day;
}

/** Handelstag an der New Yorker Börse nach dem regulären Kalender. */
export function isUsTradingDay(day: string): boolean {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  const year = Number(day.slice(0, 4));
  const lastMondayOfMay = addDays(nthWeekday(year, 6, 1, 1), -7);
  const holidays = [
    // Fällt Neujahr auf einen Samstag, entfällt der freie Tag.
    new Date(`${year}-01-01T00:00:00Z`).getUTCDay() === 6 ? "" : observed(`${year}-01-01`),
    nthWeekday(year, 1, 1, 3), // Martin-Luther-King-Tag
    nthWeekday(year, 2, 1, 3), // Presidents' Day
    addDays(easterSunday(year), -2),
    lastMondayOfMay,
    observed(`${year}-06-19`),
    observed(`${year}-07-04`),
    nthWeekday(year, 9, 1, 1),
    nthWeekday(year, 11, 4, 4), // Thanksgiving
    observed(`${year}-12-25`),
  ];
  return !holidays.includes(day);
}

/** Zahl der US-Handelstage nach `from` bis einschließlich `to`. */
export function usTradingDaysBetween(from: string, to: string): number {
  let count = 0;
  for (let day = addDays(from, 1); day <= to; day = addDays(day, 1)) {
    if (isUsTradingDay(day)) count += 1;
  }
  return count;
}

/** Höchstalter einer Meldung: 48 Stunden, rund um Wochenenden und Feiertage 96. */
export function maxNewsAgeHours(day: string): number {
  return isQuietDay(day) || isQuietDay(addDays(day, -1)) ? 96 : 48;
}
