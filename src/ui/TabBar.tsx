import type { Route } from "../data/useRoute.ts";
import { Icon, type IconName } from "./Icon.tsx";

const TABS: { route: Route & IconName; label: string }[] = [
  { route: "heute", label: "Heute" },
  { route: "news", label: "News" },
  { route: "depot", label: "Depot" },
];

interface Props {
  route: Route;
}

export function TabBar({ route }: Props) {
  return (
    <nav className="tabs" aria-label="Bereiche">
      {TABS.map((tab) => (
        <a
          key={tab.route}
          className="tabs__link"
          href={`#${tab.route}`}
          aria-current={route === tab.route ? "page" : undefined}
        >
          <Icon name={tab.route} size={24} />
          {tab.label}
        </a>
      ))}
    </nav>
  );
}
