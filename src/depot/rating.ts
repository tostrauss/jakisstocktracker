import type { EtfExposure } from "../../shared/types.ts";
import { countLabel, formatEuro, formatNumber, formatPercent, joinWords } from "./format.ts";
import { hasCurrentPrice, MAX_PRICE_AGE_DAYS } from "./freshness.ts";
import { groupOrders } from "./holdings.ts";
import type {
  AssetClass,
  DepotRating,
  DepotTransaction,
  Rating,
  RatingCheck,
  ValuedHolding,
} from "./types.ts";

/**
 * Prüfung nach festen Regeln, ohne KI. Sie beschreibt nur, was im Depot liegt. Sie gibt keine
 * persönliche Empfehlung und sagt keine Kurse voraus.
 */

/** Ab dieser Punktzahl gilt eine Prüfung als gut beziehungsweise okay. */
const GOOD_SCORE = 70;
const OKAY_SCORE = 40;

/** Grundgewichte, zusammen 100. */
const BASE_WEIGHTS: Record<RatingCheck["key"], number> = {
  streuung: 20,
  klumpen: 20,
  mix: 20,
  kosten: 15,
  analysten: 10,
  ueberschneidung: 5,
  aktualitaet: 10,
};

/** Stützpunkte [Messwert, Punkte]. Dazwischen wird gerade verbunden, außerhalb gilt der Rand. */
type Curve = readonly (readonly [number, number])[];

/** Wirksame Zahl gleich großer Einzelwerte. */
const SPREAD_CURVE: Curve = [
  [1, 0],
  [10, OKAY_SCORE],
  [20, GOOD_SCORE],
  [30, 100],
];
/** Größter Einzelwert in Prozent des Depots. */
const CLUSTER_CURVE: Curve = [
  [0, 100],
  [5, GOOD_SCORE],
  [10, OKAY_SCORE],
  [30, 0],
];
/** Einzelaktien, Krypto und Derivate in Prozent des Depots. */
const MIX_CURVE: Curve = [
  [0, 100],
  [30, GOOD_SCORE],
  [60, OKAY_SCORE],
  [100, 0],
];
/** Ordergebühren in Prozent der investierten Summe. */
const FEE_CURVE: Curve = [
  [0, 100],
  [0.5, GOOD_SCORE],
  [1, OKAY_SCORE],
  [3, 0],
];
/** Anteil der Orders mit zu hoher Gebühr in Prozent. */
const EXPENSIVE_ORDER_CURVE: Curve = [
  [0, 100],
  [10, GOOD_SCORE],
  [30, OKAY_SCORE],
  [100, 0],
];
/** Laufende Fondskosten in Prozent pro Jahr. */
const TER_CURVE: Curve = [
  [0, 100],
  [0.25, GOOD_SCORE],
  [0.5, OKAY_SCORE],
  [1.5, 0],
];
/** Analystenschnitt von -100 bis +100. */
const ANALYST_CURVE: Curve = [
  [-100, 0],
  [0, OKAY_SCORE],
  [40, GOOD_SCORE],
  [100, 100],
];
/** Doppelt abgedeckter Teil des Depots in Prozent. Endet bei okay, denn das kann gewollt sein. */
const OVERLAP_CURVE: Curve = [
  [0, 100],
  [10, GOOD_SCORE],
  [30, OKAY_SCORE],
];
/** Anteil mit aktuellem oder eigenem Kurs in Prozent. */
const FRESHNESS_CURVE: Curve = [
  [0, 0],
  [60, OKAY_SCORE],
  [90, GOOD_SCORE],
  [100, 100],
];

/** Eine Gebühr über diesem Anteil am Orderbetrag gilt als hoch (0.01 = 1 %). */
const EXPENSIVE_FEE_RATIO = 0.01;
/** Themenfonds, private Märkte und Fonds ohne Angaben zum Inhalt zählen bei der Streuung halb. */
const HALF_SPREAD = 50;
/** Ab diesem Anteil nennt die Prüfung auch die größte Anleihe, ohne sie zu bewerten. */
const NOTABLE_BOND_PCT = 10;
/** Haben Prüfungen mit weniger Gewicht Daten, gibt es keine Gesamtnote. */
const MIN_WEIGHT_WITH_DATA = 50;

