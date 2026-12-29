import type { NewsItem } from "../../shared/types.ts";
import { formatRelativeStamp } from "../lib/dates.ts";
import { toneOf } from "../lib/labels.ts";
import { ExternalLink } from "./ExternalLink.tsx";
import { Tone } from "./Tone.tsx";

interface Props {
  item: NewsItem;
}

export function Headline({ item }: Props) {
  const tone = toneOf(item.sentiment);
  return (
    <li className="headline">
      <ExternalLink url={item.url} lang={item.language}>
        {item.title}
      </ExternalLink>
      <p className="headline__meta">
        <span>{item.sourceName}</span>
        <time dateTime={item.publishedAt}>{formatRelativeStamp(item.publishedAt, new Date())}</time>
        <Tone direction={tone.direction} label={tone.label} />
      </p>
    </li>
  );
}
