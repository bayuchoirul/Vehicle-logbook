import { getSupabaseClient } from "../supabase-client.js";
import { deriveTripDistance } from "../../utils/trip-analytics.js";
import {
  OPTIONAL_TRIP_COLUMNS,
  isUndefinedColumnError,
  stripColumns
} from "./columns.js";
import {
  describePermissionError,
  getAuthenticatedUserId,
  getProjectRef,
  isPermissionError,
  isSchemaCacheError,
  sanitizeOptionalText,
  withSchemaCacheRetry
} from "./shared.js";
import { describeSchemaCacheMismatch, probeTableExposure } from "./diagnostics.js";

/**
 * Trip CRUD: point A to point B records used for fuel-consumption trends.
 *
 * Every write goes through `withSchemaCacheRetry`, because PostgREST can answer
 * PGRST205 ("Could not find the table 'public.trips' in the schema cache") for a
 * table that already exists in Postgres — the cache simply has not been reloaded
 * yet. Retrying once after a short delay lets the save succeed instead of
 * failing the dialog.
 *
 * @module services/vehicle/trips
 */

export { OPTIONAL_TRIP_COLUMNS };

/** @type {Set<string>} */
const supportedColumns = new Set(OPTIONAL_TRIP_COLUMNS);

/**
 * Resets the assumed optional trip columns, e.g. after applying a schema migration.
 */
export function resetTripColumnCache() {
  for (const column of OPTIONAL_TRIP_COLUMNS) supportedColumns.add(column);
}

/**
 * Runs a trips query, retrying on a stale PostgREST schema cache and dropping
 * the cached column probe so the next attempt re-reads the live schema.
 *
 * @template T
 * @param {() => PromiseLike<{ data: T, error: any }>} run
 * @returns {Promise<T>}
 */
async function runTripQuery(run) {
  try {
    return await withSchemaCacheRetry(run);
  } catch (error) {
    const cause = /** @type {any} */ (error)?.cause ?? error;
    if (isPermissionError(cause)) {
      const enriched = new Error(
        describePermissionError(cause, "trips", await getProjectRef())
      );
      /** @type {any} */ (enriched).code = /** @type {any} */ (cause).code;
      /** @type {any} */ (enriched).cause = cause;
      throw enriched;
    }
    if (isSchemaCacheError(cause)) {
      resetTripColumnCache();
      const supabase = await getSupabaseClient();
      const { data: sessionData } = await supabase.auth.getSession();
      const probe = await probeTableExposure(supabase, "trips", {
        accessToken: sessionData?.session?.access_token
      });
      const detail = describeSchemaCacheMismatch(probe, "trips");
      if (detail) {
        const enriched = new Error(`${error.message} • ${detail}`);
        /** @type {any} */ (enriched).code = /** @type {any} */ (error).code;
        /** @type {any} */ (enriched).cause = cause;
        throw enriched;
      }
    }
    throw error;
  }
}

/**
 * @param {string} vehicleId
 * @returns {Promise<import("../../types.js").Trip[]>}
 */
export async function listTrips(vehicleId) {
  const supabase = await getSupabaseClient();
  const data = await runTripQuery(() =>
    supabase
      .from("trips")
      .select("*")
      .eq("vehicle_id", vehicleId)
      .order("started_at", { ascending: false })
      .order("created_at", { ascending: false })
  );
  return data || [];
}

/**
 * @param {Partial<import("../../types.js").Trip>} payload
 * @returns {Promise<import("../../types.js").Trip>}
 */
