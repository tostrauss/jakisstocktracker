interface Props {
  warnings: string[];
}

export function MissingData({ warnings }: Props) {
  if (warnings.length === 0) return null;
  return (
    <section className="section" aria-labelledby="missing-title">
      <h2 id="missing-title">Hinweise zu den Daten</h2>
      <ul className="bullets">
        {warnings.map((warning, index) => (
          <li key={index}>{warning}</li>
        ))}
      </ul>
    </section>
  );
}