const SPECULATIVE: ReadonlySet<AssetClass> = new Set<AssetClass>(["STOCK", "CRYPTO", "DERIVATIVE"]);
const WORLD: ReadonlySet<EtfExposure> = new Set<EtfExposure>([
  "welt-all-cap",
  "welt",
  "industrielaender",
]);
const WORLD_WITH_EMERGING: ReadonlySet<EtfExposure> = new Set<EtfExposure>([
  "welt-all-cap",
  "welt",
]);
const REGIONS: readonly { exposure: EtfExposure; label: string }[] = [
  { exposure: "schwellenlaender", label: "Schwellenländer" },
  { exposure: "usa", label: "die USA" },
  { exposure: "europa", label: "Europa" },
];

type CheckText = Pick<RatingCheck, "key" | "title" | "rule">;
type CheckResult = Omit<RatingCheck, "weight">;

function interpolate(curve: Curve, value: number): number {
  let previous = curve[0];
  if (!previous || value <= previous[0]) return previous?.[1] ?? 0;
  for (const point of curve) {
    if (value <= point[0]) {
      const span = point[0] - previous[0];
      const part = span > 0 ? (value - previous[0]) / span : 0;
      return previous[1] + part * (point[1] - previous[1]);
    }
    previous = point;
  }
  return previous[1];
}

/** Rundet so, dass Punktzahl und Bewertung immer zusammenpassen. */
function grade(raw: number): { score: number; rating: Rating } {
  const rounded = Math.round(Math.min(100, Math.max(0, raw)));
  // Der kleine Zuschlag fängt Rundungsreste genau an der Grenze ab.
  if (raw >= GOOD_SCORE - 1e-6) return { rating: "gut", score: Math.max(GOOD_SCORE, rounded) };
  if (raw >= OKAY_SCORE - 1e-6) {
    return { rating: "okay", score: Math.min(GOOD_SCORE - 1, Math.max(OKAY_SCORE, rounded)) };
  }
  return { rating: "achtung", score: Math.min(OKAY_SCORE - 1, rounded) };
}

function rated(text: CheckText, raw: number, finding: string): CheckResult {
  return { ...text, ...grade(raw), finding };
}

