import { decryptJson, WrongCodeError } from "../../shared/crypto.ts";
import type { DailyReport, EncryptedEnvelope } from "../../shared/types.ts";
import { SchemaVersionError, validateReport } from "../lib/validateReport.ts";

export type OpenResult =
  | { status: "ok"; report: DailyReport }
  | { status: "wrong-code" }
  | { status: "version" }
  | { status: "broken" };

/** Entschlüsselt und prüft den Tagesbericht. Wirft nie. */
export async function openEnvelope(envelope: EncryptedEnvelope, code: string): Promise<OpenResult> {
  try {
    return { status: "ok", report: validateReport(await decryptJson<unknown>(envelope, code)) };
  } catch (error) {
    if (error instanceof WrongCodeError) return { status: "wrong-code" };
    if (error instanceof SchemaVersionError) return { status: "version" };
    return { status: "broken" };
  }
}
