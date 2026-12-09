import { useCallback, useState } from "react";

export type ThemeChoice = "system" | "light" | "dark";

function read(): ThemeChoice {
  try {
    const t = localStorage.getItem("theme");
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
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
      if (next === "system") localStorage.removeItem("theme");
      else localStorage.setItem("theme", next);
    } catch {
      // Storage unavailable (private mode): the choice still applies for this visit.
    }
  }, []);

  return { theme, setTheme };
}
