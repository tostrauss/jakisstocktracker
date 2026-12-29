import type { NewsItem } from "../../shared/types.ts";

interface Props {
  news: NewsItem[];
  /** null heißt alle Quellen. */
  selected: string | null;
  onSelect: (sourceId: string | null) => void;
}

export function SourceFilter({ news, selected, onSelect }: Props) {
  const sources = new Map<string, { name: string; count: number }>();
  for (const item of news) {
    const entry = sources.get(item.sourceId) ?? { name: item.sourceName, count: 0 };
    entry.count += 1;
    sources.set(item.sourceId, entry);
  }
  const options = [
    { id: null, name: "Alle", count: news.length },
    ...[...sources].map(([id, entry]) => ({ id, ...entry })),
  ];

  return (
    <div className="filter" role="group" aria-label="Nach Quelle filtern">
      {options.map((option) => (
        <button
          key={option.id ?? "alle"}
          type="button"
          aria-pressed={selected === option.id}
          onClick={() => onSelect(option.id)}
        >
          {option.name} <span>{option.count}</span>
        </button>
      ))}
    </div>
  );
}
