import type { DailyReport } from "../../shared/types.ts";
import { AllHeadlines } from "./AllHeadlines.tsx";
import { SourceStatusList } from "./SourceStatusList.tsx";
import { StandLine } from "./StandLine.tsx";
import { TopicView } from "./TopicView.tsx";

interface Props {
  report: DailyReport;
  checking: boolean;
}

export function NewsScreen({ report, checking }: Props) {
  const withSummaries = report.summaryMode === "ki";
  return (
    <>
      <h1>News</h1>
      <StandLine generatedAt={report.generatedAt} checking={checking} />
      <div className="columns">
        <div className="columns__main">
          <section className="section" aria-labelledby="topics-title">
            <h2 id="topics-title">Das Wichtigste</h2>
            {!withSummaries && (
              <p>
                Schlagzeilen, nach Thema gebündelt. Zusammenfassungen brauchen den optionalen
                KI-Schlüssel.
              </p>
            )}
            {report.topics.length === 0 ? (
              <p>Heute hat sich kein Thema aus mehreren Schlagzeilen ergeben.</p>
            ) : (
              report.topics.map((topic, index) => (
                <TopicView
                  key={index}
                  topic={topic}
                  news={report.news}
                  withSummary={withSummaries}
                />
              ))
            )}
          </section>
          <AllHeadlines news={report.news} />
        </div>
        <div className="columns__side">
          <SourceStatusList sources={report.sources} />
        </div>
      </div>
    </>
  );
}
