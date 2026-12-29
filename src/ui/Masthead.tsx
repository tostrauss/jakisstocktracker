import type { Route } from "../data/useRoute.ts";
import { Icon } from "./Icon.tsx";
import { TabBar } from "./TabBar.tsx";

interface Props {
  /** null vor der Freigabe mit dem Code: dann gibt es nichts zu wechseln. */
  route: Route | null;
}

export function Masthead({ route }: Props) {
  return (
    <header className="masthead">
      <p className="masthead__name">Jakis Stock Tracker</p>
      {route !== null && (
        <>
          <TabBar route={route} />
          <a
            className="icon-button"
            href="#einstellungen"
            aria-current={route === "einstellungen" ? "page" : undefined}
          >
            <Icon name="settings" size={24} label="Einstellungen" />
          </a>
        </>
      )}
    </header>
  );
}
