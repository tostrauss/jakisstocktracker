import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
}

/** Fängt Fehler beim Anzeigen ab, damit nie eine leere Seite stehen bleibt. */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="state" role="alert">
        <h1>Diese Seite lässt sich nicht anzeigen</h1>
        <p>Lade die App neu. Dein gespeichertes Depot bleibt dabei erhalten.</p>
        <button type="button" className="button" onClick={() => window.location.reload()}>
          App neu laden
        </button>
      </section>
    );
  }
}
