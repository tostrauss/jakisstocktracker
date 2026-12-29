import type { DailyReport } from "../../shared/types.ts";
import { formatLongDay } from "../lib/dates.ts";
import { MissingData } from "./MissingData.tsx";
import { MoodLine } from "./MoodLine.tsx";
import { NoPick } from "./NoPick.tsx";
import { PickSheet } from "./PickSheet.tsx";
import { RunnersUp } from "./RunnersUp.tsx";
import { TrackRecordView } from "./TrackRecordView.tsx";

interface Props {
  report: DailyReport;
  checking: boolean;
}

export function TodayScreen({ report, checking }: Props) {
  return (
    <>
      <h1>{formatLongDay(report.date)}</h1>
      <MoodLine mood={report.marketMood} generatedAt={report.generatedAt} checking={checking} />
      <div className="columns">
        <div className="columns__main">
          {report.pick === null ? <NoPick /> : <PickSheet pick={report.pick} news={report.news} />}
        </div>
        <div className="columns__side">
          {report.runnersUp.length > 0 && <RunnersUp stocks={report.runnersUp} />}
          <TrackRecordView history={report.history} reportDate={report.date} />
          {!report.demo && <MissingData warnings={report.warnings} />}
        </div>
      </div>
    </>
  );
}
