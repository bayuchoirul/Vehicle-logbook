/**
 * Public entry point for every Supabase data access used by the app.
 *
 * Implementations live in `./vehicle/` and are grouped by domain so a change to
 * one table never touches the others.
 *
 * @module services/vehicle-service
 */

export { deleteVehicle, createVehicle, listVehicles, updateVehicle } from "./vehicle/vehicles.js";
export {
  createFuelLog,
  deleteFuelLog,
  listFuelLogs,
  updateFuelLog
} from "./vehicle/fuel-logs.js";
export {
  createMaintenanceLog,
  deleteMaintenanceLog,
  listMaintenanceLogs,
  updateMaintenanceLog
} from "./vehicle/maintenance-logs.js";
export { listFuelPrices, listVehicleComponentRules } from "./vehicle/catalog.js";
export { createTrip, deleteTrip, listTrips, updateTrip } from "./vehicle/trips.js";
export { loadActiveVehicleLogs } from "./vehicle/active-logs.js";
export { exportAllData, restoreBackup } from "./vehicle/backup.js";
