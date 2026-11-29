import { getSupabaseClient } from "../supabase-client.js";
import { calculateLitersFromCost } from "../utils/metrics.js";

/**
 * Fetches all fuel product options directly from Supabase public.fuel_prices.
 *
 * @returns {Promise<import("../types.js").FuelPriceOption[]>}
 */
export async function listFuelPrices() {
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase
    .from("fuel_prices")
    .select("*")
    .order("brand", { ascending: true })
    .order("product_name", { ascending: true });

  if (error) {
    throw new Error(`Gagal memuat daftar harga BBM: ${error.message}`);
  }

  return (data || []).map((row) => ({
    id: row.id,
    brand: String(row.brand || "").trim(),
    product_name: String(row.product_name || "").trim(),
    spec_label: row.spec_label ? String(row.spec_label).trim() : null,
    price_per_liter: Number(row.price_per_liter || 0)
  }));
}

export async function listVehicles() {
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase
    .from("vehicles")
    .select("*")
    .order("created_at", { ascending: true });

  if (error) throw new Error(error.message);
  return data || [];
}

/**
 * @param {Partial<import("../types.js").Vehicle>} payload
 */
export async function createVehicle(payload) {
  const supabase = await getSupabaseClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  const { data, error } = await supabase
    .from("vehicles")
    .insert({
      ...payload,
      user_id: user?.id
    })
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return data;
}

/**
 * @param {string} vehicleId
 * @param {Partial<import("../types.js").Vehicle>} updates
 */
export async function updateVehicle(vehicleId, updates) {
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase
    .from("vehicles")
    .update(updates)
    .eq("id", vehicleId)
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return data;
}

/**
 * @param {string} vehicleId
 */
export async function listFuelLogs(vehicleId) {
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase
    .from("fuel_logs")
    .select("*")
    .eq("vehicle_id", vehicleId)
    .order("logged_at", { ascending: false })
    .order("odometer_km", { ascending: false });

  if (error) throw new Error(error.message);
  return data || [];
}

/**
 * @param {Partial<import("../types.js").FuelLog>} payload
 */
export async function createFuelLog(payload) {
  const supabase = await getSupabaseClient();
  const liters = calculateLitersFromCost(
    Number(payload.total_cost || 0),
    Number(payload.price_per_liter || 0)
  );

  const { data, error } = await supabase
    .from("fuel_logs")
    .insert({
      ...payload,
      liters
    })
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return data;
}

/**
 * @param {string} logId
 * @param {Partial<import("../types.js").FuelLog>} updates
 */
export async function updateFuelLog(logId, updates) {
  const supabase = await getSupabaseClient();
  const nextUpdates = { ...updates };

  if (
    nextUpdates.total_cost !== undefined &&
    nextUpdates.price_per_liter !== undefined
  ) {
    nextUpdates.liters = calculateLitersFromCost(
      Number(nextUpdates.total_cost || 0),
      Number(nextUpdates.price_per_liter || 0)
    );
  }

  const { data, error } = await supabase
    .from("fuel_logs")
    .update(nextUpdates)
    .eq("id", logId)
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return data;
}

/**
 * @param {string} logId
 */
export async function deleteFuelLog(logId) {
  const supabase = await getSupabaseClient();
  const { error } = await supabase.from("fuel_logs").delete().eq("id", logId);
  if (error) throw new Error(error.message);
}

/**
 * @param {string} vehicleId
 */
export async function listMaintenanceLogs(vehicleId) {
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase
    .from("maintenance_logs")
    .select("*")
    .eq("vehicle_id", vehicleId)
    .order("logged_at", { ascending: false })
    .order("odometer_km", { ascending: false });

  if (error) throw new Error(error.message);
  return data || [];
}

/**
 * @param {Partial<import("../types.js").MaintenanceLog>} payload
 */
export async function createMaintenanceLog(payload) {
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase
    .from("maintenance_logs")
    .insert(payload)
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return data;
}

/**
 * @param {string} logId
 * @param {Partial<import("../types.js").MaintenanceLog>} updates
 */
export async function updateMaintenanceLog(logId, updates) {
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase
    .from("maintenance_logs")
    .update(updates)
    .eq("id", logId)
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return data;
}

/**
 * @param {string} logId
 */
export async function deleteMaintenanceLog(logId) {
  const supabase = await getSupabaseClient();
  const { error } = await supabase.from("maintenance_logs").delete().eq("id", logId);
  if (error) throw new Error(error.message);
}

/**
 * Fetches component maintenance rules from public.vehicle_component_rules.
 * Normalizes vehicle_type ('all' | 'matic' | 'bebek') and interval column names.
 *
 * @returns {Promise<import("../types.js").VehicleComponentRule[]>}
 */
export async function listVehicleComponentRules() {
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase
    .from("vehicle_component_rules")
    .select("*")
    .order("badge_label", { ascending: true })
    .order("category_name", { ascending: true });

  if (error) {
    throw new Error(`Gagal memuat aturan komponen: ${error.message}`);
  }

  return (data || []).map((row) => {
    const rawInterval =
      row.default_max_km ?? row.interval_km ?? row.recommended_interval_km ?? null;
    const intervalKm =
      rawInterval !== null && Number.isFinite(Number(rawInterval)) && Number(rawInterval) > 0
        ? Number(rawInterval)
        : null;

    const rawType = String(row.vehicle_type || "all").trim().toLowerCase();
    const vehicleType = rawType === "matic" || rawType === "bebek" ? rawType : "all";

    return {
      id: row.id,
      vehicle_type: vehicleType,
      category_name: String(row.category_name || "").trim(),
      badge_label: String(row.badge_label || "OTHER").trim().toUpperCase(),
      description: row.description ? String(row.description).trim() : null,
      default_max_km: intervalKm,
      interval_km: intervalKm,
      recommended_interval_km: intervalKm
    };
  });
}