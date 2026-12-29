import { useState } from "react";
import type { DepotController, ImportResult } from "../data/useDepot.ts";
import { focusHeading } from "../lib/focusHeading.ts";
import { persistStorage } from "../lib/persistStorage.ts";
import { AllocationChart } from "./AllocationChart.tsx";
import { ClosedPositions } from "./ClosedPositions.tsx";
import { DeleteDepot } from "./DeleteDepot.tsx";
import { DepotGuide } from "./DepotGuide.tsx";
import { DepotImport } from "./DepotImport.tsx";
import { DepotRatingView } from "./DepotRatingView.tsx";
import { DepotTotals } from "./DepotTotals.tsx";
import { ImportMessage } from "./ImportMessage.tsx";
import { Notice } from "./Notice.tsx";
import { PositionList } from "./PositionList.tsx";
import { PrivacyNote } from "./PrivacyNote.tsx";

interface Props {
  controller: DepotController;
  /** false bei Beispieldaten oder ohne Tagesbericht: dann gibt es keine aktuellen Kurse. */
  hasQuotes: boolean;
}

export function DepotScreen({ controller, hasQuotes }: Props) {
  const { depot, snapshot, storedDataCorrupt } = controller;
  const [result, setResult] = useState<ImportResult | null>(null);
  /** Nach dem ersten Einlesen wechselt die Seite, dann gehört die Meldung nach oben. */
  const [resultOnTop, setResultOnTop] = useState(false);

  function showTop() {
    window.scrollTo(0, 0);
    focusHeading();
  }

  function importCsv(text: string): ImportResult {
    const next = controller.importCsv(text);
    const switchesPage = snapshot === null && next.status === "ok";
    setResult(next);
    setResultOnTop(switchesPage);
    if (next.status === "ok" && next.stored) void persistStorage();
    if (switchesPage) showTop();
    return next;
  }

  function showProblem(message: string) {
    setResult({ status: "error", message });
    setResultOnTop(false);
  }

  function deleteDepot() {
    setResult(null);
    controller.clear();
    showTop();
  }

  if (depot === null || snapshot === null) {
    return (
      <>
        <h1>Dein Depot</h1>
        {storedDataCorrupt && (
          <Notice title="Das gespeicherte Depot ist unlesbar" role="alert">
            <p>Lies den Transaktionsexport noch einmal ein, dann ist alles wieder da.</p>
          </Notice>
        )}
        <DepotGuide />
        <DepotImport onImport={importCsv} onProblem={showProblem} result={result} first />
        <PrivacyNote />
      </>
    );
  }

  return (
    <>
      <h1>Dein Depot</h1>
      {resultOnTop && result !== null && <ImportMessage result={result} />}
      <DepotTotals snapshot={snapshot} transactions={depot.transactions} hasQuotes={hasQuotes} />
      <div className="columns">
        <div className="columns__main">
          <PositionList
            holdings={snapshot.holdings}
            onSetPrice={controller.setManualPrice}
            onClearPrice={controller.clearManualPrice}
            manualPrices={depot.manualPrices}
          />
          <DepotRatingView rating={snapshot.rating} />
        </div>
        <div className="columns__side">
          <AllocationChart allocation={snapshot.allocation} />
          <ClosedPositions holdings={snapshot.closed} />
          <section className="section" aria-labelledby="data-title">
            <h2 id="data-title">Depotdaten</h2>
            <DepotImport
              onImport={importCsv}
              onProblem={showProblem}
              result={resultOnTop ? null : result}
              first={false}
            />
            <PrivacyNote />
            <DeleteDepot onDelete={deleteDepot} />
          </section>
        </div>
      </div>
    </>
  );
}
