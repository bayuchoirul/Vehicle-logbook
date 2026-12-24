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

/**
 * Trip columns a lagging live schema may not have yet. The trip distance is
 * always derived from the odometers first, so dropping these only loses the raw
 * readings, never the trip itself.
 *
 * @type {readonly string[]}
 */
export const OPTIONAL_TRIP_COLUMNS = Object.freeze(["odometer_start", "odometer_end"]);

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
  return stripColumns(payload, OPTIONAL_VEHICLE_COLUMNS, supported);
}

/**
 * Removes any of `optionalColumns` the live schema does not expose.
 *
 * @template {Record<string, any>} T
 * @param {T} payload
 * @param {readonly string[]} optionalColumns
 * @param {Set<string> | readonly string[]} supported
 * @returns {T}
 */
export function stripColumns(payload, optionalColumns, supported) {
  const allowed = supported instanceof Set ? supported : new Set(supported);
  const next = { ...payload };

  for (const column of optionalColumns) {
    if (!allowed.has(column)) delete next[column];
  }

  return next;
}

/**
 * Probes which of `columns` exist on `table` in the live schema. A probe that
 * fails for any other reason keeps the column, so a transient error never
 * strips data.
 *
 * @param {any} supabase
 * @param {string} table
 * @param {readonly string[]} columns
 * @returns {Promise<Set<string>>}
 */
export async function probeColumns(supabase, table, columns) {
  const supported = new Set(columns);

  await Promise.all(
    columns.map(async (column) => {
      try {
        const { error } = await supabase.from(table).select(column).limit(0);
        if (isUndefinedColumnError(error)) supported.delete(column);
      } catch {
        // Probe failure: keep the column.
      }
    })
  );

  return supported;
}
