// @ts-ignore — Browser ESM CDN import
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const GLOBAL_STATE_KEY = "__vehicleLogbookSupabaseState";

/**
 * Forces `credentials: "omit"` on cross-origin Supabase requests so preflight
 * checks never fail against `Access-Control-Allow-Origin: *`. Sessions live in
 * `localStorage` and authenticate via `apikey` + `Authorization: Bearer` headers.
 *
 * @param {RequestInfo | URL} input
 * @param {RequestInit} [init]
 * @returns {Promise<Response>}
 */
function supabaseFetch(input, init) {
  if (input instanceof Request) {
    return fetch(new Request(input, { ...init, credentials: "omit" }));
  }
  return fetch(input, { ...init, credentials: "omit" });
}

/**
 * Resolves the first non-empty string value from candidate config keys.
 *
 * @param {Record<string, any>[]} sources
 * @param {string[]} keys
 * @returns {string}
 */
function pickConfigValue(sources, keys) {
  for (const src of sources) {
    if (!src || typeof src !== "object") continue;
    for (const key of keys) {
      const value = String(src[key] || "").trim();
      if (value) return value;
    }
  }
  return "";
}

/**
 * Resolves Supabase URL & anon key from ../config.js or __APP_CONFIG__
 * and returns a single browser-wide Supabase client instance.
 *
 * @returns {Promise<any>}
 */
export async function getSupabaseClient() {
  const root = /** @type {any} */ (globalThis);
  if (!root[GLOBAL_STATE_KEY]) {
    root[GLOBAL_STATE_KEY] = { client: null, promise: null };
  }
  const holder = root[GLOBAL_STATE_KEY];

  if (holder.client) return holder.client;
  if (holder.promise) return holder.promise;

  holder.promise = (async () => {
    let importedCfg = {};
    try {
      const mod = await import("../config.js");
      importedCfg = /** @type {Record<string, any>} */ (mod?.SUPABASE_CONFIG || mod || {});
    } catch {
      // Ignore when config.js has not been generated yet
    }

    const globalCfg =
      (typeof window !== "undefined" && /** @type {any} */ (window).__APP_CONFIG__) ||
      root.__APP_CONFIG__ ||
      {};

    const sources = [importedCfg, globalCfg];
    const supabaseUrl = pickConfigValue(sources, [
      "url",
      "SUPABASE_URL",
      "supabaseUrl",
      "VITE_SUPABASE_URL"
    ]);
    const supabaseAnonKey = pickConfigValue(sources, [
      "anonKey",
      "SUPABASE_ANON_KEY",
      "supabaseAnonKey",
      "VITE_SUPABASE_ANON_KEY"
    ]);

    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error(
        "Konfigurasi Supabase belum tersedia. Pastikan SUPABASE_URL dan SUPABASE_ANON_KEY sudah diisi di Environment Variables Vercel / file .env."
      );
    }

    holder.client = createClient(supabaseUrl, supabaseAnonKey, {
      global: {
        fetch: supabaseFetch
      },
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });

    return holder.client;
  })().catch((err) => {
    holder.promise = null;
    throw err;
  });

  return holder.promise;
}