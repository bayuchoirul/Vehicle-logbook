// @ts-ignore — Browser ESM CDN import
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_CONFIG } from "../config.js";

/** @type {any} */
let supabaseInstance = null;

/**
 * Returns a singleton Supabase browser client configured from js/config.js.
 *
 * @returns {any}
 */
export function getSupabaseClient() {
  if (supabaseInstance) return supabaseInstance;

  const url = String(SUPABASE_CONFIG?.url || SUPABASE_CONFIG?.SUPABASE_URL || "").trim();
  const anonKey = String(
    SUPABASE_CONFIG?.anonKey || SUPABASE_CONFIG?.SUPABASE_ANON_KEY || ""
  ).trim();

  if (!url || !anonKey) {
    throw new Error(
      "Konfigurasi Supabase belum lengkap. Pastikan SUPABASE_URL dan SUPABASE_ANON_KEY sudah diatur."
    );
  }

  supabaseInstance = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });

  return supabaseInstance;
}