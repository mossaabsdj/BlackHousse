// Plain module (no "use client"): importable from server components (admin layout).

/**
 * Admin colour themes. Palettes live in app/globals.css (html[data-admin-theme="…"]);
 * `swatch` is only used for the picker preview.
 */
export const ADMIN_THEMES = [
  { id: "orange", swatch: "#ea580c", defaultLabel: "Orange" },
  { id: "red", swatch: "#dc2626", defaultLabel: "Rouge ketchup" },
  { id: "amber", swatch: "#d97706", defaultLabel: "Moutarde" },
  { id: "brown", swatch: "#9a5730", defaultLabel: "Chocolat" },
  { id: "cyan", swatch: "#0891b2", defaultLabel: "Cyan" },
  { id: "blue", swatch: "#2563eb", defaultLabel: "Bleu" },
  { id: "green", swatch: "#059669", defaultLabel: "Vert" },
  { id: "purple", swatch: "#7c3aed", defaultLabel: "Violet" },
];

export const ADMIN_THEME_KEY = "blackhousse:adminTheme";
export const DEFAULT_ADMIN_THEME = "orange";

/** Runs before first paint in the admin layout: no colour flash after a refresh. */
export const ADMIN_THEME_BOOT_SCRIPT = `(function(){var d=${JSON.stringify(DEFAULT_ADMIN_THEME)};try{var t=localStorage.getItem(${JSON.stringify(
  ADMIN_THEME_KEY
)});var ok=${JSON.stringify(ADMIN_THEMES.map((th) => th.id))};document.documentElement.setAttribute("data-admin-theme",ok.indexOf(t)>-1?t:d);}catch(e){document.documentElement.setAttribute("data-admin-theme",d);}})();`;
