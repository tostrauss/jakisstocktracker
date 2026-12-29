/** Eine echte Abfolge, deshalb nummeriert. */
export function DepotGuide() {
  return (
    <section className="section" aria-labelledby="guide-title">
      <h2 id="guide-title">So holst du dein Depot her</h2>
      <ol className="steps">
        <li>
          <p>
            Öffne Trade Republic und tippe auf dein <b>Profil</b>.
          </p>
        </li>
        <li>
          <p>
            Geh zu <b>Kontoauszüge</b> und dort auf <b>Transaktionsexport</b>. Nimm den ganzen
            Zeitraum, sonst fehlen Käufe.
          </p>
        </li>
        <li>
          <p>Sichere die CSV-Datei auf dem Handy und wähle sie hier aus.</p>
        </li>
      </ol>
    </section>
  );
}
