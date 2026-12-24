/**
 * Shared state shape for the three vehicle-scoped pages (dashboard, log
 * history, component rules). Each page spreads its own extra fields on top, so
 * the common keys are declared once instead of three times.
 *
 * @module utils/page-state
 */

/**
 * @typedef {Object} VehiclePageState
 * @property {boolean} isAdmin
 * @property {import("../types.js").Vehicle[]} vehicles
 * @property {string} activeVehicleId
 * @property {import("../types.js").VehicleComponentRule[]} componentRules
 * @property {import("../types.js").FuelLog[]} fuelLogs
 * @property {import("../types.js").MaintenanceLog[]} maintenanceLogs
 */

/**
 * @returns {VehiclePageState}
 */
export function createVehiclePageState() {
  return {
    isAdmin: false,
    vehicles: [],
    activeVehicleId: "",
    componentRules: [],
    fuelLogs: [],
    maintenanceLogs: []
  };
}