export async function createTrip(payload) {
  const supabase = await getSupabaseClient();
  const userId = await getAuthenticatedUserId(supabase);

  const origin = String(payload.origin || "").trim();
  const destination = String(payload.destination || "").trim();
  const odometerStart = toOdometerOrNull(payload.odometer_start);
  const odometerEnd = toOdometerOrNull(payload.odometer_end);
  const derived =
    odometerStart > 0 && odometerEnd > 0
      ? deriveTripDistance(odometerStart, odometerEnd)
      : { distanceKm: null, error: null };
  if (derived.error) throw new Error(derived.error);
  const distance = derived.distanceKm ?? (Number(payload.distance_km) || 0);

  if (!origin) throw new Error("Titik A wajib diisi.");
  if (!destination) throw new Error("Titik B wajib diisi.");
  if (!(distance > 0)) throw new Error("Jarak perjalanan harus lebih dari 0 km.");

  const row = {
    user_id: userId,
    vehicle_id: payload.vehicle_id,
    started_at: payload.started_at,
    origin,
    destination,
    distance_km: distance,
    odometer_start: odometerStart,
    odometer_end: odometerEnd,
    notes: sanitizeOptionalText(payload.notes)
  };

  const insert = (/** @type {Record<string, any>} */ values) =>
    supabase.from("trips").insert(values).select().single();

  try {
    return await runTripQuery(() =>
      insert(stripColumns(row, OPTIONAL_TRIP_COLUMNS, supportedColumns))
    );
  } catch (error) {
    // Only drop optional odometer columns when Postgres/PostgREST actually
    // reports an undefined column (42703 / PGRST204), avoiding noisy 404 probes
    // when the table itself is missing or uncached.
    if (!isUndefinedColumnError(/** @type {any} */ (error)?.cause ?? error)) throw error;
    for (const column of OPTIONAL_TRIP_COLUMNS) supportedColumns.delete(column);
    return runTripQuery(() =>
      insert(stripColumns(row, OPTIONAL_TRIP_COLUMNS, supportedColumns))
    );
  }
}

/**
 * @param {string} tripId
 * @param {Partial<import("../../types.js").Trip>} updates
 * @returns {Promise<import("../../types.js").Trip>}
 */
export async function updateTrip(tripId, updates) {
  const supabase = await getSupabaseClient();
  const payload = { ...updates };

  if ("origin" in payload) payload.origin = String(payload.origin || "").trim();
  if ("destination" in payload) payload.destination = String(payload.destination || "").trim();
  if ("distance_km" in payload) payload.distance_km = Number(payload.distance_km) || 0;
  if ("notes" in payload) payload.notes = sanitizeOptionalText(payload.notes);
  if ("odometer_start" in payload) payload.odometer_start = toOdometerOrNull(payload.odometer_start);
  if ("odometer_end" in payload) payload.odometer_end = toOdometerOrNull(payload.odometer_end);

  if (payload.odometer_start > 0 && payload.odometer_end > 0) {
    const derived = deriveTripDistance(payload.odometer_start, payload.odometer_end);
    if (derived.error) throw new Error(derived.error);
    payload.distance_km = derived.distanceKm;
  }

  const update = (/** @type {Record<string, any>} */ values) =>
    supabase.from("trips").update(values).eq("id", tripId).select().single();

  try {
    return await runTripQuery(() =>
      update(stripColumns(payload, OPTIONAL_TRIP_COLUMNS, supportedColumns))
    );
  } catch (error) {
    if (!isUndefinedColumnError(/** @type {any} */ (error)?.cause ?? error)) throw error;
    for (const column of OPTIONAL_TRIP_COLUMNS) supportedColumns.delete(column);
    return runTripQuery(() =>
      update(stripColumns(payload, OPTIONAL_TRIP_COLUMNS, supportedColumns))
    );
  }
}

/**
 * @param {string} tripId
 * @returns {Promise<void>}
 */
export async function deleteTrip(tripId) {
  const supabase = await getSupabaseClient();
  await runTripQuery(() => supabase.from("trips").delete().eq("id", tripId));
}

/**
 * Odometer readings accept 0, unlike the generic positive-number helper.
 *
 * @param {unknown} value
 * @returns {number | null}
 */
function toOdometerOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : null;
}
