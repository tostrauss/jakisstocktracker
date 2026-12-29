import type { DailyPick, NewsItem } from "../../shared/types.ts";
import { GROUP_LABEL } from "../lib/labels.ts";
import { AnalystSplit } from "./AnalystSplit.tsx";
import { CopyIsin } from "./CopyIsin.tsx";
import { HeadlineList } from "./HeadlineList.tsx";
import { KeyFigures } from "./KeyFigures.tsx";
import { PickFacts } from "./PickFacts.tsx";
import { ReasonsAccount } from "./ReasonsAccount.tsx";
import { ScoreTable } from "./ScoreTable.tsx";

interface Props {
  pick: DailyPick;
  news: NewsItem[];
}

export function PickSheet({ pick, news }: Props) {
  const related = news.filter((item) => pick.newsIds.includes(item.id));
  const weak = pick.signal === "schwach";
  const about = [...pick.groups.map((group) => GROUP_LABEL[group]), pick.sector, pick.country]
    .filter((entry) => entry !== "")
    .join(", ");

  return (
    <section className="section pick" aria-labelledby="pick-title">
      <h2 id="pick-title">{weak ? "Heute überzeugt kein Kandidat" : "Aktie des Tages"}</h2>
      {weak && <p>Das hier ist nur die beste Aktie der Liste, kein starkes Ergebnis.</p>}

      <h3 className="pick__name">
        <span className={`marker marker--${pick.signal}`}>{pick.name}</span>
      </h3>
      <p className="meta">{about}</p>
      <CopyIsin isin={pick.isin} />
      <PickFacts pick={pick} />
      <p className="meta pick__notice">
        Die Auswahl ist für alle gleich und entsteht nach festen Regeln aus öffentlichen Daten. Sie
        ist keine persönliche Anlageberatung, und du kannst Geld verlieren.
      </p>

      <ReasonsAccount pros={pick.pros} cons={pick.cons} />
      <ScoreTable stock={pick} />
      <AnalystSplit view={pick.analyst} />
      <KeyFigures metrics={pick.metrics} />
      {related.length > 0 && (
        <div className="block">
          <h3>Schlagzeilen dazu</h3>
          <HeadlineList items={related} />
        </div>
      )}
    </section>
  );
}
