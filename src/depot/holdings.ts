import { compareTransactions, daysBetween, MATURITY_WINDOW_DAYS, SHARE_EPSILON } from "./order.ts";
import type { DepotTransaction, Holding } from "./types.ts";

export interface HoldingsResult {
  open: Holding[];
  closed: Holding[];
}

/**
 * Führt zwei Buchungslisten zusammen. Jede Kennung kommt danach genau einmal vor. Bei gleicher
 * Kennung gilt der Eintrag aus der zweiten Liste, also aus dem neueren Import.
 */
export function mergeTransactions(
  a: readonly DepotTransaction[],
  b: readonly DepotTransaction[],
): DepotTransaction[] {
  const byId = new Map<string, DepotTransaction>();
  for (const tx of a) byId.set(tx.id, tx);
  for (const tx of b) byId.set(tx.id, tx);
  return [...byId.values()].sort(compareTransactions);
}

/** Rundungsreste beim Vergleich von Käufen und Verkäufen. */
const OVERSOLD_TOLERANCE = 1e-4;

/**
 * Hinweise auf Lücken im gesamten Depot. Erst nach mergeTransactions aufrufen: Ein einzelner Export
 * darf mitten im Verlauf beginnen, wenn die Käufe davor schon gespeichert sind.
 */
export function findGaps(transactions: readonly DepotTransaction[]): string[] {
  const balances = new Map<string, number>();
  const incomplete = new Map<string, string>();
  for (const { symbol, name, shares } of [...transactions].sort(compareTransactions)) {
    const balance = (balances.get(symbol) ?? 0) + shares;
    balances.set(symbol, Math.max(0, balance));
    if (balance < -OVERSOLD_TOLERANCE) incomplete.set(symbol, name);
  }
  return [...incomplete.values()].map(
    (name) =>
      `Bei ${name} gehen mehr Stücke ab, als vorher gekauft wurden. Vermutlich fehlt der Anfang des Exports. Wähle am besten den gesamten Zeitraum.`,
  );
}

function emptyHolding(tx: DepotTransaction): Holding {
  return {
    symbol: tx.symbol,
    name: tx.symbol,
    assetClass: "OTHER",
    shares: 0,
    costEur: 0,
    feesEur: 0,
    incomeEur: 0,
    realizedEur: 0,
    firstBuy: "",
    lastTradePriceEur: null,
    lastTradeDate: null,
    lastActivityDate: "",
    orders: 0,
  };
}

/**
 * Nennt bei einer Tilgung auch die Ausbuchung einen Betrag, zählt nur die Gutschrift. Das passiert
 * erst hier, weil die beiden Zeilen aus verschiedenen Exporten stammen können.
 */
function withoutDoubleProceeds(transactions: readonly DepotTransaction[]): DepotTransaction[] {
  const credits = transactions.filter((tx) => tx.kind === "removal" && tx.shares === 0);
  return transactions.map((tx) =>
    tx.kind === "removal" &&
    tx.shares < 0 &&
    tx.amount !== 0 &&
    credits.some(
      (credit) =>
        credit.symbol === tx.symbol && daysBetween(credit.date, tx.date) <= MATURITY_WINDOW_DAYS,
    )
      ? { ...tx, amount: 0, fee: 0, tax: 0 }
      : tx,
  );
}

/** Bestand je Wertpapier nach der Durchschnittskostenmethode. */
export function buildHoldings(transactions: readonly DepotTransaction[]): HoldingsResult {
  const holdings = new Map<string, Holding>();
  const firstSeen = new Map<string, string>();
  const lastSeen = new Map<string, string>();

  for (const tx of withoutDoubleProceeds(transactions).sort(compareTransactions)) {
    let holding = holdings.get(tx.symbol);
    if (!holding) {
      holding = emptyHolding(tx);
      holdings.set(tx.symbol, holding);
      firstSeen.set(tx.symbol, tx.date);
    }
    // Der jüngste brauchbare Name gilt, etwa nach einer Umbenennung.
    if (tx.name !== "" && tx.name !== tx.symbol) holding.name = tx.name;
    if (tx.assetClass !== "OTHER") holding.assetClass = tx.assetClass;
    if (tx.shares !== 0) holding.lastActivityDate = tx.date;
    lastSeen.set(tx.symbol, tx.date);
    applyTransaction(holding, tx);
  }

  for (const order of groupOrders(transactions)) {
    const holding = holdings.get(order.symbol);
    if (holding) holding.orders += 1;
  }

  const open: Holding[] = [];
  const closed: Holding[] = [];
  for (const holding of holdings.values()) {
    // Gibt es im Export nur Erträge zu einem Wertpapier, zählen deren Tage.
    if (holding.firstBuy === "") holding.firstBuy = firstSeen.get(holding.symbol) ?? "";
    if (holding.lastActivityDate === "") {
      holding.lastActivityDate = lastSeen.get(holding.symbol) ?? "";
    }
    if (holding.shares > 0) open.push(holding);
    else if (leftTraces(holding)) closed.push(holding);
  }
  return { open, closed };
}

/** Vollständig stornierte Käufe haben nichts bewirkt und müssen nicht angezeigt werden. */
function leftTraces({ orders, realizedEur, incomeEur, feesEur }: Holding): boolean {
  return orders > 0 || [realizedEur, incomeEur, feesEur].some((value) => Math.abs(value) >= 0.005);
}

