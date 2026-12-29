import { useCallback, useState } from "react";
import { applyTheme, loadTheme, saveTheme, type Theme } from "../lib/theme.ts";

export function useTheme(): [Theme, (theme: Theme) => void] {
  const [theme, setState] = useState<Theme>(loadTheme);
  const setTheme = useCallback((next: Theme) => {
    setState(next);
    saveTheme(next);
    applyTheme(next);
  }, []);
  return [theme, setTheme];
}
