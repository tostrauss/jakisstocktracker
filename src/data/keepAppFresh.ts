/**
 * Sucht bei jedem Öffnen und Zurückkommen gleich nach einer neuen Version der App.
 * Der Browser täte das von selbst erst später. Die neue Version ist dann beim nächsten
 * Öffnen da, die laufende Seite wird nie unter den Händen neu geladen.
 */
export function keepAppFresh(): void {
  if (!("serviceWorker" in navigator)) return;
  const update = async () => {
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      await registration?.update();
    } catch {
      // Ohne Netz bleibt die App, wie sie ist.
    }
  };
  void update();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void update();
  });
}
