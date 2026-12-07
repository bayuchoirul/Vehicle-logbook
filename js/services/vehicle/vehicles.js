import { getSupabaseClient } from "../supabase-client.js";
import { getAuthenticatedUserId, sanitizeOptionalText, unwrap } from "./shared.js";

/**
 * Vehicle profile CRUD.
 *
 * @module services/vehicle/vehicles
 */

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

  const row = {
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
  };

  return unwrap(supabase.from("vehicles").insert(row).select().single());
}

/**
 * @param {string} vehicleId
 * @param {Partial<import("../../types.js").Vehicle>} updates
 * @returns {Promise<import("../../types.js").Vehicle>}
 */
export async function updateVehicle(vehicleId, updates) {
  const supabase = await getSupabaseClient();
  const payload = { ...updates };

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
