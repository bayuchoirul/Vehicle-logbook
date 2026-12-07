/**
 * Shared helpers for the Supabase-backed vehicle services.
 *
 * @module services/vehicle/shared
 */

/**
 * Trims a string value or returns null when blank.
 *
 * @param {unknown} value
 * @returns {string | null}
 */
export function sanitizeOptionalText(value) {
  const trimmed = String(value ?? "").trim();
  return trimmed ? trimmed : null;
}

/**
 * Returns a positive finite number or null.
 *
 * @param {unknown} value
 * @returns {number | null}
 */
export function toPositiveOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Awaits a Supabase response and throws if an error is returned.
 *
 * @template T
 * @param {PromiseLike<{ data: T, error: any }>} query
 * @returns {Promise<T>}
 */
export async function unwrap(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

/**
 * Retrieves the currently authenticated Supabase user ID.
 *
 * @param {any} supabase
 * @returns {Promise<string>}
 */
export async function getAuthenticatedUserId(supabase) {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  const userId = data?.user?.id;
  if (!userId) {
    throw new Error("Sesi login tidak ditemukan. Silakan masuk ulang.");
  }
  return userId;
}
