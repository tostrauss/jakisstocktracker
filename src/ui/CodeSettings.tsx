interface Props {
  stored: boolean;
  onForget: () => void;
}

export function CodeSettings({ stored, onForget }: Props) {
  return (
    <section className="section" aria-labelledby="code-title">
      <h2 id="code-title">Familiencode</h2>
      <p>
        {stored
          ? "Der Code ist auf diesem Handy gespeichert."
          : "Der Code ist nicht gespeichert. Beim nächsten Öffnen brauchst du ihn wieder."}
      </p>
      <button type="button" className="button button--quiet" onClick={onForget}>
        {stored ? "Code vergessen und sperren" : "Jetzt sperren"}
      </button>
    </section>
  );
}
