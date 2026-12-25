import { updateVehicle } from "../../services/vehicle-service.js";
import { getLocalTodayIso } from "../../utils/date.js";
import { summarizeTaxReminders } from "../../utils/metrics.js";

/**
 * Background reconciliation of vehicle tax/plate due dates from maintenance logs.
 *
 * @module controllers/dashboard/tax-sync
 */

/**
 * Syncs `tax_due_date` and `plate_due_date` on the active vehicle profile when
 * newer payment logs exist.
 *
 * @param {{
 *   isAdmin: boolean,
 *   vehicle: import("../../types.js").Vehicle | null,
 *   maintenanceLogs: import("../../types.js").MaintenanceLog[],
 *   onUpdated: (updated: import("../../types.js").Vehicle) => void
 * }} params
 */
export async function syncVehicleTaxDatesFromLogs({
  isAdmin,
  vehicle,
  maintenanceLogs,
  onUpdated
}) {
  if (!isAdmin || !vehicle) return;

  const taxItems = summarizeTaxReminders(vehicle, getLocalTodayIso(), maintenanceLogs);
  /** @type {Partial<import("../../types.js").Vehicle>} */
  const updates = {};

  for (const item of taxItems) {
    if (!item.needsProfileSync) continue;
    if (item.kind === "tax" && vehicle.tax_due_date !== item.dueDate) {
      updates.tax_due_date = item.dueDate;
    }
    if (item.kind === "plate" && vehicle.plate_due_date !== item.dueDate) {
      updates.plate_due_date = item.dueDate;
    }
  }

  if (Object.keys(updates).length === 0) return;

  try {
    const updated = await updateVehicle(vehicle.id, updates);
    onUpdated({ ...vehicle, ...updated });
  } catch {
    // Tetap lanjutkan render jika update latar belakang gagal
  }
}
