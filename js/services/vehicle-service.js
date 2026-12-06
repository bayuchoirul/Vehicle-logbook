import { getSupabaseClient } from "./supabase-client.js";
import { calculateLitersFromCost } from "../utils/metrics.js";

/**
 * Trims a string value or returns null when blank.
 *
 * @param {unknown} value
 * @returns {string | null}
 */
function sanitizeOptionalText(value) {
  const trimmed = String(value ?? "").trim();
  return trimmed ? trimmed : null;
}

/**
 * Returns a positive finite number or null.
 *
 * @param {unknown} value
 * @returns {number | null}
 */
function toPositiveOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Awaits a Supabase response and throws if an error is returned.
 *
 * @template T
 * @param {PromiseLike<{ data: T, error: any }>} query
 * @returns {Promise<T>}
 */
async function unwrap(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

/**
 * Retrieves the currently authenticated Supabase user ID.
 *
 * @param {any} supabase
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
  const supabase = await getSupabaseClient();
  const data = await unwrap(
    supabase.from("vehicles").select("*").order("created_at", { ascending: true })
  );
  return data || [];
}

/**
 * @param {Partial<import("../types.js").Vehicle>} payload
 * @returns {Promise<import("../types.js").Vehicle>}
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
 * @param {Partial<import("../types.js").Vehicle>} updates
 * @returns {Promise<import("../types.js").Vehicle>}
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

/**
 * @param {string} vehicleId
 * @returns {Promise<import("../types.js").FuelLog[]>}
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
 * @param {Partial<import("../types.js").FuelLog>} payload
 * @returns {Promise<import("../types.js").FuelLog>}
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
 * @param {Partial<import("../types.js").FuelLog>} updates
 * @returns {Promise<import("../types.js").FuelLog>}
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

/**
 * @param {string} vehicleId
 * @returns {Promise<import("../types.js").MaintenanceLog[]>}
 */
export async function listMaintenanceLogs(vehicleId) {
  const supabase = await getSupabaseClient();
  const data = await unwrap(
    supabase
      .from("maintenance_logs")
      .select("*")
      .eq("vehicle_id", vehicleId)
      .order("logged_at", { ascending: false })
      .order("odometer_km", { ascending: false })
  );
  return data || [];
}

/**
 * @param {Partial<import("../types.js").MaintenanceLog>} payload
 * @returns {Promise<import("../types.js").MaintenanceLog>}
 */
export async function createMaintenanceLog(payload) {
  const supabase = await getSupabaseClient();
  const userId = await getAuthenticatedUserId(supabase);

  const row = {
    user_id: userId,
    vehicle_id: payload.vehicle_id,
    logged_at: payload.logged_at,
    odometer_km: Number(payload.odometer_km) || 0,
    category: payload.category || "other",
    title: String(payload.title || "").trim(),
    workshop_name: sanitizeOptionalText(payload.workshop_name),
    total_cost: Number(payload.total_cost) || 0,
    next_due_km: toPositiveOrNull(payload.next_due_km),
    notes: sanitizeOptionalText(payload.notes)
  };

  return unwrap(supabase.from("maintenance_logs").insert(row).select().single());
}

/**
 * @param {string} logId
 * @param {Partial<import("../types.js").MaintenanceLog>} updates
 * @returns {Promise<import("../types.js").MaintenanceLog>}
 */
export async function updateMaintenanceLog(logId, updates) {
  const supabase = await getSupabaseClient();
  const payload = { ...updates };

  if ("title" in payload) {
    payload.title = String(payload.title || "").trim();
  }
  if ("workshop_name" in payload) {
    payload.workshop_name = sanitizeOptionalText(payload.workshop_name);
  }
  if ("notes" in payload) {
    payload.notes = sanitizeOptionalText(payload.notes);
  }
  if ("next_due_km" in payload) {
    payload.next_due_km = toPositiveOrNull(payload.next_due_km);
  }

  return unwrap(
    supabase.from("maintenance_logs").update(payload).eq("id", logId).select().single()
  );
}

/**
 * @param {string} logId
 * @returns {Promise<void>}
 */
export async function deleteMaintenanceLog(logId) {
  const supabase = await getSupabaseClient();
  await unwrap(supabase.from("maintenance_logs").delete().eq("id", logId));
}

/**
 * @returns {Promise<import("../types.js").FuelPriceOption[]>}
 */
export async function listFuelPrices() {
  const supabase = await getSupabaseClient();
  const data = await unwrap(
    supabase
      .from("fuel_prices")
      .select("*")
      .order("brand", { ascending: true })
      .order("price_per_liter", { ascending: true })
  );
  return data || [];
}

/**
 * @returns {Promise<import("../types.js").VehicleComponentRule[]>}
 */
export async function listVehicleComponentRules() {
  const supabase = await getSupabaseClient();
  const data = await unwrap(
    supabase
      .from("vehicle_component_rules")
      .select("*")
      .order("badge_label", { ascending: true })
      .order("category_name", { ascending: true })
  );
  return data || [];
}
