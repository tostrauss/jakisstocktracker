/** Nur https-Adressen ohne Zugangsdaten werden verlinkt, alles andere bleibt reiner Text. */
export function safeHttpsUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}
