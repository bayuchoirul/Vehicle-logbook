import { getSupabaseClient } from "../supabase-client.js";
import {
  getAuthenticatedUserId,
  sanitizeOptionalText,
  toPositiveOrNull,
  unwrap
} from "./shared.js";

/**
 * Maintenance log CRUD.
 *
 * @module services/vehicle/maintenance-logs
 */

/**
 * @param {string} vehicleId
 * @returns {Promise<import("../../types.js").MaintenanceLog[]>}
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
 * @param {Partial<import("../../types.js").MaintenanceLog>} payload
 * @returns {Promise<import("../../types.js").MaintenanceLog>}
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
 * @param {Partial<import("../../types.js").MaintenanceLog>} updates
 * @returns {Promise<import("../../types.js").MaintenanceLog>}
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
