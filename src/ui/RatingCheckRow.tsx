import type { Rating, RatingCheck } from "../depot/types.ts";
import { formatNumber } from "../lib/format.ts";
import { RATING_LABEL } from "../lib/labels.ts";
import { Icon, type IconName } from "./Icon.tsx";

const RATING_ICON: Record<Rating, IconName> = {
  gut: "check",
  okay: "flat",
  achtung: "warning",
  "keine-daten": "cross",
};

interface Props {
  check: RatingCheck;
}

export function RatingCheckRow({ check }: Props) {
  return (
    <li>
      <h3>{check.title}</h3>
      <p className={`verdict verdict--${check.rating}`}>
        <Icon name={RATING_ICON[check.rating]} size={18} />
        {RATING_LABEL[check.rating]}
        {check.score !== null && <span>{formatNumber(check.score, 0)} von 100</span>}
      </p>
      <p>{check.finding}</p>
      <p className="meta">Regel: {check.rule}</p>
    </li>
  );
}
