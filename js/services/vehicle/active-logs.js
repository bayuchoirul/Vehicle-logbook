import { listFuelLogs } from "./fuel-logs.js";
import { listMaintenanceLogs } from "./maintenance-logs.js";

/**
 * Loads both log tables for one vehicle without letting a single failing table
 * blank the other. Shared by the log history and component pages so the
 * settle-and-report policy lives in one place.
 *
 * @module services/vehicle/active-logs
 */

/**
 * @typedef {Object} ActiveVehicleLogs
 * @property {import("../../types.js").FuelLog[]} fuelLogs
 * @property {import("../../types.js").MaintenanceLog[]} maintenanceLogs
 * @property {Error | null} fuelError
 * @property {Error | null} maintenanceError
 */

/**
 * @param {string} vehicleId
 * @returns {Promise<ActiveVehicleLogs>}
 */
export async function loadActiveVehicleLogs(vehicleId) {
  if (!vehicleId) {
    return { fuelLogs: [], maintenanceLogs: [], fuelError: null, maintenanceError: null };
  }

  const [fuelResult, maintenanceResult] = await Promise.allSettled([
    listFuelLogs(vehicleId),
    listMaintenanceLogs(vehicleId)
  ]);

  return {
    fuelLogs: fuelResult.status === "fulfilled" ? fuelResult.value : [],
    maintenanceLogs: maintenanceResult.status === "fulfilled" ? maintenanceResult.value : [],
    fuelError: fuelResult.status === "rejected" ? toError(fuelResult.reason) : null,
    maintenanceError:
      maintenanceResult.status === "rejected" ? toError(maintenanceResult.reason) : null
  };
}

/**
 * @param {unknown} reason
 * @returns {Error}
 */
function toError(reason) {
  return reason instanceof Error ? reason : new Error(String(reason ?? "Galat tidak dikenal"));
}
