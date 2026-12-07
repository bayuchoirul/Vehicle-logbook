import { getSupabaseClient } from "../supabase-client.js";
import { calculateLitersFromCost } from "../../utils/metrics.js";
import { getAuthenticatedUserId, sanitizeOptionalText, unwrap } from "./shared.js";

/**
 * Fuel log CRUD.
 *
 * @module services/vehicle/fuel-logs
 */

/**
 * @param {string} vehicleId
 * @returns {Promise<import("../../types.js").FuelLog[]>}
 */
export async function listFuelLogs(vehicleId) {
  const supabase = await getSupabaseClient();
  const data = await unwrap(
    supabase
      .from("fuel_logs")
      .select("*")
      .eq("vehicle_id", vehicleId)
      .order("logged_at", { ascending: false })
      .order("odometer_km", { ascending: false })
  );
  return data || [];
}

/**
 * @param {Partial<import("../../types.js").FuelLog>} payload
 * @returns {Promise<import("../../types.js").FuelLog>}
 */
export async function createFuelLog(payload) {
  const supabase = await getSupabaseClient();
  const userId = await getAuthenticatedUserId(supabase);

  const totalCost = Number(payload.total_cost) || 0;
  const pricePerLiter = Number(payload.price_per_liter) || 0;
  const computedLiters =
    Number(payload.liters) > 0
      ? Number(payload.liters)
      : calculateLitersFromCost(totalCost, pricePerLiter);

  if (!(computedLiters > 0)) {
    throw new Error("Jumlah liter tidak valid. Isi liter atau harga per liter.");
  }
  // price_per_liter is NOT NULL in the schema, so derive it when not supplied.
  const effectivePricePerLiter =
    pricePerLiter > 0 ? pricePerLiter : Number((totalCost / computedLiters).toFixed(2));

  const row = {
    user_id: userId,
    vehicle_id: payload.vehicle_id,
    logged_at: payload.logged_at,
    odometer_km: Number(payload.odometer_km) || 0,
    liters: computedLiters,
    total_cost: totalCost,
    price_per_liter: effectivePricePerLiter,
    fuel_brand: payload.fuel_brand || "Pertamax",
    station_name: sanitizeOptionalText(payload.station_name),
    is_full_tank: Boolean(payload.is_full_tank),
    notes: sanitizeOptionalText(payload.notes)
  };

  return unwrap(supabase.from("fuel_logs").insert(row).select().single());
}

/**
 * @param {string} logId
 * @param {Partial<import("../../types.js").FuelLog>} updates
 * @returns {Promise<import("../../types.js").FuelLog>}
 */
export async function updateFuelLog(logId, updates) {
  const supabase = await getSupabaseClient();
  const payload = { ...updates };

  if (
    payload.liters === undefined &&
    payload.total_cost !== undefined &&
    payload.price_per_liter !== undefined
  ) {
    const calculated = calculateLitersFromCost(payload.total_cost, payload.price_per_liter);
    if (calculated > 0) {
      payload.liters = calculated;
    }
  }

  if ("station_name" in payload) {
    payload.station_name = sanitizeOptionalText(payload.station_name);
  }
  if ("notes" in payload) {
    payload.notes = sanitizeOptionalText(payload.notes);
  }

  return unwrap(
    supabase.from("fuel_logs").update(payload).eq("id", logId).select().single()
  );
}

/**
 * @param {string} logId
 * @returns {Promise<void>}
 */
export async function deleteFuelLog(logId) {
  const supabase = await getSupabaseClient();
  await unwrap(supabase.from("fuel_logs").delete().eq("id", logId));
}
