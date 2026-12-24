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
 * Human-readable hints for the database errors this app can hit, keyed by
 * Postgres/PostgREST code. Without them the UI could only show a generic
 * "Gagal menyimpan" because PostgREST errors are plain objects, not `Error`s.
 *
 * @type {ReadonlyMap<string, string>}
 */
const SUPABASE_ERROR_HINTS = new Map([
  ["42501", "Akses ditolak: akun ini bukan admin atau sesi login sudah berakhir."],
  ["23502", "Ada kolom wajib yang masih kosong."],
  ["23514", "Nilai tidak lolos aturan validasi database."],
  ["42703", "Kolom belum ada di database. Jalankan database/schema.sql."],
  ["PGRST204", "Kolom belum ada di database. Jalankan database/schema.sql."],
  [
    "PGRST205",
    "Tabel ada di database tetapi belum terdaftar di schema cache PostgREST. " +
      "Jalankan di Supabase SQL Editor: NOTIFY pgrst, 'reload schema';"
  ],
  ["PGRST301", "Sesi login sudah berakhir. Silakan masuk ulang."]
]);

/**
 * True when PostgREST cannot see a table/column because its schema cache is
 * stale. The object usually exists in Postgres already, so telling the user to
 * re-run schema.sql would be misleading.
 *
 * @param {any} error
 * @returns {boolean}
 */
export function isSchemaCacheError(error) {
  if (!error) return false;
  if (String(error?.code || "").trim() === "PGRST205") return true;

  const message = String(error?.message || "").toLowerCase();
  return (
    message.includes("schema cache") ||
    message.includes("could not find the table") ||
    message.includes("could not find the relation")
  );
}

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs a Supabase query, retrying once when PostgREST reports a stale schema
 * cache. A cache reload triggered by `NOTIFY pgrst` lands a moment later, so a
 * short retry turns a hard failure into a successful save.
 *
 * @template T
 * @param {() => PromiseLike<{ data: T, error: any }>} run
 * @param {{ attempts?: number, delays?: number[] }} [options]
 * @returns {Promise<T>}
 */
export async function withSchemaCacheRetry(run, options = {}) {
  const delays = options.delays ?? [600, 2000];
  const attempts = options.attempts ?? delays.length + 1;
  let lastError = null;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const { data, error } = await run();
    if (!error) return data;

    lastError = error;
    if (!isSchemaCacheError(error) || attempt === attempts) break;
    await sleep(delays[Math.min(attempt - 1, delays.length - 1)]);
  }

  throw toServiceError(lastError);
}

/**
 * Converts a Supabase/PostgREST error (a plain object) into a real `Error` that
 * carries the original message, code, details and hint, so dialogs can show the
 * actual cause instead of a generic fallback.
 *
 * @param {any} error
 * @param {string} [fallback]
 * @returns {Error}
 */
export function toServiceError(error, fallback = "Permintaan ke database gagal.") {
  if (error instanceof Error) return error;

  const message = String(error?.message || "").trim();
  const code = String(error?.code || "").trim();
  const details = String(error?.details || "").trim();
  const hint = String(error?.hint || "").trim();
  const friendly = SUPABASE_ERROR_HINTS.get(code);

  const parts = [];
  if (friendly) parts.push(friendly);
  if (message) parts.push(message);
  if (!parts.length) parts.push(fallback);
  if (code) parts.push(`kode ${code}`);
  if (details) parts.push(details);
  if (hint) parts.push(hint);

  const wrapped = new Error(parts.join(" • "));
  const withMeta = /** @type {Error & { code?: string, cause?: unknown }} */ (wrapped);
  if (code) withMeta.code = code;
  withMeta.cause = error;
  return wrapped;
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
  if (error) throw toServiceError(error);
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
