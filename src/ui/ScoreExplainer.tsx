import {
  lowestTotalFor,
  MAX_RISK_PENALTY,
  NO_REPEAT_DAYS,
  PART_RULES,
} from "../data/scoreRules.ts";
import { formatPercent } from "../lib/format.ts";

export function ScoreExplainer() {
  return (
    <section className="section" aria-labelledby="score-title">
      <h2 id="score-title">So entstehen die Punkte</h2>
      <p>Jede Aktie der Liste bekommt in vier Teilen 0 bis 100 Punkte. So viel zählt jeder Teil:</p>
      <dl className="ledger">
        {PART_RULES.map((rule) => (
          <div key={rule.key}>
            <dt>
              {rule.label}
              <small>{rule.text}</small>
            </dt>
            <dd>{formatPercent(rule.weightPct, { digits: 0 })}</dd>
          </div>
        ))}
      </dl>
      <p>
        Gibt es keine Schlagzeilen zur Firma, zählen die Nachrichten neutral mit 50 Punkten. Fehlt
        einer der anderen drei Teile, zählen die übrigen mehr, und ein gutes Ergebnis wird etwas
        gesenkt. Für Risiko gibt es bis zu {MAX_RISK_PENALTY} Punkte Abzug.
      </p>
      <p>
        Ab {lowestTotalFor("stark")} Punkten heißt das Signal stark, ab {lowestTotalFor("mittel")}{" "}
        mittel, darunter schwach. Nach einem Kurssturz oder sehr schlechten Nachrichten ist
        höchstens mittel möglich. Das Signal beschreibt die Daten von heute und sagt nichts voraus.
      </p>
      <p>
        Oben steht die Aktie mit den meisten Punkten. Damit es abwechselt, kommt dieselbe Aktie
        frühestens nach {NO_REPEAT_DAYS} Tagen wieder, und auch Branchen wiederholen sich nur
        begrenzt.
      </p>
    </section>
  );
}
