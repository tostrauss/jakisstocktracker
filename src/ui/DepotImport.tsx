import { useId, useState, type ChangeEvent } from "react";
import type { ImportResult } from "../data/useDepot.ts";
import { Icon } from "./Icon.tsx";
import { ImportMessage } from "./ImportMessage.tsx";

interface Props {
  onImport: (text: string) => ImportResult;
  /** Meldet Probleme, bevor überhaupt etwas eingelesen wurde. */
  onProblem: (message: string) => void;
  /** Meldung, die bei der Schaltfläche stehen soll. */
  result: ImportResult | null;
  /** true, solange noch kein Depot eingelesen ist. */
  first: boolean;
}

/** Ein Export mit Zehntausenden Buchungen bleibt weit darunter. */
const MAX_BYTES = 20 * 1024 * 1024;

/** Je nach Handy und App heißt eine CSV-Datei anders, sonst ist sie in der Auswahl ausgegraut. */
const ACCEPT = [
  ".csv",
  "text/csv",
  "text/comma-separated-values",
  "text/plain",
  "application/csv",
  "application/vnd.ms-excel",
  "application/octet-stream",
].join(",");

export function DepotImport({ onImport, onProblem, result, first }: Props) {
  const [pasted, setPasted] = useState("");
  const id = useId();

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Leeren, damit dieselbe Datei noch einmal gewählt werden kann.
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_BYTES) {
      onProblem("Die Datei ist zu groß für einen Transaktionsexport.");
      return;
    }
    try {
      onImport(await file.text());
    } catch {
      onProblem("Das Handy gibt die Datei nicht frei. Sichere sie zuerst unter Dateien.");
    }
  }

  function readPasted() {
    if (onImport(pasted).status === "ok") setPasted("");
  }

  return (
    <div className="import">
      {!first && (
        <p>
          Neue Käufe? Lies einen frischen Export ein. Was schon da ist, wird nicht doppelt gezählt.
        </p>
      )}
      <input
        id={`${id}-file`}
        className="visually-hidden"
        type="file"
        accept={ACCEPT}
        onChange={(event) => void readFile(event)}
      />
      <label
        className={first ? "button button--wide" : "button button--quiet"}
        htmlFor={`${id}-file`}
      >
        CSV-Datei auswählen
      </label>
      {result !== null && <ImportMessage result={result} />}

      <details className="fold fold--inline">
        <summary>
          Datei lässt sich nicht auswählen?
          <Icon name="chevron" />
        </summary>
        <div className="fold__body">
          <label htmlFor={`${id}-text`}>
            Öffne die Datei, kopiere den ganzen Text und füge ihn hier ein.
          </label>
          <textarea
            id={`${id}-text`}
            rows={5}
            value={pasted}
            onChange={(event) => setPasted(event.target.value)}
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
          />
          <button
            type="button"
            className="button button--quiet"
            disabled={pasted.trim() === ""}
            onClick={readPasted}
          >
            Text einlesen
          </button>
        </div>
      </details>
    </div>
  );
}
