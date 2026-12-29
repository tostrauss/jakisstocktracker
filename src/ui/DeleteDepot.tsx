import { useEffect, useRef, useState } from "react";

interface Props {
  onDelete: () => void;
}

export function DeleteDepot({ onDelete }: Props) {
  const [asking, setAsking] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);

  useEffect(() => {
    if (wasAsking.current && !asking) opener.current?.focus();
    wasAsking.current = asking;
  }, [asking]);

  if (!asking) {
    return (
      <button
        ref={opener}
        type="button"
        className="button button--danger"
        onClick={() => setAsking(true)}
      >
        Depot vom Handy löschen
      </button>
    );
  }
  return (
    <div className="confirm" role="group" aria-label="Löschen bestätigen">
      <p>
        <b>Depot und eigene Kurse wirklich vom Handy löschen?</b> Bei Trade Republic ändert sich
        nichts. Du kannst den Export jederzeit wieder einlesen.
      </p>
      <div className="confirm__buttons">
        <button type="button" className="button button--danger" onClick={onDelete}>
          Ja, löschen
        </button>
        <button type="button" className="button button--quiet" autoFocus onClick={() => setAsking(false)}>
          Behalten
        </button>
      </div>
    </div>
  );
}
