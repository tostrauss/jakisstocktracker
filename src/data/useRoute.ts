import { useEffect, useState } from "react";

export type Route = "heute" | "news" | "depot" | "einstellungen";

const ROUTES: Route[] = ["heute", "news", "depot", "einstellungen"];

function currentRoute(): Route {
  const name = window.location.hash.replace(/^#\/?/, "");
  return ROUTES.find((route) => route === name) ?? "heute";
}

/** Seiten liegen im Hash, damit die Zurück-Taste am Handy funktioniert. */
export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(currentRoute);
  useEffect(() => {
    const onChange = () => setRoute(currentRoute());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}
