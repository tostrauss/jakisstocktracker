import { isEnvelope } from "../../shared/crypto.ts";
import type { DailyReport, EncryptedEnvelope } from "../../shared/types.ts";
import { validateReport } from "../lib/validateReport.ts";

export type FailureReason = "offline" | "server" | "broken" | "version" | "no-data" | "missing";

export class LoadError extends Error {
  readonly reason: FailureReason;
  constructor(reason: FailureReason) {
    super(reason);
    this.name = "LoadError";
    this.reason = reason;
  }
}

export type Loaded =
  | { kind: "envelope"; envelope: EncryptedEnvelope }
  | { kind: "demo"; report: DailyReport };

export function envelopeUrl(baseUrl: string): string {
  return `${baseUrl}data/latest.enc.json`;
}

/** null heißt: Datei gibt es (noch) nicht. */
async function fetchJson(url: string): Promise<unknown | null> {
  let response: Response;
  try {
    response = await fetch(url, { cache: "no-cache", credentials: "same-origin" });
  } catch {
    throw new LoadError("offline");
  }
  if (response.status === 404) return null;
  if (!response.ok) throw new LoadError("server");
  // Manche Server schicken statt 404 die Startseite.
  if (response.headers.get("content-type")?.includes("text/html")) return null;
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new LoadError("broken");
  }
}

/**
 * Lädt den verschlüsselten Tagesbericht. Beispieldaten gibt es nur vor dem ersten Tageslauf:
 * Wer schon echte Daten hatte, soll nie erfundene sehen.
 */
export async function loadReport(
  baseUrl: string,
  allowDemo: () => Promise<boolean>,
): Promise<Loaded> {
  const live = await fetchJson(envelopeUrl(baseUrl));
  if (live !== null) {
    if (!isEnvelope(live)) throw new LoadError("broken");
    return { kind: "envelope", envelope: live };
  }
  if (!(await allowDemo())) throw new LoadError("missing");
  const demo = await fetchJson(`${baseUrl}data/demo.json`);
  if (demo === null) throw new LoadError("no-data");
  // Aus dieser unverschlüsselten Datei kommen nur Beispieldaten, egal was darin steht.
  return { kind: "demo", report: { ...validateReport(demo), demo: true } };
}
