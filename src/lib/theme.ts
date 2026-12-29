import { readText, removeKey, writeText } from "./storage.ts";

export type Theme = "system" | "hell" | "dunkel";

const KEY = "darstellung";
const COLORS = { hell: "#f1f4f4", dunkel: "#172027" } as const;

export function loadTheme(): Theme {
  const stored = readText(KEY);
  return stored === "hell" || stored === "dunkel" ? stored : "system";
}

export function saveTheme(theme: Theme): void {
  if (theme === "system") removeKey(KEY);
  else writeText(KEY, theme);
}

/** Setzt das Farbschema und die Farbe der Browserleiste. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme === "hell" ? "light" : "dark";

  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const native = meta.media.includes("dark") ? "dunkel" : "hell";
    meta.content = COLORS[theme === "system" ? native : theme];
  }
}
