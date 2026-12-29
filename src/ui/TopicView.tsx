import type { NewsItem, NewsTopic } from "../../shared/types.ts";
import { toneOf } from "../lib/labels.ts";
import { HeadlineList } from "./HeadlineList.tsx";
import { Icon } from "./Icon.tsx";
import { Tone } from "./Tone.tsx";

interface Props {
  topic: NewsTopic;
  news: NewsItem[];
  withSummary: boolean;
}

export function TopicView({ topic, news, withSummary }: Props) {
  const items = news.filter((item) => topic.newsIds.includes(item.id));
  const tone = toneOf(topic.sentiment);
  const showSummary = withSummary && topic.summary !== null;

  return (
    <article className="topic">
      <h3>{topic.headline}</h3>
      <p className="topic__tone">
        <Tone direction={tone.direction} label={tone.label} />
      </p>
      {showSummary && <p>{topic.summary}</p>}
      {withSummary && topic.whyItMatters !== null && (
        <p>
          <b>Warum das zählt:</b> {topic.whyItMatters}
        </p>
      )}
      {items.length > 0 &&
        (showSummary ? (
          <details className="fold fold--inline">
            <summary>
              {items.length === 1 ? "Eine Schlagzeile" : `${items.length} Schlagzeilen`} dazu
              <Icon name="chevron" />
            </summary>
            <div className="fold__body">
              <HeadlineList items={items} />
            </div>
          </details>
        ) : (
          <HeadlineList items={items} />
        ))}
    </article>
  );
}
