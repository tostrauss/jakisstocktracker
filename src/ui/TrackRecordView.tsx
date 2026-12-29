import { useMemo, useState } from "react";
import type { PickHistoryEntry } from "../../shared/types.ts";
import { formatPercent, formatPoints } from "../lib/format.ts";
import { buildTrackRecord, MIN_PICKS_FOR_HIT_RATE } from "../lib/trackRecord.ts";
import { TrackRows } from "./TrackRows.tsx";

interface Props {
  history: PickHistoryEntry[];
  reportDate: string;
}

const FIRST_ROWS = 6;

export function TrackRecordView({ history, reportDate }: Props) {
  const record = useMemo(() => buildTrackRecord(history, reportDate), [history, reportDate]);
  const [showAll, setShowAll] = useState(false);

  return (
    <section className="section" aria-labelledby="record-title">
      <h2 id="record-title">Was aus früheren Tagesaktien wurde</h2>
      {record.rows.length === 0 ? (
        <p>Noch gibt es keine. Ab morgen siehst du hier, wie sich die Auswahl geschlagen hat.</p>
      ) : (
        <>
          <p>
            Verglichen wird mit dem S&amp;P 500, also den 500 größten Firmen der USA (ETF SPY). Plus
            heißt besser als der Index, Minus schlechter, gemessen in Prozentpunkten (Pp.).
          </p>
          <TrackRows rows={showAll ? record.rows : record.rows.slice(0, FIRST_ROWS)} />
          {record.rows.length > FIRST_ROWS && (
            <button
              type="button"
              className="button button--quiet"
              aria-expanded={showAll}
              onClick={() => setShowAll((shown) => !shown)}
            >
              {showAll ? "Weniger anzeigen" : `Alle ${record.rows.length} anzeigen`}
            </button>
          )}
          <p className="record__sum">
            {record.hitRatePct === null
              ? `Eine Trefferquote gibt es erst ab ${MIN_PICKS_FOR_HIT_RATE} ausgewerteten Tagesaktien. Bisher sind es ${record.evaluated}.`
              : `${record.ahead} von ${record.evaluated} lagen vor dem S&P 500, das sind ${formatPercent(record.hitRatePct, { digits: 0 })}.`}
            {record.hitRatePct !== null &&
              record.averageDiffPp !== null &&
              ` Im Schnitt beträgt der Abstand ${formatPoints(record.averageDiffPp)}`}
          </p>
        </>
      )}
    </section>
  );
}
