import { useCallback, useState } from "react";

/** "modern" is the default; "system" follows the device's light/dark setting. */
export type ThemeChoice = "modern" | "system" | "light" | "dark";

const CHOICES: readonly ThemeChoice[] = ["modern", "system", "light", "dark"];

function read(): ThemeChoice {
  try {
    const t = localStorage.getItem("theme") as ThemeChoice | null;
    return t && CHOICES.includes(t) ? t : "modern";
  } catch {
    return "modern";
  }
}

/** Per-viewer theme preference: html[data-theme] + localStorage (see the inline script in index.html). */
export function useTheme() {
  const [theme, setThemeState] = useState<ThemeChoice>(read);

  const setTheme = useCallback((next: ThemeChoice) => {
    setThemeState(next);
    if (next === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
    try {
      if (next === "modern") localStorage.removeItem("theme");
      else localStorage.setItem("theme", next);
    } catch {
      // Storage unavailable (private mode): the choice still applies for this visit.
    }
  }, []);

  return { theme, setTheme };
}
