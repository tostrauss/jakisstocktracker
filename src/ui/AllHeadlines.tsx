import { useMemo, useState } from "react";
import type { NewsItem } from "../../shared/types.ts";
import { HeadlineList } from "./HeadlineList.tsx";
import { SourceFilter } from "./SourceFilter.tsx";

interface Props {
  news: NewsItem[];
}

const PAGE = 15;

export function AllHeadlines({ news }: Props) {
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);

  const sorted = useMemo(
    () => [...news].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)),
    [news],
  );
  const items = sourceId === null ? sorted : sorted.filter((item) => item.sourceId === sourceId);
  const rest = items.length - limit;

  function filterBy(next: string | null) {
    setSourceId(next);
    setLimit(PAGE);
  }

  return (
    <section className="section" aria-labelledby="headlines-title">
      <h2 id="headlines-title">Alle Schlagzeilen</h2>
      {news.length === 0 ? (
        <p>Heute hat keine Quelle Schlagzeilen geliefert.</p>
      ) : (
        <>
          <SourceFilter news={news} selected={sourceId} onSelect={filterBy} />
          <HeadlineList items={items.slice(0, limit)} />
          {rest > 0 && (
            <button
              type="button"
              className="button button--quiet"
              onClick={() => setLimit((current) => current + PAGE)}
            >
              {rest === 1 ? "Noch eine anzeigen" : `${Math.min(rest, PAGE)} weitere anzeigen`}
            </button>
          )}
        </>
      )}
    </section>
  );
}
