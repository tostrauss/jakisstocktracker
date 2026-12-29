/**
 * Der Export enthält auch Kartenzahlungen und Überweisungen mit Namen und IBANs anderer Personen.
 * Diese Helfer sorgen dafür, dass davon nichts in Ergebnis, Hinweise oder Fehlermeldungen gelangt.
 */

/** Länderkürzel, Prüfziffern, höchstens vier Zeichen Bankkürzel, danach mindestens zehn Ziffern. */
const IBAN_LIKE = /[A-Z]{2}\d{2} ?(?:[A-Z0-9]{0,4} ?)?(?:\d ?){10,}/i;

function squash(value: string): string {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Prüft, ob ein Text eine IBAN oder einen der persönlichen Werte derselben Zeile enthält. */
export function revealsPersonalData(value: string, personalValues: readonly string[]): boolean {
  if (IBAN_LIKE.test(value)) return true;
  const text = squash(value);
  if (text.length === 0) return false;
  return personalValues.some((personal) => {
    const secret = squash(personal);
    if (secret.length < 3) return false;
    return text.includes(secret) || (text.length >= 4 && secret.includes(text));
  });
}

/** cyrb53: schnelle, gut streuende Prüfsumme. Kein Kryptoverfahren, hier reicht Eindeutigkeit. */
function cyrb53(text: string, seed: number): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

/** Stabile Kennung aus dem Inhalt: gleiche Angaben ergeben in jedem Export dieselbe Kennung. */
export function stableHash(parts: readonly (string | number | null)[]): string {
  const text = parts.map((part) => String(part ?? "")).join("\u001f");
  return cyrb53(text, 0) + cyrb53(text, 1);
}
