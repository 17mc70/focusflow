import { useEffect, useState } from "react";

/** 三套设色:花青(默认) / 水墨 / 浅绛 */
export const THEMES = [
  { id: "huaqing", label: "花青" },
  { id: "shuimo", label: "水墨" },
  { id: "qianjiang", label: "浅绛" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

const STORAGE_KEY = "ff-theme";

function readTheme(): ThemeId {
  const raw = localStorage.getItem(STORAGE_KEY);
  return THEMES.some((t) => t.id === raw) ? (raw as ThemeId) : "huaqing";
}

/** 设色即 html[data-theme],花青为无属性的默认态 */
export function useTheme() {
  const [theme, setTheme] = useState<ThemeId>(readTheme);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "huaqing") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
    localStorage.setItem(STORAGE_KEY, theme);
  }, [theme]);

  return { theme, setTheme };
}
