/**
 * Setzt den Fokus auf die Seitenüberschrift, wenn das bedienbare Element von vorhin weg ist.
 * Sonst fangen Vorleseprogramme und Tastatur wieder ganz oben an.
 */
export function focusHeading(): void {
  const heading = document.querySelector<HTMLElement>("main h1") ?? document.querySelector("main");
  if (!(heading instanceof HTMLElement)) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}
