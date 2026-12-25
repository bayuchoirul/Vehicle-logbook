import test from "node:test";
import assert from "node:assert/strict";
import {
  LANGS,
  LANG_STORAGE_KEY,
  normalizeLang,
  readStoredLang,
  storeLang,
  t,
  translateText
} from "../js/utils/i18n.js";

function fakeStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return /** @type {Storage} */ (
    /** @type {any} */ ({
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => {
        store.set(key, String(value));
      },
      removeItem: (key) => {
        store.delete(key);
      },
      clear: () => store.clear(),
      key: (index) => [...store.keys()][index] ?? null,
      get length() {
        return store.size;
      },
      store
    })
  );
}

test("only id and en are supported", () => {
  assert.deepEqual([...LANGS], ["id", "en"]);
  assert.equal(normalizeLang("en"), "en");
  assert.equal(normalizeLang("id"), "id");
  assert.equal(normalizeLang("fr"), "id");
  assert.equal(normalizeLang(null), "id");
});

test("Indonesian is the source language and stays untouched", () => {
  assert.equal(translateText("Riwayat Log", "id"), "Riwayat Log");
  assert.equal(translateText("Tidak ada di kamus", "id"), "Tidak ada di kamus");
});

test("translates known strings to English", () => {
  assert.equal(translateText("Riwayat Log", "en"), "Log History");
  assert.equal(translateText("Aturan & Komponen", "en"), "Rules & Components");
  assert.equal(translateText("Keluar", "en"), "Sign out");
  assert.equal(translateText("Simpan Perubahan", "en"), "Save Changes");
});

test("preserves surrounding whitespace", () => {
  assert.equal(translateText("\n        Keluar\n      ", "en"), "\n        Sign out\n      ");
});

test("collapses internal whitespace when matching", () => {
  assert.equal(translateText("Riwayat   Log", "en"), "Log History");
});

test("leaves unknown strings and empty text alone", () => {
  assert.equal(translateText("Belum diterjemahkan", "en"), "Belum diterjemahkan");
  assert.equal(translateText("", "en"), "");
  assert.equal(translateText(null, "en"), "");
});

test("t() resolves messages per language with interpolation", () => {
  assert.equal(t("auth.invalidCredentials", {}, "id"), "Email atau kata sandi tidak sesuai.");
  assert.equal(t("auth.invalidCredentials", {}, "en"), "Incorrect email or password.");
  assert.equal(
    t("auth.resetSent", { email: "a@b.c" }, "en"),
    "A password reset link has been sent to a@b.c. Please check your inbox or spam folder."
  );
  assert.equal(t("auth.resetSent", { email: "a@b.c" }, "id").includes("a@b.c"), true);
});

test("t() returns the key for unknown messages", () => {
  assert.equal(t("nope.missing", {}, "en"), "nope.missing");
});

test("language preference round-trips through storage", () => {
  const storage = fakeStorage();
  assert.equal(readStoredLang(storage), "id");
  storeLang("en", storage);
  assert.equal(storage.getItem(LANG_STORAGE_KEY), "en");
  assert.equal(readStoredLang(storage), "en");
  storeLang(/** @type {any} */ ("klingon"), storage);
  assert.equal(readStoredLang(storage), "id");
});

test("a broken storage never throws", () => {
  const broken = /** @type {Storage} */ (
    /** @type {any} */ ({
      getItem() {
        throw new Error("denied");
      },
      setItem() {
        throw new Error("denied");
      }
    })
  );
  assert.equal(readStoredLang(broken), "id");
  assert.doesNotThrow(() => storeLang("en", broken));
});