function noData(text: CheckText, finding: string): CheckResult {
  return { ...text, rating: "keine-daten", score: null, finding };
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function weightOf(holdings: readonly ValuedHolding[]): number {
  return sum(holdings.map((holding) => holding.weightPct));
}

function nameList(holdings: readonly ValuedHolding[]): string {
  const names = holdings.slice(0, 3).map((holding) => holding.name);
  const rest = holdings.length - names.length;
  return joinWords(rest > 0 ? [...names, `${rest} weitere`] : names);
}

function isNarrow(holding: ValuedHolding): boolean {
  return holding.assetClass === "PRIVATE_FUND" || holding.etf?.exposure === "themen";
}

/** Ohne Eintrag in config/instruments.json ist nicht bekannt, was der Fonds enthält. */
function isUnknownFund(holding: ValuedHolding): boolean {
  return holding.assetClass === "FUND" && holding.etf?.exposure == null;
}

function isBroadFund(holding: ValuedHolding): boolean {
  return holding.assetClass === "FUND" && !isNarrow(holding) && !isUnknownFund(holding);
}

/** Anleihen zählen nur bei der Mischung mit, deshalb ist ein reines Anleihedepot ein Sonderfall. */
function hasOnlyBonds(holdings: readonly ValuedHolding[]): boolean {
  return weightOf(holdings.filter(({ assetClass }) => assetClass !== "BOND")) <= 0;
}

function largestOf(holdings: readonly ValuedHolding[]): ValuedHolding | null {
  return holdings.reduce<ValuedHolding | null>(
    (best, holding) => (best === null || holding.weightPct > best.weightPct ? holding : best),
    null,
  );
}

const TEXTS = {
  streuung: {
    key: "streuung",
    title: "Streuung",
    rule: "Breite Fonds zählen als gut gestreut, Themenfonds und Fonds ohne Angaben halb, Einzelwerte nach ihrer wirksamen Zahl: gut ab 20 gleich großen, okay ab 10. Anleihen bleiben außen vor.",
  },
  klumpen: {
    key: "klumpen",
    title: "Größter Einzelwert",
    rule: "Gut sind bis 5 % in einer Aktie, Kryptowährung oder einem Derivat, okay bis 10 %, darüber hängt viel von einem einzigen Wert ab.",
  },
  mix: {
    key: "mix",
    title: "Mischung",
    rule: "Gut sind bis 30 % in Einzelaktien, Krypto und Derivaten, okay bis 60 %, weil diese stärker schwanken als breite Fonds und Anleihen.",
  },
  kosten: {
    key: "kosten",
    title: "Kosten",
    rule: "Gut sind Gebühren bis 0,5 % der investierten Summe, höchstens 10 % der Orders mit mehr als 1 % Gebühr und Fondskosten bis 0,25 % im Jahr.",
  },
  analysten: {
    key: "analysten",
    title: "Analystenmeinungen",
    rule: "Gut ist ein Schnitt ab +40, okay ab 0, mit kleinem Gewicht, weil Analysten oft zu freundlich urteilen und sich irren können.",
  },
  ueberschneidung: {
    key: "ueberschneidung",
    title: "Überschneidungen",
    rule: "Gut ist, wenn höchstens 10 % des Depots in Fonds liegen, deren Inhalt ein anderer Fonds schon abdeckt, sonst okay, weil es gewollt sein kann.",
  },
  aktualitaet: {
    key: "aktualitaet",
    title: "Aktuelle Kurse",
    rule: "Gut ist, wenn 90 % des Depotwerts einen gelieferten oder selbst eingetragenen Kurs haben, der höchstens 14 Tage alt ist, okay ab 60 %, denn alte Kurse machen alle Prüfungen ungenauer.",
  },
} as const satisfies Record<RatingCheck["key"], CheckText>;

function checkSpread(holdings: readonly ValuedHolding[]): CheckResult {
  // Der Export nennt keinen Herausgeber. Eine Staatsanleihe darf nicht wie eine Einzelaktie zählen.
  const bonds = weightOf(holdings.filter(({ assetClass }) => assetClass === "BOND"));
  const relevant = holdings.filter(({ assetClass }) => assetClass !== "BOND");
  const base = weightOf(relevant);
  if (hasOnlyBonds(holdings)) {
    return noData(TEXTS.streuung, "Im Depot liegen nur Anleihen, dafür gilt diese Regel nicht.");
  }

  const broad = weightOf(relevant.filter(isBroadFund));
  const narrow = weightOf(relevant.filter(isNarrow));
  const unknown = relevant.filter(isUnknownFund);
  const singles = relevant.filter(
    (holding) => !isBroadFund(holding) && !isNarrow(holding) && !isUnknownFund(holding),
  );
  const singleWeight = weightOf(singles);
  const squares = sum(singles.map((holding) => holding.weightPct ** 2));
  const effective = squares > 0 ? singleWeight ** 2 / squares : 0;

  const points =
    broad +
    ((narrow + weightOf(unknown)) * HALF_SPREAD) / 100 +
    (singleWeight * interpolate(SPREAD_CURVE, effective)) / 100;
  const raw = (points / base) * 100;

  const parts: string[] = [];
  if (broad > 0) {
    parts.push(`${formatPercent(broad)} des Depots liegen in breit gestreuten Fonds.`);
  } else if (unknown.length === 0) {
    parts.push("Im Depot liegt kein breit gestreuter Fonds.");
  }
  if (unknown.length > 0) {
    parts.push(
      `Zu ${formatNumber(unknown.length, 0)} Fonds fehlen Angaben zum Inhalt, ${unknown.length === 1 ? "er zählt" : "sie zählen"} halb.`,
    );
  }
  if (narrow > 0) {
    parts.push(
      `${formatPercent(narrow)} liegen in Themenfonds oder privaten Märkten und zählen halb.`,
    );
  }
  if (singles.length === 1) {
    parts.push(`${formatPercent(singleWeight)} liegen in einem einzigen Einzelwert.`);
  } else if (singles.length > 1) {
    parts.push(
      `${formatPercent(singleWeight)} verteilen sich auf ${formatNumber(singles.length, 0)} Einzelwerte. Nach Größe gerechnet streut das wie ${formatNumber(effective, 1)} gleich große Positionen.`,
    );
  }
  if (bonds > 0) parts.push(`${formatPercent(bonds)} liegen in Anleihen.`);
  return rated(TEXTS.streuung, raw, parts.join(" "));
}

function checkCluster(holdings: readonly ValuedHolding[]): CheckResult {
  if (hasOnlyBonds(holdings)) {
    return noData(
      TEXTS.klumpen,
      "Im Depot liegen nur Anleihen. Der Export nennt den Herausgeber nicht, deshalb lässt sich ein Klumpen nicht beurteilen.",
    );
  }

  const bond = largestOf(holdings.filter(({ assetClass }) => assetClass === "BOND"));
  const bondText =
    bond && bond.weightPct > NOTABLE_BOND_PCT + 1e-9
      ? ` Die größte einzelne Anleihe ist ${bond.name} mit ${formatPercent(bond.weightPct)} des Depots. Sie wird nicht bewertet, weil der Export den Herausgeber nicht nennt.`
      : "";
  const largest = largestOf(holdings.filter(({ assetClass }) => SPECULATIVE.has(assetClass)));
  if (!largest) {
    return rated(
      TEXTS.klumpen,
      100,
      `Im Depot liegen keine Einzelaktien, Krypto oder Derivate.${bondText}`,
    );
  }
  return rated(
    TEXTS.klumpen,
    interpolate(CLUSTER_CURVE, largest.weightPct),
    `Der größte Einzelwert ist ${largest.name} mit ${formatPercent(largest.weightPct)} des Depots (${formatEuro(largest.valueEur)}).${bondText}`,
  );
}

function checkMix(holdings: readonly ValuedHolding[]): CheckResult {
  if (hasOnlyBonds(holdings)) {
    return noData(TEXTS.mix, "Im Depot liegen nur Anleihen, eine Mischung gibt es noch nicht.");
  }
  const speculative = weightOf(holdings.filter(({ assetClass }) => SPECULATIVE.has(assetClass)));
  const stable = weightOf(
    holdings.filter((holding) => isBroadFund(holding) || holding.assetClass === "BOND"),
  );
  if (speculative + stable <= 0) {
    return noData(TEXTS.mix, "Für eine Einordnung fehlen Angaben zum Inhalt der Fonds.");
  }
  const rest = 100 - speculative - stable;
  const finding = `${formatPercent(speculative)} liegen in Einzelaktien, Krypto und Derivaten, ${formatPercent(stable)} in breiten Fonds und Anleihen.`;
  return rated(
    TEXTS.mix,
    interpolate(MIX_CURVE, speculative),
    rest > 0.05 ? `${finding} ${formatPercent(rest)} zählen zu keiner der beiden Gruppen.` : finding,
  );
}

function checkCosts(
  holdings: readonly ValuedHolding[],
  transactions: readonly DepotTransaction[],
): CheckResult {
  const orders = groupOrders(transactions).filter((order) => order.amountEur > 0);
  const fees = sum(orders.map((order) => order.feeEur));
  const invested = sum(
    orders.filter((order) => order.kind === "buy").map((order) => order.amountEur),
  );
  const feeRatio = (order: { feeEur: number; amountEur: number }): number =>
    order.feeEur / order.amountEur;
  const expensive = orders
    .filter((order) => feeRatio(order) > EXPENSIVE_FEE_RATIO + 1e-9)
    .sort((a, b) => feeRatio(b) - feeRatio(a));

  const funds = holdings.filter((holding) => holding.assetClass === "FUND");
  const fundsWithTer = funds.filter((holding) => holding.etf?.ter != null);
  const fundValue = sum(funds.map((holding) => holding.valueEur));
  const terValue = sum(fundsWithTer.map((holding) => holding.valueEur));

  // Teilnoten mit eigenem Gewicht. Fehlt eine, verteilt sich ihr Gewicht auf die anderen.
  const scores: { score: number; weight: number }[] = [];
  const parts: string[] = [];

  if (invested > 0) {
    const ratio = (fees / invested) * 100;
    scores.push({ score: interpolate(FEE_CURVE, ratio), weight: 40 });
    parts.push(
      `Auf ${formatEuro(invested)} investiertes Geld kamen ${formatEuro(fees)} Ordergebühren (${formatPercent(ratio, 2)}).`,
    );
  }
  if (orders.length > 0) {
    const share = (expensive.length / orders.length) * 100;
    scores.push({ score: interpolate(EXPENSIVE_ORDER_CURVE, share), weight: 30 });
    const worst = expensive[0];
    parts.push(
      worst
        ? `Bei ${formatNumber(expensive.length, 0)} von ${countLabel(orders.length, "Order", "Orders")} lag die Gebühr über 1 % des Betrags, am höchsten mit ${formatEuro(worst.feeEur)} auf ${formatEuro(worst.amountEur)} (${formatPercent(feeRatio(worst) * 100)}).`
        : `Bei keiner von ${countLabel(orders.length, "Order", "Orders")} lag die Gebühr über 1 % des Betrags.`,
    );
  }
  if (terValue > 0) {
    const ter =
      sum(fundsWithTer.map((holding) => holding.valueEur * (holding.etf?.ter ?? 0))) / terValue;
    scores.push({ score: interpolate(TER_CURVE, ter), weight: 30 });
    parts.push(
      `Die Fonds kosten im Schnitt ${formatPercent(ter, 2)} pro Jahr (Angaben für ${formatPercent((terValue / fundValue) * 100, 0)} des Fondswerts).`,
    );
  }

  if (scores.length === 0) {
    return noData(TEXTS.kosten, "Es gibt noch keine Orders und keine Angaben zu Fondskosten.");
  }
  const raw =
    sum(scores.map(({ score, weight }) => score * weight)) / sum(scores.map(({ weight }) => weight));
  return rated(TEXTS.kosten, raw, parts.join(" "));
}

function checkAnalysts(holdings: readonly ValuedHolding[]): CheckResult {
  const stocks = holdings.filter((holding) => holding.assetClass === "STOCK");
  if (stocks.length === 0) {
    return noData(TEXTS.analysten, "Im Depot liegen keine Einzelaktien.");
  }
  const covered = stocks.filter((holding) => (holding.analyst?.total ?? 0) > 0);
  // Sonst sähe es so aus, als gäbe es zu diesen Aktien gar keine Meinungen.
  const rejected = stocks.filter(
    (holding) => holding.priceSuspicious && (holding.quote?.analyst?.total ?? 0) > 0,
  );
  const rejectedText =
    rejected.length > 0
      ? ` Bei ${nameList(rejected)} passt der gelieferte Kurs nicht zum letzten Handel, deshalb werden die Meinungen dazu nicht verwendet.`
      : "";
  const coveredValue = sum(covered.map((holding) => holding.valueEur));
  if (coveredValue <= 0) {
    return noData(
      TEXTS.analysten,
      `Für ${countLabel(stocks.length, "Einzelaktie", "Einzelaktien")} im Depot liegen keine ${rejected.length > 0 ? "verwendbaren " : ""}Analystenmeinungen vor.${rejectedText}`,
    );
  }
  const consensus =
    sum(covered.map((holding) => holding.valueEur * (holding.analyst?.consensus ?? 0))) /
    coveredValue;
  const coverage = (coveredValue / sum(stocks.map((holding) => holding.valueEur))) * 100;
  const sign = consensus >= 0.5 ? "+" : "";
  return rated(
    TEXTS.analysten,
    interpolate(ANALYST_CURVE, consensus),
    `Analystenmeinungen gibt es für ${formatNumber(covered.length, 0)} von ${countLabel(stocks.length, "Einzelaktie", "Einzelaktien")} (${formatPercent(coverage)} des Aktienwerts). Der Schnitt liegt bei ${sign}${formatNumber(consensus, 0)} auf einer Skala von -100 bis +100.${rejectedText}`,
  );
}

function checkOverlap(holdings: readonly ValuedHolding[]): CheckResult {
  const funds = holdings.filter((holding) => holding.assetClass === "FUND");
  if (funds.length === 0) return noData(TEXTS.ueberschneidung, "Im Depot liegen keine Fonds.");

  const withExposure = (allowed: ReadonlySet<EtfExposure>): ValuedHolding[] =>
    funds.filter((fund) => fund.etf?.exposure != null && allowed.has(fund.etf.exposure));
  const world = withExposure(WORLD);
  const regions = REGIONS.map((region) => ({
    ...region,
    funds: withExposure(new Set([region.exposure])),
  }));
  const comparable = world.length + sum(regions.map((region) => region.funds.length));
  const unknown = funds.filter((fund) => fund.etf?.exposure == null).length;
  const unknownText =
    unknown > 0 ? ` Zu ${formatNumber(unknown, 0)} Fonds fehlen Angaben zum Inhalt.` : "";

  if (comparable === 0 || (comparable === 1 && unknown > 0)) {
    return noData(
      TEXTS.ueberschneidung,
      `Für einen Vergleich gibt es zu wenig Angaben.${unknownText}`,
    );
  }

  /** Alles außer dem größten Fonds gilt als doppelt. */
  const allButLargest = (group: readonly ValuedHolding[]): number =>
    weightOf(group) - Math.max(...group.map((fund) => fund.weightPct));

  let doubled = 0;
  const observations: string[] = [];
  if (world.length > 1) {
    doubled += allButLargest(world);
    observations.push(`${nameList(world)} enthalten großteils dieselben Aktien aus aller Welt.`);
  }
  for (const { exposure, label, funds: regional } of regions) {
    if (regional.length === 0) continue;
    const containing =
      exposure === "schwellenlaender" ? withExposure(WORLD_WITH_EMERGING) : world;
    const main = containing[0];
    if (main) {
      doubled += weightOf(regional);
      observations.push(
        `${main.name} enthält ${label} bereits. ${nameList(regional)} (${formatPercent(weightOf(regional))} des Depots) ${regional.length === 1 ? "erhöht" : "erhöhen"} diesen Anteil.`,
      );
    } else if (regional.length > 1) {
      doubled += allButLargest(regional);
      observations.push(`${nameList(regional)} decken alle ${label} ab.`);
    }
  }

  if (observations.length === 0) {
    return rated(
      TEXTS.ueberschneidung,
      100,
      `Die Fonds mit bekanntem Inhalt decken verschiedene Bereiche ab.${unknownText}`,
    );
  }
  return rated(
    TEXTS.ueberschneidung,
    interpolate(OVERLAP_CURVE, doubled),
    `${observations.join(" ")} Zusammen sind ${formatPercent(doubled)} des Depots auch über einen anderen Fonds abgedeckt. Das kann gewollt sein.${unknownText}`,
  );
}

function checkFreshness(holdings: readonly ValuedHolding[], today: string): CheckResult {
  const fresh = weightOf(holdings.filter((holding) => hasCurrentPrice(holding, today)));
  const hasPrice = ({ priceOrigin }: ValuedHolding): boolean =>
    priceOrigin === "aktuell" || priceOrigin === "manuell";
  const outdated = holdings.filter(
    (holding) => hasPrice(holding) && !hasCurrentPrice(holding, today),
  );
  const unpriced = holdings.filter((holding) => !hasPrice(holding));
  const suspicious = holdings.filter((holding) => holding.priceSuspicious);

  const parts = [
    `Für ${formatPercent(fresh)} des Depotwerts gibt es einen aktuellen oder selbst eingetragenen Kurs.`,
  ];
  if (outdated.length > 0) {
    parts.push(
      `Bei ${countLabel(outdated.length, "Position", "Positionen")} ist der Kurs älter als ${MAX_PRICE_AGE_DAYS} Tage.`,
    );
  }
  if (unpriced.length > 0) {
    parts.push(
      `Bei ${countLabel(unpriced.length, "Position", "Positionen")} zählt der letzte Handelspreis oder der Kaufpreis.`,
    );
  }
  if (suspicious.length > 0) {
    parts.push(
      `Bei ${nameList(suspicious)} weicht der gelieferte Kurs zu stark ab und wird nicht verwendet.`,
    );
  }
  return rated(TEXTS.aktualitaet, interpolate(FRESHNESS_CURVE, fresh), parts.join(" "));
}

/** Grundgewicht aller Prüfungen, die Daten haben, höchstens 100. */
function weightWithData(checks: readonly CheckResult[]): number {
  return sum(checks.map((check) => (check.score === null ? 0 : BASE_WEIGHTS[check.key])));
}

/** Verteilt 100 Punkte Gewicht ganzzahlig auf die Prüfungen mit Daten. */
function distributeWeights(checks: readonly CheckResult[]): RatingCheck[] {
  const available = weightWithData(checks);
  if (available === 0) {
    return checks.map((check) => ({ ...check, weight: BASE_WEIGHTS[check.key] }));
  }
  const exact = checks.map((check) =>
    check.score === null ? 0 : (BASE_WEIGHTS[check.key] / available) * 100,
  );
  const weights = exact.map(Math.floor);
  // Die fehlenden Punkte gehen an die größten Nachkommateile.
  const order = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  const missing = Math.round(100 - sum(weights));
  for (const { index } of order.slice(0, missing)) weights[index] = (weights[index] ?? 0) + 1;
  return checks.map((check, index) => ({ ...check, weight: weights[index] ?? 0 }));
}

const SUMMARIES: Record<Rating, string> = {
  gut: "Das Depot erfüllt die meisten Regeln dieser Prüfung.",
  okay: "Das Depot erfüllt einen Teil der Regeln dieser Prüfung.",
  achtung: "Das Depot weicht von den Regeln dieser Prüfung deutlich ab.",
  "keine-daten": "Für eine Gesamtnote gibt es zu wenig Daten.",
};

function describe(rating: Rating, checks: readonly RatingCheck[]): string {
  const summary = SUMMARIES[rating];
  const titles = (wanted: Rating): string =>
    joinWords(checks.filter((check) => check.rating === wanted).map((check) => check.title));
  const alerts = titles("achtung");
  if (alerts !== "") return `${summary} Auffällig: ${alerts}.`;
  const middling = titles("okay");
  if (middling !== "") return `${summary} Nur teilweise erfüllt: ${middling}.`;
  return summary;
}

/** Bewertet das offene Depot. Die Buchungen werden nur für die Gebühren gebraucht. */
export function rateDepot(
  holdings: readonly ValuedHolding[],
  transactions: readonly DepotTransaction[],
  today: string,
): DepotRating {
  if (sum(holdings.map((holding) => holding.valueEur)) <= 0) {
    const checks = distributeWeights(
      Object.values(TEXTS).map((text) => noData(text, "Im Depot liegt noch nichts mit einem Wert.")),
    );
    return { score: null, verdict: "Es gibt noch nichts zu prüfen.", checks };
  }

  const results = [
    checkSpread(holdings),
    checkCluster(holdings),
    checkMix(holdings),
    checkCosts(holdings, transactions),
    checkAnalysts(holdings),
    checkOverlap(holdings),
    checkFreshness(holdings, today),
  ];
  const checks = distributeWeights(results);
  if (weightWithData(results) < MIN_WEIGHT_WITH_DATA) {
    return { score: null, verdict: describe("keine-daten", checks), checks };
  }
  const raw = sum(checks.map((check) => ((check.score ?? 0) * check.weight) / 100));
  const { score, rating } = grade(raw);
  return { score, verdict: describe(rating, checks), checks };
}
