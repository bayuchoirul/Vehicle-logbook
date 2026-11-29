import { getSupabaseClient } from "../supabase-client.js";
import { calculateLitersFromCost } from "../utils/metrics.js";

export const DEFAULT_FUEL_PRICES = [
  { brand: "Pertamina", product_name: "Pertalite", ron: 90, price_per_liter: 10000 },
  { brand: "Pertamina", product_name: "Pertamax", ron: 92, price_per_liter: 12100 },
  { brand: "Pertamina", product_name: "Pertamax Green 95", ron: 95, price_per_liter: 13150 },
  { brand: "Pertamina", product_name: "Pertamax Turbo", ron: 98, price_per_liter: 13500 },
  { brand: "Shell", product_name: "Shell Super", ron: 92, price_per_liter: 12290 },
  { brand: "Shell", product_name: "Shell V-Power", ron: 95, price_per_liter: 13340 },
  { brand: "BP", product_name: "BP 92", ron: 92, price_per_liter: 12290 },
  { brand: "BP", product_name: "BP Ultimate", ron: 95, price_per_liter: 13340 },
  { brand: "Vivo", product_name: "Revvo 90", ron: 90, price_per_liter: 11950 },
  { brand: "Vivo", product_name: "Revvo 92", ron: 92, price_per_liter: 12200 },
  { brand: "Vivo", product_name: "Revvo 95", ron: 95, price_per_liter: 13200 }
];

export async function listFuelPrices() {
  try {
    const supabase = await getSupabaseClient();
    const { data, error } = await supabase
      .from("fuel_prices")
      .select("brand, product_name, ron, price_per_liter")
      .order("brand", { ascending: true })
      .order("ron", { ascending: true });

    if (error || !Array.isArray(data) || data.length === 0) {
      return [...DEFAULT_FUEL_PRICES];
    }
    return data;
  } catch {
    return [...DEFAULT_FUEL_PRICES];
  }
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
 * Normalizes interval column names (default_max_km / interval_km / recommended_interval_km).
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

    return {
      id: row.id,
      category_name: String(row.category_name || "").trim(),
      badge_label: String(row.badge_label || "OTHER").trim().toUpperCase(),
      description: row.description ? String(row.description).trim() : null,
      default_max_km: intervalKm,
      interval_km: intervalKm,
      recommended_interval_km: intervalKm
    };
  });
}