/** Kalendertage kommen als YYYY-MM-DD, Zeitpunkte als ISO-8601 in UTC. */

const LOCALE = "de-AT";
const ZONE = "Europe/Vienna";
const DAY_MS = 86_400_000;

export function isCalendarDay(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));
}

/** Mittag UTC liegt in Wien immer am selben Kalendertag. */
function toDate(value: string): Date {
  return new Date(isCalendarDay(value) ? `${value}T12:00:00Z` : value);
}

function format(value: string, options: Intl.DateTimeFormatOptions): string {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return "unbekannt";
  return new Intl.DateTimeFormat(LOCALE, { timeZone: ZONE, ...options }).format(date);
}

/** "Dienstag, 29. Dezember 2026" */
export function formatLongDay(value: string): string {
  return format(value, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

/** "29.12.2026" */
export function formatDay(value: string): string {
  return format(value, { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** "29.12." */
export function formatShortDay(value: string): string {
  return format(value, { day: "2-digit", month: "2-digit" });
}

/** "06:12" */
export function formatTime(value: string): string {
  return format(value, { hour: "2-digit", minute: "2-digit" });
}

/** "29.12.2026, 06:12 Uhr" */
export function formatStamp(value: string): string {
  return `${formatDay(value)}, ${formatTime(value)} Uhr`;
}

/** Kalendertag in Wien als YYYY-MM-DD. */
export function viennaDay(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

/** "heute, 08:15", "gestern, 17:40" oder "24.12., 09:00" */
export function formatRelativeStamp(value: string, now: Date): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Zeit unbekannt";
  const time = formatTime(value);
  const age = daysBetween(viennaDay(date), viennaDay(now));
  if (age === 0) return `heute, ${time}`;
  if (age === 1) return `gestern, ${time}`;
  return `${formatShortDay(value)}, ${time}`;
}

/** Ganze Kalendertage von a nach b, negativ wenn b früher liegt. */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / DAY_MS);
}

/** Der Tageslauf gilt als ausgefallen, wenn der Bericht älter als zwei Kalendertage ist. */
export function isStale(reportDay: string, now: Date): boolean {
  return daysBetween(reportDay, viennaDay(now)) > 2;
}
