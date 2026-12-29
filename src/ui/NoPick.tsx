export function NoPick() {
  return (
    <section className="section" aria-labelledby="pick-title">
      <h2 id="pick-title">Heute gibt es keine Aktie des Tages</h2>
      <p>
        Keine Aktie hat alle Regeln mit genug Daten erfüllt. Beim nächsten Tageslauf wird neu
        gerechnet.
      </p>
    </section>
  );
}
