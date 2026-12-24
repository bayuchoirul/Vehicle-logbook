/**
 * Theme handling: light, dark, or follow the OS. The resolved theme is applied
 * as a `dark` class on `<html>` so Tailwind's `dark:` variant can key off it.
 *
 * @module utils/theme
 */

export const THEME_STORAGE_KEY = "vehicle-logbook-theme";
export const THEME_MODES = /** @type {const} */ (["light", "dark", "system"]);
export const DARK_CLASS = "dark";

/**
 * @typedef {"light" | "dark" | "system"} ThemeMode
 */

/**
 * @param {unknown} value
 * @returns {ThemeMode}
 */
export function normalizeThemeMode(value) {
  return THEME_MODES.includes(/** @type {any} */ (value)) ? /** @type {ThemeMode} */ (value) : "system";
}

/**
 * @param {ThemeMode} mode
 * @param {boolean} prefersDark
 * @returns {"light" | "dark"}
 */
export function resolveTheme(mode, prefersDark) {
  if (mode === "dark") return "dark";
  if (mode === "light") return "light";
  return prefersDark ? "dark" : "light";
}

/**
 * @param {Storage | undefined} [storage]
 * @returns {ThemeMode}
 */
export function readStoredTheme(storage = safeStorage()) {
  try {
    return normalizeThemeMode(storage?.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

/**
 * @param {ThemeMode} mode
 * @param {Storage | undefined} [storage]
 * @returns {void}
 */
export function storeTheme(mode, storage = safeStorage()) {
  try {
    storage?.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    /* private mode or quota: the theme still applies for this session */
  }
}

/**
 * @returns {Storage | undefined}
 */
function safeStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Applies the resolved theme to the document root.
 *
 * @param {ThemeMode} mode
 * @param {{
 *   root?: Element | null,
 *   prefersDark?: boolean,
 *   metaThemeColor?: Element | null
 * }} [options]
 * @returns {"light" | "dark"}
 */
export function applyTheme(mode, options = {}) {
  const root = options.root ?? globalThis.document?.documentElement ?? null;
  const resolved = resolveTheme(mode, Boolean(options.prefersDark));

  root?.classList.toggle(DARK_CLASS, resolved === "dark");
  options.metaThemeColor?.setAttribute("content", resolved === "dark" ? "#0f172a" : "#0284c7");

  return resolved;
}

/**
 * Wires a toggle button: each click flips between light and dark and persists
 * the explicit choice. Keeps following the OS until the user picks a side.
 *
 * @param {{
 *   button: HTMLElement | null,
 *   root?: Element | null,
 *   storage?: Storage,
 *   matchMedia?: typeof window.matchMedia,
 *   metaThemeColor?: Element | null,
 *   onChange?: (resolved: "light" | "dark") => void
 * }} params
 * @returns {() => void} teardown
 */
export function initThemeToggle({
  button,
  root = globalThis.document?.documentElement ?? null,
  storage = safeStorage(),
  matchMedia = globalThis.window?.matchMedia?.bind(globalThis.window),
  metaThemeColor = null,
  onChange
}) {
  const query = matchMedia?.("(prefers-color-scheme: dark)") ?? null;
  let mode = readStoredTheme(storage);

  const paint = () => {
    const resolved = applyTheme(mode, {
      root,
      prefersDark: Boolean(query?.matches),
      metaThemeColor
    });
    button?.setAttribute("aria-pressed", String(resolved === "dark"));
    button?.setAttribute("data-theme", resolved);
    onChange?.(resolved);
    return resolved;
  };

  const handleClick = () => {
    mode = paint() === "dark" ? "light" : "dark";
    storeTheme(mode, storage);
    paint();
  };

  const handleSystemChange = () => {
    if (mode === "system") paint();
  };

  paint();
  button?.addEventListener("click", handleClick);
  query?.addEventListener("change", handleSystemChange);

  return () => {
    button?.removeEventListener("click", handleClick);
    query?.removeEventListener("change", handleSystemChange);
  };
}
