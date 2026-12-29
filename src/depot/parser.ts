import Papa from "papaparse";
import { formatDate, joinWords } from "./format.ts";
import { compareText, compareTransactions, daysBetween, MATURITY_WINDOW_DAYS } from "./order.ts";
import { revealsPersonalData, stableHash } from "./privacy.ts";
import { DepotParseError } from "./types.ts";
import type { AssetClass, DepotTransaction, ParseResult } from "./types.ts";

const EXPORT_LOCATION =
  "Den richtigen Export findest du in der Trade-Republic-App unter Profil, Kontoauszüge, Transaktionsexport.";

const REQUIRED_COLUMNS = [
  "datetime",
  "date",
  "category",
  "type",
  "asset_class",
  "name",
  "symbol",
  "shares",
  "price",
  "amount",
  "fee",
  "tax",
] as const;

const OPTIONAL_COLUMNS = ["currency", "description", "transaction_id"] as const;

/** Werden nur gelesen, um persönliche Angaben in anderen Feldern zu erkennen und zu entfernen. */
const PERSONAL_COLUMNS = [
  "counterparty_name",
  "counterparty_iban",
  "payment_reference",
  "mcc_code",
] as const;

type Column =
  | (typeof REQUIRED_COLUMNS)[number]
  | (typeof OPTIONAL_COLUMNS)[number]
  | (typeof PERSONAL_COLUMNS)[number];

const ASSET_CLASSES: ReadonlySet<string> = new Set<AssetClass>([
  "STOCK",
  "FUND",
  "BOND",
  "CRYPTO",
  "DERIVATIVE",
  "PRIVATE_FUND",
]);

/** Abgänge ohne Verkauf. Der Erlös steht in einer eigenen CASH-Zeile. */
const REMOVAL_TYPES: ReadonlySet<string> = new Set([
  "REDEMPTION",
  "FINAL_MATURITY",
  "WARRANT_EXERCISE",
]);
const PROCEEDS_TYPES: ReadonlySet<string> = new Set(["FINAL_MATURITY", "TILG"]);
const INCOME_TYPES: ReadonlySet<string> = new Set([
  "DIVIDEND",
  "DISTRIBUTION",
  "DIVIDEND_EQUIVALENT_PAYMENT",
  "INTEREST_PAYMENT",
]);
const TAX_ONLY_TYPES: ReadonlySet<string> = new Set([
  "EARNINGS",
  "PRE_DETERMINED_TAX_BASE",
  "SEC_ACCOUNT",
]);
/** Nur Buchungen aus diesen Bereichen betreffen immer ein Wertpapier. */
const SECURITY_CATEGORIES: ReadonlySet<string> = new Set([
  "TRADING",
  "CORPORATE_ACTION",
  "DELIVERY",
]);
/** Reine Kontobewegungen, die auch mit ausgefüllter Stückzahl nie ein Wertpapier betreffen. */
const PLAIN_CASH_TYPE = /^(CARD|TRANSFER|CUSTOMER|BENEFITS|DIRECT_DEBIT|SEPA)(_|$)/;

/** Größere Zahlen kommen in keinem Depot vor und deuten auf eine beschädigte Datei hin. */
const MAX_NUMBER = 1e12;

/** Eine Zeile mit genau den Feldern, die für das Depot gebraucht werden. */
interface SecurityRow {
  category: string;
  type: string;
  datetime: string;
  date: string;
  symbol: string;
  /** Anzeigename, ohne persönliche Angaben. */
  name: string;
  /** Bezeichnung für Hinweise. Nennt den Namen nur, wenn er sicher zu einem Wertpapier gehört. */
  label: string;
  assetClass: AssetClass;
  shares: number;
  price: number | null;
  amount: number;
  hasAmount: boolean;
  fee: number;
  tax: number;
  currency: string;
  savingsPlan: boolean;
  /** Leer, wenn die Datei keine brauchbare Kennung enthält. */
  rawId: string;
  /** Prüfsumme über Art, Wertpapier, Stückzahl und Betrag. */
  shortPrint: string;
  /** Prüfsumme über alle übernommenen Angaben. */
  fingerprint: string;
}

interface Draft {
  row: SecurityRow;
  tx: DepotTransaction;
}