function applyTransaction(holding: Holding, tx: DepotTransaction): void {
  const cash = tx.amount + tx.fee + tx.tax;
  holding.feesEur -= tx.fee;

  switch (tx.kind) {
    case "income":
      holding.incomeEur += cash;
      return;

    case "buy":
      holding.shares += tx.shares;
      // Ein Storno hat umgekehrte Vorzeichen und nimmt genau diese Kosten wieder heraus.
      holding.costEur = Math.max(0, holding.costEur - cash);
      if (tx.shares > 0) {
        if (holding.firstBuy === "") holding.firstBuy = tx.date;
        rememberTrade(holding, tx);
      }
      break;

    case "receipt":
      holding.shares += tx.shares;
      holding.costEur += cash < 0 ? -cash : tx.shares * (tx.price ?? 0);
      if (holding.firstBuy === "") holding.firstBuy = tx.date;
      if (tx.price !== null) rememberTrade(holding, tx);
      break;

    case "split": {
      const before = holding.shares;
      holding.shares += tx.shares;
      holding.realizedEur += cash;
      if (holding.lastTradePriceEur !== null && before > 0 && holding.shares > 0) {
        holding.lastTradePriceEur *= before / holding.shares;
      }
      break;
    }

    case "sell":
    case "removal":
      removeShares(holding, -tx.shares, cash);
      if (tx.kind === "sell") rememberTrade(holding, tx);
      break;
  }

  if (holding.shares < SHARE_EPSILON) {
    // Mit dem letzten Stück gehen auch übrige Kosten ab, zum Beispiel aus Rundungsresten.
    holding.realizedEur -= holding.costEur;
    holding.costEur = 0;
    holding.shares = 0;
  }
}

/**
 * Bucht Stücke aus und verteilt die Kosten anteilig. Fehlt der Kauf im Export, zählt vom Erlös nur
 * der Teil, zu dem es auch einen Bestand gibt. Sonst sähe der ganze Erlös wie Gewinn aus.
 */
function removeShares(holding: Holding, requested: number, cash: number): void {
  if (requested <= 0) {
    // Gutschrift einer Tilgung: Die Stücke gehen in einer eigenen Buchung ab.
    holding.realizedEur += cash;
    return;
  }
  const isRest = Math.abs(holding.shares - requested) < SHARE_EPSILON;
  const covered = isRest ? 1 : Math.min(1, holding.shares / requested);
  const sold = isRest ? holding.shares : requested * covered;
  const costPart = holding.shares > 0 ? holding.costEur * (sold / holding.shares) : 0;
  holding.realizedEur += cash * covered - costPart;
  holding.costEur -= costPart;
  holding.shares -= sold;
}

function rememberTrade(holding: Holding, tx: DepotTransaction): void {
  const price = tx.price ?? (tx.shares !== 0 ? Math.abs(tx.amount / tx.shares) : 0);
  if (!(price > 0 && Number.isFinite(price))) return;
  holding.lastTradePriceEur = price;
  holding.lastTradeDate = tx.date;
}

export interface Order {
  symbol: string;
  kind: "buy" | "sell";
  datetime: string;
  shares: number;
  /** Bezahlter oder erhaltener Betrag ohne Gebühr, immer positiv. */
  amountEur: number;
  /** Bezahlte Gebühr, immer positiv. */
  feeEur: number;
}

/** Teilausführungen einer Order liegen höchstens so weit auseinander. */
const ORDER_WINDOW_MS = 10 * 60_000;

/**
 * Fasst Buchungen zu Orders zusammen. Trade Republic bucht ganze Stücke und den Bruchteil einer
 * Order oft getrennt, die Gebühr steht nur auf einer der Zeilen. Stornierte Käufe fallen weg.
 */
export function groupOrders(transactions: readonly DepotTransaction[]): Order[] {
  const orders: Order[] = [];
  const latest = new Map<string, Order>();

  for (const tx of [...transactions].sort(compareTransactions)) {
    if (tx.kind !== "buy" && tx.kind !== "sell") continue;
    if (tx.kind === "buy" && tx.shares < 0) {
      const cancelled = orders.findLastIndex(
        (order) =>
          order.kind === "buy" &&
          order.symbol === tx.symbol &&
          Math.abs(order.shares + tx.shares) < SHARE_EPSILON,
      );
      if (cancelled !== -1) {
        const [removed] = orders.splice(cancelled, 1);
        for (const [key, order] of latest) if (order === removed) latest.delete(key);
      }
      continue;
    }

    const feeEur = Math.max(0, -tx.fee);
    const key = `${tx.symbol}|${tx.kind}|${tx.savingsPlan}`;
    const open = latest.get(key);
    const samePart =
      open !== undefined &&
      Date.parse(tx.datetime) - Date.parse(open.datetime) <= ORDER_WINDOW_MS &&
      (open.feeEur === 0 || feeEur === 0);
    if (samePart) {
      open.shares += Math.abs(tx.shares);
      open.amountEur += Math.abs(tx.amount);
      open.feeEur += feeEur;
      continue;
    }
    const order: Order = {
      symbol: tx.symbol,
      kind: tx.kind,
      datetime: tx.datetime,
      shares: Math.abs(tx.shares),
      amountEur: Math.abs(tx.amount),
      feeEur,
    };
    orders.push(order);
    latest.set(key, order);
  }
  return orders;
}
