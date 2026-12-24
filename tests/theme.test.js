import test from "node:test";
import assert from "node:assert/strict";

const {
  DARK_CLASS,
  THEME_STORAGE_KEY,
  applyTheme,
  normalizeThemeMode,
  readStoredTheme,
  resolveTheme,
  storeTheme
} = await import("../js/utils/theme.js");

/**
 * @param {Record<string, string>} [initial]
 */
function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return /** @type {any} */ ({
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
    dump: () => Object.fromEntries(data)
  });
}

function fakeRoot() {
  const classes = new Set();
  return /** @type {any} */ ({
    classes,
    classList: {
      toggle: (name, force) => {
        if (force) classes.add(name);
        else classes.delete(name);
      },
      contains: (name) => classes.has(name)
    }
  });
}

test("normalizeThemeMode accepts known modes and falls back to system", () => {
  assert.equal(normalizeThemeMode("light"), "light");
  assert.equal(normalizeThemeMode("dark"), "dark");
  assert.equal(normalizeThemeMode("system"), "system");
  assert.equal(normalizeThemeMode("purple"), "system");
  assert.equal(normalizeThemeMode(null), "system");
  assert.equal(normalizeThemeMode(undefined), "system");
});

test("resolveTheme follows the OS only in system mode", () => {
  assert.equal(resolveTheme("dark", false), "dark");
  assert.equal(resolveTheme("light", true), "light");
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("system", false), "light");
});

test("readStoredTheme and storeTheme round-trip through storage", () => {
  const storage = fakeStorage();
  assert.equal(readStoredTheme(storage), "system");

  storeTheme("dark", storage);
  assert.equal(storage.dump()[THEME_STORAGE_KEY], "dark");
  assert.equal(readStoredTheme(storage), "dark");

  storeTheme("light", storage);
  assert.equal(readStoredTheme(storage), "light");
});

test("readStoredTheme survives a throwing storage", () => {
  const storage = /** @type {any} */ ({
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    }
  });

  assert.equal(readStoredTheme(storage), "system");
  assert.doesNotThrow(() => storeTheme("dark", storage));
});

test("applyTheme toggles the dark class and theme-color meta", () => {
  const root = fakeRoot();
  const meta = /** @type {any} */ ({
    content: "",
    setAttribute: (name, value) => (meta.content = value)
  });

  assert.equal(applyTheme("dark", { root, metaThemeColor: meta }), "dark");
  assert.ok(root.classList.contains(DARK_CLASS));
  assert.equal(meta.content, "#0f172a");

  assert.equal(applyTheme("light", { root, metaThemeColor: meta }), "light");
  assert.equal(root.classList.contains(DARK_CLASS), false);
  assert.equal(meta.content, "#0284c7");
});

test("applyTheme resolves system mode against the OS preference", () => {
  const root = fakeRoot();

  assert.equal(applyTheme("system", { root, prefersDark: true }), "dark");
  assert.ok(root.classList.contains(DARK_CLASS));

  assert.equal(applyTheme("system", { root, prefersDark: false }), "light");
  assert.equal(root.classList.contains(DARK_CLASS), false);
});