/** Sammelt gleichartige Hinweise, damit aus 50 Zeilen nicht 50 Meldungen werden. */
class WarningList {
  private readonly groups = new Map<string, { dates: string[]; render: (when: string) => string }>();
  private readonly general: string[] = [];

  add(text: string): void {
    if (!this.general.includes(text)) this.general.push(text);
  }

  addDated(date: string, render: (when: string) => string): void {
    const key = render("");
    const group = this.groups.get(key) ?? { dates: [], render };
    if (!group.dates.includes(date)) group.dates.push(date);
    this.groups.set(key, group);
  }

  toArray(): string[] {
    const dated = [...this.groups.values()].map(({ dates, render }) => {
      const sorted = [...dates].sort();
      const shown = sorted.slice(0, 3).map(formatDate);
      const rest = sorted.length - shown.length;
      if (rest > 0) shown.push(rest === 1 ? "einem weiteren Tag" : `${rest} weiteren Tagen`);
      return render(`am ${joinWords(shown)}`);
    });
    return [...this.general, ...dated];
  }
}

function detectDelimiter(text: string): "," | ";" {
  const end = text.search(/[\r\n]/);
  const header = end === -1 ? text : text.slice(0, end);
  return header.split(";").length > header.split(",").length ? ";" : ",";
}

/**
 * Liest eine Zahl mit Dezimalpunkt. Ein Dezimalkomma wird ebenfalls erkannt, weil manche
 * Tabellenprogramme die Datei beim Speichern umschreiben. Leer ergibt null, Unlesbares und
 * unmöglich große Zahlen ergeben NaN.
 */
function parseNumber(raw: string): number | null {
  let text = raw.replace(/[\s\u00a0]/g, "").replace(/^\u2212/, "-");
  if (text === "") return null;
  const comma = text.lastIndexOf(",");
  if (comma !== -1) {
    text =
      comma > text.lastIndexOf(".")
        ? text.replace(/\./g, "").replace(",", ".")
        : text.replace(/,/g, "");
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text)) return Number.NaN;
  const value = Number(text);
  // Auch "1e400" landet hier, denn daraus macht JavaScript unendlich.
  return Math.abs(value) <= MAX_NUMBER ? value : Number.NaN;
}

function parseDay(raw: string): string | null {
  const german = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(raw);
  const day = german ? `${german[3]}-${german[2]}-${german[1]}` : raw;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const time = Date.parse(day);
  // Der Rückvergleich fängt Tage wie den 31. Februar ab.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(day) ? day : null;
}

