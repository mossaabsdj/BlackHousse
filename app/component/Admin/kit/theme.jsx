"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ADMIN_THEMES, ADMIN_THEME_KEY, DEFAULT_ADMIN_THEME } from "./themeConfig";

export { ADMIN_THEMES };

const isKnown = (id) => ADMIN_THEMES.some((th) => th.id === id);

function readSavedTheme() {
  try {
    const saved = localStorage.getItem(ADMIN_THEME_KEY);
    return isKnown(saved) ? saved : DEFAULT_ADMIN_THEME;
  } catch {
    return DEFAULT_ADMIN_THEME;
  }
}

const ThemeContext = createContext({ theme: DEFAULT_ADMIN_THEME, setTheme: () => {} });

/**
 * Holds the admin colour theme, persists it in localStorage and applies it on
 * <html data-admin-theme> so portals (dialogs, menus, toasts) follow it too.
 */
export function AdminThemeProvider({ children }) {
  // Lazy read: the theme is not part of the server markup → no hydration mismatch.
  const [theme, setThemeState] = useState(() =>
    typeof window === "undefined" ? DEFAULT_ADMIN_THEME : readSavedTheme()
  );

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-admin-theme", theme);
    // Leaving the admin (client navigation): the public site keeps its own colours.
    return () => root.removeAttribute("data-admin-theme");
  }, [theme]);

  // Several admin tabs stay in sync.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === ADMIN_THEME_KEY && isKnown(e.newValue)) setThemeState(e.newValue);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setTheme = useCallback((id) => {
    if (!isKnown(id)) return;
    setThemeState(id);
    try {
      localStorage.setItem(ADMIN_THEME_KEY, id);
    } catch {}
  }, []);

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useAdminTheme = () => useContext(ThemeContext);
