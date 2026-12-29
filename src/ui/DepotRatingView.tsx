import type { DepotRating } from "../depot/types.ts";
import { formatNumber } from "../lib/format.ts";
import { RatingCheckRow } from "./RatingCheckRow.tsx";

interface Props {
  rating: DepotRating;
}

export function DepotRatingView({ rating }: Props) {
  return (
    <section className="section" aria-labelledby="rating-title">
      <h2 id="rating-title">Bewertung</h2>
      <p className="rating__verdict">
        {rating.score !== null && (
          <span className="rating__score">
            {formatNumber(rating.score, 0)} <small>von 100</small>
          </span>
        )}
        {rating.verdict}
      </p>
      <ul className="checks">
        {rating.checks.map((check) => (
          <RatingCheckRow key={check.key} check={check} />
        ))}
      </ul>
    </section>
  );
}