function parseMoment(raw: string): string | null {
  const match =
    /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.exec(raw);
  if (!match) return null;
  const [, day, minutes, seconds = ":00", fraction = "", zone = "Z"] = match;
  const offset = /^[+-]\d{4}$/.test(zone) ? `${zone.slice(0, 3)}:${zone.slice(3)}` : zone;
  const time = Date.parse(`${day}T${minutes}${seconds}${fraction.slice(0, 4)}${offset}`);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

function readTable(text: string, warnings: WarningList): {
  rows: string[][];
  column: (row: readonly string[], name: Column) => string;
} {
  const clean = text.replace(/^\uFEFF/, "");
  if (clean.trim() === "") {
    throw new DepotParseError(`Diese Datei ist leer. ${EXPORT_LOCATION}`);
  }
  if (clean.startsWith("%PDF")) {
    throw new DepotParseError(
      `Das ist eine PDF-Datei. Gebraucht wird der Export als CSV-Datei. ${EXPORT_LOCATION}`,
    );
  }

  const parsed = Papa.parse<string[]>(clean, {
    delimiter: detectDelimiter(clean),
    skipEmptyLines: "greedy",
  });
  const [header = [], ...rows] = parsed.data;
  const index = new Map<string, number>();
  header.forEach((name, position) => {
    const key = name.trim().toLowerCase();
    if (!index.has(key)) index.set(key, position);
  });

  const missing = REQUIRED_COLUMNS.filter((name) => !index.has(name));
  if (missing.length > REQUIRED_COLUMNS.length / 2) {
    throw new DepotParseError(
      `Diese Datei ist kein Transaktionsexport von Trade Republic. ${EXPORT_LOCATION}`,
    );
  }
  if (missing.length > 0) {
    throw new DepotParseError(
      `In dieser Datei fehlen Spalten: ${joinWords(missing)}. Bitte lade den Export unverändert hoch. ${EXPORT_LOCATION}`,
    );
  }

  if (parsed.errors.some((error) => error.type === "Quotes")) {
    warnings.add(
      "Die Datei ist an mindestens einer Stelle beschädigt. Einzelne Buchungen können fehlen. Lade den Export am besten neu herunter.",
    );
  }

  const lastRequired = Math.max(...REQUIRED_COLUMNS.map((name) => index.get(name) ?? 0));
  const usable = rows.filter(
    (row) =>
      row.length > lastRequired && row.slice(header.length).every((cell) => cell.trim() === ""),
  );
  const broken = rows.length - usable.length;
  if (broken > 0) {
    warnings.add(
      broken === 1
        ? "1 Zeile hat eine falsche Zahl von Spalten und wurde übersprungen."
        : `${broken} Zeilen haben eine falsche Zahl von Spalten und wurden übersprungen.`,
    );
  }

  return {
    rows: usable,
    column: (row, name) => {
      const position = index.get(name);
      return position === undefined ? "" : (row[position] ?? "").trim();
    },
  };
}

function isUsableId(id: string, personal: readonly string[]): boolean {
  return /^[A-Za-z0-9_:.-]{1,100}$/.test(id) && !revealsPersonalData(id, personal);
}

/**
 * Liest den offiziellen Transaktionsexport von Trade Republic.
 *
 * Kartenzahlungen und Überweisungen werden sofort verworfen und nur gezählt. Von den übrigen Zeilen
 * bleiben ausschließlich Angaben zum Wertpapier übrig.
 */
export function parseTradeRepublicCsv(text: string): ParseResult {
  const warnings = new WarningList();
  const { rows, column } = readTable(text, warnings);
  if (rows.length === 0) {
    warnings.add("Der Export enthält noch keine Buchungen.");
    return { transactions: [], ignoredCashRows: 0, warnings: warnings.toArray() };
  }

  let ignoredCashRows = 0;
  const drafts: Draft[] = [];

  for (const cells of rows) {
    const category = column(cells, "category").toUpperCase();
    const type = column(cells, "type").toUpperCase();
    const symbol = readSymbol(column(cells, "symbol"));

    if (!SECURITY_CATEGORIES.has(category) && isPlainCash(type, symbol, column(cells, "shares"))) {
      ignoredCashRows += 1;
      continue;
    }

    const row = readSecurityRow(category, type, symbol, (name) => column(cells, name));
    if (typeof row === "string") {
      warnings.add(row);
      continue;
    }
    const tx = toTransaction(row, warnings);
    if (tx) drafts.push({ row, tx });
  }

  checkMaturities(drafts, warnings);
  const transactions = assignIds(drafts).sort(compareTransactions);
  if (transactions.length === 0) {
    warnings.add("Der Export enthält keine Wertpapierbuchungen, die übernommen werden konnten.");
  }
  return { transactions, ignoredCashRows, warnings: warnings.toArray() };
}

/** ISIN oder Kürzel. Alles andere, etwa eine IBAN im falschen Feld, zählt als leer. */
function readSymbol(raw: string): string {
  const symbol = raw.toUpperCase();
  return /^[A-Z0-9][A-Z0-9.-]{0,11}$/.test(symbol) ? symbol : "";
}

function isPlainCash(type: string, symbol: string, shares: string): boolean {
  if (type === "PRIVATE_MARKET_BUY" || type === "PRIVATE_MARKET_SELL") return false;
  if (PROCEEDS_TYPES.has(type) || INCOME_TYPES.has(type) || TAX_ONLY_TYPES.has(type)) {
    // Ohne Wertpapier sind das zum Beispiel Zinsen auf das Guthaben.
    return symbol === "";
  }
  if (PLAIN_CASH_TYPE.test(type)) return true;
  // Unbekannte Buchungsart: nur mit Stückzahl kann sie den Bestand betreffen.
  const count = parseNumber(shares);
  return count === null || count === 0;
}

/** Gibt die geprüfte Zeile zurück oder einen Hinweis, warum sie nicht lesbar ist. */
function readSecurityRow(
  category: string,
  type: string,
  symbol: string,
  field: (name: Column) => string,
): SecurityRow | string {
  const personal = PERSONAL_COLUMNS.map(field).filter((value) => value !== "");
  const datetime = parseMoment(field("datetime"));
  const date = parseDay(field("date")) ?? datetime?.slice(0, 10) ?? null;
  if (date === null) {
    return "Mindestens eine Buchung hat kein lesbares Datum und wurde übersprungen.";
  }

  const shares = parseNumber(field("shares"));
  const price = parseNumber(field("price"));
  const amount = parseNumber(field("amount"));
  const fee = parseNumber(field("fee"));
  const tax = parseNumber(field("tax"));
  if ([shares, price, amount, fee, tax].some((value) => Number.isNaN(value))) {
    return `Eine Buchung vom ${formatDate(date)} enthält eine unlesbare oder unmögliche Zahl und wurde übersprungen.`;
  }

  const rawName = field("name").replace(/\s+/g, " ");
  const name = rawName !== "" && !revealsPersonalData(rawName, personal) ? rawName : symbol;
  const safeType =
    /^[A-Z][A-Z0-9_]{0,39}$/.test(type) && !revealsPersonalData(type, personal)
      ? type
      : "ohne Bezeichnung";
  const assetClass = field("asset_class").toUpperCase();
  const rawId = field("transaction_id");
  const currency = field("currency").toUpperCase();
  const moment = datetime ?? `${date}T00:00:00.000Z`;

  return {
    category,
    type: safeType,
    datetime: moment,
    date,
    symbol,
    name,
    label:
      symbol === ""
        ? "Eintrag ohne ISIN"
        : personal.length > 0 || name === symbol
          ? `Wertpapier ${symbol}`
          : name,
    assetClass: ASSET_CLASSES.has(assetClass) ? (assetClass as AssetClass) : "OTHER",
    shares: shares ?? 0,
    price: price !== null && price > 0 ? price : null,
    amount: amount ?? 0,
    hasAmount: amount !== null,
    fee: fee ?? 0,
    tax: tax ?? 0,
    currency: /^[A-Z]{3}$/.test(currency) ? currency : "",
    savingsPlan: /savings plan execution/i.test(field("description")),
    rawId: isUsableId(rawId, personal) ? rawId : "",
    shortPrint: stableHash([category, safeType, symbol, shares, amount]),
    fingerprint: stableHash([
      moment,
      category,
      safeType,
      symbol,
      shares,
      price,
      amount,
      fee,
      tax,
    ]),
  };
}

function toTransaction(row: SecurityRow, warnings: WarningList): DepotTransaction | null {
  const { label } = row;
  const base: DepotTransaction = {
    id: "",
    datetime: row.datetime,
    date: row.date,
    kind: "income",
    symbol: row.symbol,
    name: row.name,
    assetClass: row.assetClass,
    shares: 0,
    amount: row.amount,
    fee: row.fee,
    tax: row.tax,
    price: row.price,
    savingsPlan: row.savingsPlan,
  };

  const skip = (reason: string): null => {
    warnings.addDated(
      row.date,
      (when) =>
        `${reason} (Buchungsart ${row.type}, ${label}, ${when}). Der Bestand wurde nicht verändert. Bitte vergleiche ihn mit der Trade-Republic-App.`,
    );
    return null;
  };

  const kind = classify(row);
  if (kind === "unknown") {
    return skip(row.shares === 0 ? "Buchung ohne Stückzahl" : "Unbekannte Buchung mit Stückzahl");
  }
  if (row.symbol === "") return skip("Buchung ohne ISIN");
  if (row.currency !== "" && row.currency !== "EUR") {
    warnings.addDated(
      row.date,
      (when) =>
        `Eine Buchung zu ${label} ${when} ist in ${row.currency} statt in Euro angegeben. Die Beträge wurden unverändert übernommen und können falsch sein.`,
    );
  }

  switch (kind) {
    case "income":
      return base;

    case "tax": {
      if (row.tax === 0) {
        if (row.amount !== 0) {
          warnings.addDated(
            row.date,
            (when) =>
              `Die Steuerbuchung zu ${label} ${when} nennt keinen Steuerbetrag und wurde nicht gezählt.`,
          );
        }
        return null;
      }
      return { ...base, amount: 0, fee: 0, price: null };
    }

    case "proceeds":
      return { ...base, kind: "removal", price: null };

    case "buy":
    case "sell":
      if (row.shares === 0) return skip("Buchung ohne Stückzahl");
      return toTrade(row, base, kind, label, warnings) ?? skip("Widersprüchliche Angaben");

    case "cancelled-buy":
      if (row.shares === 0) return skip("Buchung ohne Stückzahl");
      return reverseBuy(row, base, label, warnings);

    case "split":
      if (row.shares === 0) return skip("Buchung ohne Stückzahl");
      return { ...base, kind: "split", shares: row.shares, price: null };

    case "removal":
      if (row.shares >= 0) return skip("Ausbuchung ohne gültige Stückzahl");
      return { ...base, kind: "removal", shares: row.shares };

    case "receipt": {
      if (row.shares <= 0) return skip("Einbuchung ohne gültige Stückzahl");
      const costs =
        row.price === null
          ? "Der Kaufpreis ist unbekannt, deshalb zählen keine Kaufkosten."
          : "Als Kaufkosten zählt der Kurs, der bei der Einbuchung angegeben ist.";
      warnings.addDated(row.date, (when) => `${label} wurde ${when} ohne Kauf eingebucht. ${costs}`);
      return { ...base, kind: "receipt", shares: row.shares };
    }

    case "other-action":
      if (row.shares === 0) return skip("Buchung ohne Stückzahl");
      warnings.addDated(
        row.date,
        (when) =>
          `Kapitalmaßnahme ${row.type} bei ${label} ${when}: Die Stückzahl wurde übernommen. Kaufkosten und Gewinn können ungenau sein.`,
      );
      return { ...base, kind: row.shares > 0 ? "receipt" : "removal", shares: row.shares };
  }
}

type RowKind =
  | "buy"
  | "sell"
  | "cancelled-buy"
  | "split"
  | "removal"
  | "proceeds"
  | "receipt"
  | "other-action"
  | "income"
  | "tax"
  | "unknown";

function classify({ category, type }: SecurityRow): RowKind {
  switch (category) {
    case "TRADING":
      if (type === "BUY") return "buy";
      if (type === "SELL") return "sell";
      if (type === "BUY_CANCELLED") return "cancelled-buy";
      return "unknown";
    case "CORPORATE_ACTION":
      if (type === "SPLIT") return "split";
      return REMOVAL_TYPES.has(type) ? "removal" : "other-action";
    case "DELIVERY":
      return type === "FREE_RECEIPT" ? "receipt" : "unknown";
    case "CASH":
      if (type === "PRIVATE_MARKET_BUY") return "buy";
      if (type === "PRIVATE_MARKET_SELL") return "sell";
      if (PROCEEDS_TYPES.has(type)) return "proceeds";
      if (INCOME_TYPES.has(type)) return "income";
      if (TAX_ONLY_TYPES.has(type)) return "tax";
      return "unknown";
    default:
      return "unknown";
  }
}

/** Kauf oder Verkauf. Null, wenn sich Stückzahl und Geldfluss widersprechen. */
function toTrade(
  row: SecurityRow,
  base: DepotTransaction,
  kind: "buy" | "sell",
  label: string,
  warnings: WarningList,
): DepotTransaction | null {
  let { shares, amount } = row;

  if (!row.hasAmount) {
    if (row.price !== null) amount = -shares * row.price;
    warnings.addDated(row.date, (when) =>
      row.price === null
        ? `Bei ${label} fehlt ${when} der Betrag. Kaufkosten und Gewinn können ungenau sein.`
        : `Bei ${label} fehlt ${when} der Betrag. Er wurde aus Stückzahl und Kurs berechnet.`,
    );
  }

  if (kind === "buy") {
    if (shares < 0) return amount >= 0 ? reverseBuy(row, base, label, warnings) : null;
    return amount <= 0 ? { ...base, kind, shares, amount } : null;
  }
  // Fließt Geld zu, sind die Stücke abgegangen, auch wenn das Vorzeichen fehlt.
  if (shares > 0 && row.hasAmount && amount > 0) shares = -shares;
  return shares < 0 && amount >= 0 ? { ...base, kind, shares, amount } : null;
}

/** Ein Storno ist ein Kauf mit umgekehrten Vorzeichen: Stücke gehen ab, Geld kommt zurück. */
function reverseBuy(
  row: SecurityRow,
  base: DepotTransaction,
  label: string,
  warnings: WarningList,
): DepotTransaction {
  warnings.addDated(
    row.date,
    (when) => `Ein Kauf von ${label} wurde ${when} storniert und wieder herausgerechnet.`,
  );
  const shares = -Math.abs(row.shares);
  const amount = row.hasAmount ? Math.abs(row.amount) : -shares * (row.price ?? 0);
  return {
    ...base,
    kind: "buy",
    shares,
    amount,
    fee: Math.abs(row.fee),
    tax: Math.abs(row.tax),
  };
}

/**
 * Eine Tilgung besteht aus zwei Zeilen: der Ausbuchung der Stücke und der Gutschrift des Geldes.
 * Beide bleiben eigene Buchungen, damit sich überlappende Exporte sauber zusammenführen lassen.
 * Hier wird nur geprüft, ob in dieser Datei eine der beiden Zeilen fehlt.
 */
function checkMaturities(drafts: readonly Draft[], warnings: WarningList): void {
  const removals = drafts.filter(
    ({ row, tx }) => row.category === "CORPORATE_ACTION" && tx.kind === "removal",
  );
  const proceeds = drafts.filter(({ row, tx }) => row.category === "CASH" && tx.kind === "removal");
  const belongTogether = (a: Draft, b: Draft): boolean =>
    a.tx.symbol === b.tx.symbol && daysBetween(a.tx.date, b.tx.date) <= MATURITY_WINDOW_DAYS;

  for (const removal of removals) {
    if (proceeds.some((credit) => belongTogether(credit, removal))) continue;
    if (
      REMOVAL_TYPES.has(removal.row.type) &&
      removal.tx.amount === 0 &&
      removal.tx.assetClass !== "DERIVATIVE"
    ) {
      // Derivate verfallen oft wertlos, bei allem anderen fehlt sehr wahrscheinlich eine Zeile.
      warnings.addDated(
        removal.tx.date,
        (when) =>
          `${removal.row.label} wurde ${when} ausgebucht, die Gutschrift dazu fehlt in dieser Datei. Der Gewinn kann ungenau sein.`,
      );
    }
  }
  for (const credit of proceeds) {
    if (removals.some((removal) => belongTogether(credit, removal))) continue;
    warnings.addDated(
      credit.tx.date,
      (when) =>
        `Zu ${credit.row.label} gibt es ${when} eine Rückzahlung, die Ausbuchung der Stücke fehlt in dieser Datei. Der Bestand wurde nicht verändert.`,
    );
  }
}

/**
 * Vergibt die Kennungen. Zur Kennung aus der Datei kommt immer eine Prüfsumme dazu, denn mehrere
 * Zeilen können sich eine Kennung teilen, etwa die Ausbuchung und die Gutschrift einer Tilgung. So
 * bekommt jede Zeile in jedem Export dieselbe Kennung, auch wenn die andere Zeile dort fehlt.
 */
function assignIds(drafts: readonly Draft[]): DepotTransaction[] {
  const ordered = [...drafts].sort(
    (a, b) =>
      compareTransactions(a.tx, b.tx) || compareText(a.row.fingerprint, b.row.fingerprint),
  );
  const seen = new Map<string, string[]>();
  const result: DepotTransaction[] = [];

  for (const { row, tx } of ordered) {
    const id = row.rawId === "" ? `tr-${row.fingerprint}` : `${row.rawId}:${row.shortPrint}`;
    const prints = seen.get(id) ?? [];
    // Mit Kennung ist eine völlig gleiche Zeile doppelt, ohne Kennung kann sie ein zweiter Kauf sein.
    if (row.rawId !== "" && prints.includes(row.fingerprint)) continue;
    prints.push(row.fingerprint);
    seen.set(id, prints);
    result.push({ ...tx, id: prints.length > 1 ? `${id}-${prints.length}` : id });
  }
  return result;
}
