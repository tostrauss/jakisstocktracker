interface Props {
  pros: string[];
  cons: string[];
}

function Side({ title, reasons, empty }: { title: string; reasons: string[]; empty: string }) {
  return (
    <div className="account__side">
      <h3>{title}</h3>
      <ul>
        {reasons.length === 0 ? (
          <li>{empty}</li>
        ) : (
          reasons.map((reason, index) => <li key={index}>{reason}</li>)
        )}
      </ul>
    </div>
  );
}

/** Gegenüberstellung wie auf einem T-Konto: beide Seiten sind gleich breit und gleich laut. */
export function ReasonsAccount({ pros, cons }: Props) {
  return (
    <div className="account">
      <Side title="Spricht dafür" reasons={pros} empty="In den Daten steht nichts Auffälliges." />
      <Side title="Spricht dagegen" reasons={cons} empty="In den Daten steht nichts Auffälliges." />
    </div>
  );
}
