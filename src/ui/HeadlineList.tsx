import type { NewsItem } from "../../shared/types.ts";
import { Headline } from "./Headline.tsx";

interface Props {
  items: NewsItem[];
}

export function HeadlineList({ items }: Props) {
  return (
    <ul className="headlines">
      {items.map((item) => (
        <Headline key={item.id} item={item} />
      ))}
    </ul>
  );
}
