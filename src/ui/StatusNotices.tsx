import type { DailyReport } from "../../shared/types.ts";
import { useOnline } from "../data/useOnline.ts";
import type { Route } from "../data/useRoute.ts";
import { formatLongDay, formatStamp, isStale } from "../lib/dates.ts";
import { Notice } from "./Notice.tsx";

interface Props {
  report: DailyReport;
  route: Route;
  /** Solange noch ein neuerer Bericht kommen kann, wäre "keine neuen Daten" ein Fehlalarm. */
  checking: boolean;
}

/** Was man über die Daten wissen muss, bevor man sie liest. */
export function StatusNotices({ report, route, checking }: Props) {
  const online = useOnline();
  if (report.demo && route === "depot") {
    return (
      <Notice title="Noch keine echten Kurse">
        <p>
          Dein Depot zeigt deine eigenen Buchungen. Alles unter Heute und News ist bis zum ersten
          Tageslauf erfunden.
        </p>
      </Notice>
    );
  }
  if (report.demo) {
    return (
      <Notice title="Alles hier ist erfunden">
        <p>
          Firmen, Kurse und Nachrichten sind Beispiele. Echte Daten kommen mit dem ersten Tageslauf.
        </p>
      </Notice>
    );
  }
  return (
    <>
      {!online && (
        <Notice title="Du bist offline" role="status">
          <p>Du siehst den Stand vom {formatStamp(report.generatedAt)}.</p>
        </Notice>
      )}
      {!checking && isStale(report.date, new Date()) && (
        <Notice title="Seit Tagen keine neuen Daten">
          <p>
            Der letzte Tageslauf war am {formatLongDay(report.date)}. Seither ist er ausgefallen. Sag
            deinem Bruder Bescheid.
          </p>
        </Notice>
      )}
    </>
  );
}
