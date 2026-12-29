/**
 * Bittet den Browser, die Daten dieser App nicht von selbst aufzuräumen.
 * Manche Browser kennen das nicht oder lehnen ab, dann bleibt alles wie gehabt.
 */
export async function persistStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
