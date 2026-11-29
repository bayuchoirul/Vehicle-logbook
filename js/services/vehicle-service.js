import { getSupabaseClient } from "./supabase-client.js";
import { calculateLitersFromCost } from "../utils/metrics.js";

/**
 * Retrieves the currently authenticated Supabase user ID.
 *
 * @param {ReturnType<typeof getSupabaseClient>} supabase
 * @returns {Promise<string>}
 */
async function getAuthenticatedUserId(supabase) {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  const userId = data?.user?.id;
  if (!userId) {
    throw new Error("Sesi login tidak ditemukan. Silakan masuk ulang.");
  }
  return userId;
}

/**
 * @returns {Promise<import("../types.js").Vehicle[]>}
 */
export async function listVehicles() {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("vehicles")
    .select("*")
    .order("created_at", { ascending: true });

  if (error) throw error;
  return data || [];
}

/**
 * @param {Partial<import("../types.js").Vehicle>} payload
 * @returns {Promise<import("../types.js").Vehicle>}
 */
export async function createVehicle(payload) {
  const supabase = getSupabaseClient();
  const userId = await getAuthenticatedUserId(supabase);

  const row = {
    user_id: userId,
    name: String(payload.name || "").trim(),
    vehicle_type: payload.vehicle_type || "matic",
    plate_number: payload.plate_number ? String(payload.plate_number).trim() : null,
    brand_model: payload.brand_model ? String(payload.brand_model).trim() : null,
    fuel_type: payload.fuel_type || "Pertamax",
    tank_capacity_liters: Number(payload.tank_capacity_liters ?? 3.7),
    initial_odometer_km: Number(payload.initial_odometer_km ?? 0),
    tax_due_date: payload.tax_due_date || null,
    plate_due_date: payload.plate_due_date || null
  };

  const { data, error } = await supabase
    .from("vehicles")
    .insert(row)
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * @param {string} vehicleId
 * @param {Partial<import("../types.js").Vehicle>} updates
 * @returns {Promise<import("../types.js").Vehicle>}
 */
export async function updateVehicle(vehicleId, updates) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("vehicles")
    .update(updates)
    .eq("id", vehicleId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * @param {string} vehicleId
 * @returns {Promise<void>}
 */
export async function deleteVehicle(vehicleId) {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("vehicles").delete().eq("id", vehicleId);
  if (error) throw error;
}

/**
 * @param {string} vehicleId
 * @returns {Promise<import("../types.js").FuelLog[]>}
 */
export async function listFuelLogs(vehicleId) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("fuel_logs")
    .select("*")
    .eq("vehicle_id", vehicleId)
    .order("logged_at", { ascending: false })
    .order("odometer_km", { ascending: false });

  if (error) throw error;
  return data || [];
}

/**
 * @param {Partial<import("../types.js").FuelLog>} payload
 * @returns {Promise<import("../types.js").FuelLog>}
 */
export async function createFuelLog(payload) {
  const supabase = getSupabaseClient();
  const userId = await getAuthenticatedUserId(supabase);

  const totalCost = Number(payload.total_cost) || 0;
  const pricePerLiter = Number(payload.price_per_liter) || 0;
  const computedLiters =
    Number(payload.liters) > 0
      ? Number(payload.liters)
      : calculateLitersFromCost(totalCost, pricePerLiter);

  const row = {
    user_id: userId,
    vehicle_id: payload.vehicle_id,
    logged_at: payload.logged_at,
    odometer_km: Number(payload.odometer_km) || 0,
    liters: computedLiters,
    total_cost: totalCost,
    price_per_liter: pricePerLiter > 0 ? pricePerLiter : null,
    fuel_brand: payload.fuel_brand || "Pertamax",
    station_name: payload.station_name ? String(payload.station_name).trim() : null,
    is_full_tank: Boolean(payload.is_full_tank),
    notes: payload.notes ? String(payload.notes).trim() : null
  };

  const { data, error } = await supabase
    .from("fuel_logs")
    .insert(row)
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * @param {string} logId
 * @param {Partial<import("../types.js").FuelLog>} updates
 * @returns {Promise<import("../types.js").FuelLog>}
 */
export async function updateFuelLog(logId, updates) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("fuel_logs")
    .update(updates)
    .eq("id", logId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * @param {string} logId
 * @returns {Promise<void>}
 */
export async function deleteFuelLog(logId) {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("fuel_logs").delete().eq("id", logId);
  if (error) throw error;
}

/**
 * @param {string} vehicleId
 * @returns {Promise<import("../types.js").MaintenanceLog[]>}
 */
export async function listMaintenanceLogs(vehicleId) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("maintenance_logs")
    .select("*")
    .eq("vehicle_id", vehicleId)
    .order("logged_at", { ascending: false })
    .order("odometer_km", { ascending: false });

  if (error) throw error;
  return data || [];
}

/**
 * @param {Partial<import("../types.js").MaintenanceLog>} payload
 * @returns {Promise<import("../types.js").MaintenanceLog>}
 */
export async function createMaintenanceLog(payload) {
  const supabase = getSupabaseClient();
  const userId = await getAuthenticatedUserId(supabase);

  const row = {
    user_id: userId,
    vehicle_id: payload.vehicle_id,
    logged_at: payload.logged_at,
    odometer_km: Number(payload.odometer_km) || 0,
    category: payload.category || "other",
    title: String(payload.title || "").trim(),
    workshop_name: payload.workshop_name ? String(payload.workshop_name).trim() : null,
    total_cost: Number(payload.total_cost) || 0,
    next_due_km:
      payload.next_due_km !== null &&
      payload.next_due_km !== undefined &&
      Number(payload.next_due_km) > 0
        ? Number(payload.next_due_km)
        : null,
    notes: payload.notes ? String(payload.notes).trim() : null
  };

  const { data, error } = await supabase
    .from("maintenance_logs")
    .insert(row)
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * @param {string} logId
 * @param {Partial<import("../types.js").MaintenanceLog>} updates
 * @returns {Promise<import("../types.js").MaintenanceLog>}
 */
export async function updateMaintenanceLog(logId, updates) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("maintenance_logs")
    .update(updates)
    .eq("id", logId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * @param {string} logId
 * @returns {Promise<void>}
 */
export async function deleteMaintenanceLog(logId) {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("maintenance_logs").delete().eq("id", logId);
  if (error) throw error;
}

/**
 * @returns {Promise<import("../types.js").FuelPriceOption[]>}
 */
export async function listFuelPrices() {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("fuel_prices")
    .select("*")
    .order("brand", { ascending: true })
    .order("price_per_liter", { ascending: true });

  if (error) throw error;
  return data || [];
}

/**
 * @returns {Promise<import("../types.js").VehicleComponentRule[]>}
 */
export async function listVehicleComponentRules() {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("vehicle_component_rules")
    .select("*")
    .order("badge_label", { ascending: true })
    .order("category_name", { ascending: true });

  if (error) throw error;
  return data || [];
}