import type { FailureReason } from "../data/loadReport.ts";

const TEXT: Record<FailureReason, { title: string; hint: string }> = {
  offline: {
    title: "Keine Verbindung",
    hint: "Auf diesem Handy liegen noch keine Tagesdaten. Geh online und lade noch einmal.",
  },
  server: {
    title: "Der Server antwortet nicht richtig",
    hint: "Das liegt nicht an deinem Handy. Versuch es in ein paar Minuten noch einmal.",
  },
  broken: {
    title: "Die Tagesdaten sind beschädigt",
    hint: "Lade noch einmal. Bleibt es dabei, sag deinem Bruder Bescheid, dann muss der Tageslauf neu starten.",
  },
  version: {
    title: "Die App ist nicht aktuell",
    hint: "Die Daten passen nicht zu dieser Version. Schließ die App ganz und öffne sie neu.",
  },
  missing: {
    title: "Der Tagesbericht fehlt gerade",
    hint: "Auf diesem Handy ist auch kein älterer mehr gespeichert. Lade später noch einmal oder sag deinem Bruder Bescheid.",
  },
  "no-data": {
    title: "Es gibt noch keine Tagesdaten",
    hint: "Der erste Tageslauf fehlt noch. Schau später wieder vorbei.",
  },
};

interface Props {
  reason: FailureReason;
  onRetry: () => void;
}

export function FailureState({ reason, onRetry }: Props) {
  const { title, hint } = TEXT[reason];
  return (
    <section className="state" role="alert">
      <h1>{title}</h1>
      <p>{hint}</p>
      <button type="button" className="button" onClick={onRetry}>
        Noch einmal laden
      </button>
    </section>
  );
}
