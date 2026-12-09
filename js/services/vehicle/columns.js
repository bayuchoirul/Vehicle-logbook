/**
 * Column capability helpers for the `vehicles` table.
 *
 * The deployed database can lag behind `database/schema.sql`, and PostgREST
 * rejects an entire INSERT/PATCH when the payload names a column that does not
 * exist (`42703` / `PGRST204`). These helpers let the service drop only the
 * optional columns the live schema is missing.
 *
 * @module services/vehicle/columns
 */

/**
 * Columns that are optional for the app: everything else in the payload is
 * required by the current schema.
 *
 * @type {readonly string[]}
 */
export const OPTIONAL_VEHICLE_COLUMNS = Object.freeze(["whatsapp_number"]);

const UNDEFINED_COLUMN_CODES = new Set(["42703", "PGRST204"]);

/**
 * Detects a PostgREST/Postgres "column does not exist" error.
 *
 * @param {any} error
 * @returns {boolean}
 */
export function isUndefinedColumnError(error) {
  if (!error) return false;

  const code = String(error.code || "").trim();
  if (UNDEFINED_COLUMN_CODES.has(code)) return true;

  return /column .* does not exist/i.test(String(error.message || ""));
}

/**
 * Removes optional columns the live schema does not expose.
 *
 * @template {Record<string, any>} T
 * @param {T} payload
 * @param {Set<string> | readonly string[]} supported
 * @returns {T}
 */
export function stripUnsupportedColumns(payload, supported) {
  const allowed = supported instanceof Set ? supported : new Set(supported);
  const next = { ...payload };

  for (const column of OPTIONAL_VEHICLE_COLUMNS) {
    if (!allowed.has(column)) delete next[column];
  }

  return next;
}
