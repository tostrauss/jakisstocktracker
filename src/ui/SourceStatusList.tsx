import type { SourceStatus } from "../../shared/types.ts";
import { ExternalLink } from "./ExternalLink.tsx";
import { Icon } from "./Icon.tsx";

interface Props {
  sources: SourceStatus[];
}

export function SourceStatusList({ sources }: Props) {
  return (
    <section className="section" aria-labelledby="sources-title">
      <h2 id="sources-title">Quellen</h2>
      <ul className="sources">
        {sources.map((source) => (
          <li key={source.id}>
            <Icon name={source.ok ? "check" : "cross"} />
            <div>
              <ExternalLink url={source.url}>{source.name}</ExternalLink>
              <p className="meta">
                {source.ok
                  ? source.itemCount === 1
                    ? "Ein Eintrag"
                    : `${source.itemCount} Einträge`
                  : "Heute ausgefallen"}
              </p>
              {!source.ok && source.error && <p className="meta">Grund: {source.error}</p>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
