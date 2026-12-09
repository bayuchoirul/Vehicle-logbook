import { getSupabaseClient } from "../supabase-client.js";
import {
  OPTIONAL_VEHICLE_COLUMNS,
  isUndefinedColumnError,
  stripUnsupportedColumns
} from "./columns.js";
import { getAuthenticatedUserId, sanitizeOptionalText, unwrap } from "./shared.js";

/**
 * Vehicle profile CRUD.
 *
 * @module services/vehicle/vehicles
 */

/** @type {Promise<Set<string>> | null} */
let supportedColumnsPromise = null;

/**
 * Probes which optional vehicle columns exist in the live schema. One probe per
 * session; a probe that fails for any other reason keeps the column so nothing
 * is dropped silently.
 *
 * @param {any} supabase
 * @returns {Promise<Set<string>>}
 */
function resolveSupportedColumns(supabase) {
  if (!supportedColumnsPromise) {
    supportedColumnsPromise = (async () => {
      const supported = new Set(OPTIONAL_VEHICLE_COLUMNS);

      await Promise.all(
        OPTIONAL_VEHICLE_COLUMNS.map(async (column) => {
          try {
            const { error } = await supabase.from("vehicles").select(column).limit(0);
            if (isUndefinedColumnError(error)) supported.delete(column);
          } catch {
            // Probe failure: keep the column so a transient error never strips data.
          }
        })
      );

      return supported;
    })();
  }

  return supportedColumnsPromise;
}

/**
 * Clears the cached column probe, e.g. after applying a schema migration.
 */
export function resetVehicleColumnCache() {
  supportedColumnsPromise = null;
}

/**
 * @returns {Promise<import("../../types.js").Vehicle[]>}
 */
export async function listVehicles() {
  const supabase = await getSupabaseClient();
  const data = await unwrap(
    supabase.from("vehicles").select("*").order("created_at", { ascending: true })
  );
  return data || [];
}

/**
 * @param {Partial<import("../../types.js").Vehicle>} payload
 * @returns {Promise<import("../../types.js").Vehicle>}
 */
export async function createVehicle(payload) {
  const supabase = await getSupabaseClient();
  const userId = await getAuthenticatedUserId(supabase);

  const supported = await resolveSupportedColumns(supabase);
  const row = stripUnsupportedColumns(
    {
      user_id: userId,
      name: String(payload.name || "").trim(),
      vehicle_type: payload.vehicle_type || "matic",
      plate_number: sanitizeOptionalText(payload.plate_number),
      brand_model: sanitizeOptionalText(payload.brand_model),
      fuel_type: payload.fuel_type || "Pertamax",
      tank_capacity_liters: Number(payload.tank_capacity_liters ?? 3.7),
      initial_odometer_km: Number(payload.initial_odometer_km ?? 0),
      tax_due_date: sanitizeOptionalText(payload.tax_due_date),
      plate_due_date: sanitizeOptionalText(payload.plate_due_date),
      whatsapp_number: sanitizeOptionalText(payload.whatsapp_number)
    },
    supported
  );

  return unwrap(supabase.from("vehicles").insert(row).select().single());
}

/**
 * @param {string} vehicleId
 * @param {Partial<import("../../types.js").Vehicle>} updates
 * @returns {Promise<import("../../types.js").Vehicle>}
 */
export async function updateVehicle(vehicleId, updates) {
  const supabase = await getSupabaseClient();
  const supported = await resolveSupportedColumns(supabase);
  const payload = stripUnsupportedColumns({ ...updates }, supported);

  if ("whatsapp_number" in payload) {
    payload.whatsapp_number = sanitizeOptionalText(payload.whatsapp_number);
  }

  return unwrap(
    supabase.from("vehicles").update(payload).eq("id", vehicleId).select().single()
  );
}

/**
 * @param {string} vehicleId
 * @returns {Promise<void>}
 */
export async function deleteVehicle(vehicleId) {
  const supabase = await getSupabaseClient();
  await unwrap(supabase.from("vehicles").delete().eq("id", vehicleId));
}
