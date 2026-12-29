/** Netzwerkzugriff mit Zeitlimit, Wiederholung, Tempolimit und Schutz der Zugangsschlüssel. */

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
export type Sleep = (ms: number) => Promise<void>;

export const realSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const MAX_BODY_CHARS = 8_000_000;
const MASK = "***";

/** Entfernt bekannte Schlüssel und alles, was nach einem Schlüssel aussieht. */
export function redact(text: string, secrets: readonly string[] = []): string {
  let out = text;
  for (const secret of secrets) {
    const value = secret.trim();
    if (value.length < 4) continue;
    out = out.replaceAll(value, MASK);
    const encoded = encodeURIComponent(value);
    if (encoded !== value) out = out.replaceAll(encoded, MASK);
  }
  return out
    .replace(/\b(token|api_?key|key)=[^&\s"'<>]+/gi, `$1=${MASK}`)
    .replace(
      /\b(x-api-key|x-finnhub-token|authorization|api_?key)(["']?\s*:\s*["']?)(bearer\s+)?[^\s"',}]+/gi,
      `$1$2${MASK}`,
    );
}

/** Fehlerantwort oder Verbindungsproblem. Die Meldung enthält nur den Host, nie die ganze Adresse. */
export class HttpError extends Error {
  readonly host: string;
  /** Null bei Zeitüberschreitung oder Verbindungsfehler. */
  readonly status: number | null;
  constructor(host: string, status: number | null, message: string) {
    super(message);
    this.name = "HttpError";
    this.host = host;
    this.status = status;
  }
}

/** Das selbst gesetzte Tageslimit eines Anbieters ist aufgebraucht. */
export class CallBudgetError extends Error {
  constructor(maxCalls: number) {
    super(`Das Limit von ${maxCalls} Abrufen pro Lauf ist erreicht.`);
    this.name = "CallBudgetError";
  }
}

export interface RateLimiterOptions {
  minIntervalMs: number;
  maxCalls?: number;
  now?: () => number;
  sleep?: Sleep;
}

/** Verteilt Abrufe gleichmäßig über die Zeit. */
export class RateLimiter {
  #nextStart = 0;
  #used = 0;
  readonly #minIntervalMs: number;
  readonly #maxCalls: number;
  readonly #now: () => number;
  readonly #sleep: Sleep;

  constructor(options: RateLimiterOptions) {
    this.#minIntervalMs = options.minIntervalMs;
    this.#maxCalls = options.maxCalls ?? Number.POSITIVE_INFINITY;
    this.#now = options.now ?? Date.now;
    this.#sleep = options.sleep ?? realSleep;
  }

  get used(): number {
    return this.#used;
  }

  async acquire(): Promise<void> {
    if (this.#used >= this.#maxCalls) throw new CallBudgetError(this.#maxCalls);
    this.#used += 1;
    const now = this.#now();
    const start = Math.max(now, this.#nextStart);
    this.#nextStart = start + this.#minIntervalMs;
    if (start > now) await this.#sleep(start - now);
  }
}

export interface HttpRequest {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  /** Zusätzliche Versuche nach dem ersten. */
  retries?: number;
  limiter?: RateLimiter;
}

export interface HttpClientOptions {
  fetch: FetchLike;
  sleep?: Sleep;
  secrets?: readonly string[];
}

export class HttpClient {
  readonly #fetch: FetchLike;
  readonly #sleep: Sleep;
  readonly #secrets: readonly string[];

  constructor(options: HttpClientOptions) {
    this.#fetch = options.fetch;
    this.#sleep = options.sleep ?? realSleep;
    this.#secrets = options.secrets ?? [];
  }

  redact(text: string): string {
    return redact(text, this.#secrets);
  }

  async text(url: string, request: HttpRequest = {}): Promise<string> {
    const host = new URL(url).host;
    const retries = request.retries ?? 2;
    for (let attempt = 0; ; attempt++) {
      await request.limiter?.acquire();
      const result = await this.#attempt(url, host, request);
      if (typeof result === "string") return result;
      if (!result.retryable || attempt >= retries) throw result.error;
      await this.#sleep(result.waitMs ?? backoffMs(attempt, result.error.status));
    }
  }

  async json(url: string, request: HttpRequest = {}): Promise<unknown> {
    const text = await this.text(url, request);
    try {
      return JSON.parse(text) as unknown;
    } catch {
      const host = new URL(url).host;
      throw new HttpError(host, null, `${host} hat keine gültigen Daten geliefert.`);
    }
  }

  async #attempt(
    url: string,
    host: string,
    request: HttpRequest,
  ): Promise<string | { error: HttpError; retryable: boolean; waitMs?: number }> {
    const timeoutMs = request.timeoutMs ?? 20_000;
    try {
      const init: RequestInit = {
        method: request.method ?? "GET",
        headers: { "User-Agent": "daily-report-reader/1.0", ...request.headers },
        signal: AbortSignal.timeout(timeoutMs),
      };
      if (request.body !== undefined) init.body = request.body;
      const response = await this.#fetch(url, init);
      if (response.ok) {
        const text = await response.text();
        if (text.length > MAX_BODY_CHARS) {
          return {
            error: new HttpError(host, response.status, `Die Antwort von ${host} ist zu groß.`),
            retryable: false,
          };
        }
        return text;
      }
      const error = new HttpError(
        host,
        response.status,
        `${host} antwortet mit Status ${response.status}.`,
      );
      const retryable = response.status === 429 || response.status >= 500;
      const waitMs = retryAfterMs(response.headers.get("retry-after"));
      return waitMs === null ? { error, retryable } : { error, retryable, waitMs };
    } catch (cause) {
      const timedOut = cause instanceof Error && /^(TimeoutError|AbortError)$/.test(cause.name);
      const message = timedOut
        ? `${host} hat nicht rechtzeitig geantwortet.`
        : `${host} ist nicht erreichbar.`;
      return { error: new HttpError(host, null, message), retryable: true };
    }
  }
}

function backoffMs(attempt: number, status: number | null): number {
  const base = status === 429 ? 15_000 : 1_000;
  return Math.min(60_000, base * 2 ** attempt);
}

function retryAfterMs(header: string | null): number | null {
  if (header === null || !/^\d+$/.test(header.trim())) return null;
  return Math.min(60_000, Number(header.trim()) * 1_000);
}
