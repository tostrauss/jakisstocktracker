import type { ImportResult } from "../data/useDepot.ts";
import { Icon } from "./Icon.tsx";

interface Props {
  result: ImportResult;
}

function plural(count: number, one: string, many: string): string {
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}

export function ImportMessage({ result }: Props) {
  if (result.status === "error") {
    return (
      <p className="field__error" role="alert">
        <Icon name="warning" size={18} />
        {result.message}
      </p>
    );
  }
  return (
    <div className="import__result" role="status">
      <p>
        <Icon name="check" size={18} />
        <span>
          {result.added === 0
            ? "Nichts Neues, das Depot war schon aktuell."
            : `${plural(result.added, "Wertpapierbuchung", "Wertpapierbuchungen")} eingelesen.`}{" "}
          {plural(result.ignoredCashRows, "Kontobewegung", "Kontobewegungen")} verworfen.
        </span>
      </p>
      {!result.stored && (
        <p>
          Der Speicher am Handy ist voll oder gesperrt. Das Depot ist nur da, bis du die App
          schließt.
        </p>
      )}
      {result.warnings.length > 0 && (
        <ul className="bullets">
          {result.warnings.map((warning, index) => (
            <li key={index}>{warning}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
