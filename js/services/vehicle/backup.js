import { createFuelLog, listFuelLogs } from "./fuel-logs.js";
import { createMaintenanceLog, listMaintenanceLogs } from "./maintenance-logs.js";
import { createVehicle, listVehicles } from "./vehicles.js";
import { buildBackupPayload } from "../../utils/backup.js";

/**
 * Full-account backup and restore. Export reads every vehicle plus both log
 * tables; restore recreates vehicles first and remaps log foreign keys onto the
 * new vehicle ids.
 *
 * @module services/vehicle/backup
 */

/**
 * @returns {Promise<import("../../utils/backup.js").BackupPayload>}
 */
export async function exportAllData() {
  const vehicles = await listVehicles();

  const perVehicle = await Promise.all(
    vehicles.map(async (vehicle) => {
      const [fuelLogs, maintenanceLogs] = await Promise.all([
        listFuelLogs(vehicle.id),
        listMaintenanceLogs(vehicle.id)
      ]);
      return { fuelLogs, maintenanceLogs };
    })
  );

  return buildBackupPayload({
    vehicles,
    fuelLogs: perVehicle.flatMap((entry) => entry.fuelLogs),
    maintenanceLogs: perVehicle.flatMap((entry) => entry.maintenanceLogs)
  });
}

/**
 * @typedef {Object} RestoreProgress
 * @property {"vehicle" | "fuel" | "maintenance"} phase
 * @property {number} done
 * @property {number} total
 */

/**
 * @typedef {Object} RestoreResult
 * @property {number} vehicles
 * @property {number} fuelLogs
 * @property {number} maintenanceLogs
 * @property {number} skippedLogs
 */

/**
 * @param {import("../../utils/backup.js").BackupPayload} payload
 * @param {{ onProgress?: (progress: RestoreProgress) => void }} [options]
 * @returns {Promise<RestoreResult>}
 */
export async function restoreBackup(payload, { onProgress } = {}) {
  const vehicles = payload?.vehicles || [];
  const fuelLogs = payload?.fuel_logs || [];
  const maintenanceLogs = payload?.maintenance_logs || [];

  /** @type {Map<string, string>} */
  const idMap = new Map();
  let vehiclesCreated = 0;

  for (const vehicle of vehicles) {
    const created = await createVehicle({
      name: vehicle.name,
      vehicle_type: vehicle.vehicle_type,
      plate_number: vehicle.plate_number,
      brand_model: vehicle.brand_model,
      fuel_type: vehicle.fuel_type,
      tank_capacity_liters: vehicle.tank_capacity_liters,
      initial_odometer_km: vehicle.initial_odometer_km,
      tax_due_date: vehicle.tax_due_date,
      plate_due_date: vehicle.plate_due_date,
      whatsapp_number: vehicle.whatsapp_number
    });
    idMap.set(String(vehicle.id), created.id);
    vehiclesCreated += 1;
    onProgress?.({ phase: "vehicle", done: vehiclesCreated, total: vehicles.length });
  }

  let fuelCreated = 0;
  let skippedLogs = 0;

  for (const log of fuelLogs) {
    const vehicleId = idMap.get(String(log.vehicle_id));
    if (!vehicleId) {
      skippedLogs += 1;
      continue;
    }
    await createFuelLog({
      vehicle_id: vehicleId,
      logged_at: log.logged_at,
      odometer_km: log.odometer_km,
      liters: log.liters,
      total_cost: log.total_cost,
      price_per_liter: log.price_per_liter,
      fuel_brand: log.fuel_brand,
      station_name: log.station_name,
      is_full_tank: log.is_full_tank
    });
    fuelCreated += 1;
    onProgress?.({ phase: "fuel", done: fuelCreated, total: fuelLogs.length });
  }

  let maintenanceCreated = 0;
  for (const log of maintenanceLogs) {
    const vehicleId = idMap.get(String(log.vehicle_id));
    if (!vehicleId) {
      skippedLogs += 1;
      continue;
    }
    await createMaintenanceLog({
      vehicle_id: vehicleId,
      logged_at: log.logged_at,
      odometer_km: log.odometer_km,
      category: log.category,
      title: log.title,
      workshop_name: log.workshop_name,
      total_cost: log.total_cost,
      next_due_km: log.next_due_km,
      notes: log.notes
    });
    maintenanceCreated += 1;
    onProgress?.({
      phase: "maintenance",
      done: maintenanceCreated,
      total: maintenanceLogs.length
    });
  }

  return {
    vehicles: vehiclesCreated,
    fuelLogs: fuelCreated,
    maintenanceLogs: maintenanceCreated,
    skippedLogs
  };
}
