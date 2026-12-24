/**
 * Backup payload building and validation. Pure functions only: no DOM and no
 * network, so the format can be tested without a browser or Supabase.
 *
 * @module utils/backup
 */

export const BACKUP_APP_ID = "vehicle-logbook";
export const BACKUP_SCHEMA_VERSION = 1;

/**
 * @typedef {Object} BackupPayload
 * @property {string} app
 * @property {number} schema_version
 * @property {string} exported_at
 * @property {import("../types.js").Vehicle[]} vehicles
 * @property {import("../types.js").FuelLog[]} fuel_logs
 * @property {import("../types.js").MaintenanceLog[]} maintenance_logs
 */

/**
 * @typedef {Object} BackupSummary
 * @property {number} vehicles
 * @property {number} fuelLogs
 * @property {number} maintenanceLogs
 * @property {string} exportedAt
 */

/**
 * @param {unknown} value
 * @returns {any[]}
 */
function asArray(value) {
  return Array.isArray(value) ? value : [];
}

/**
 * @param {{
 *   vehicles?: import("../types.js").Vehicle[],
 *   fuelLogs?: import("../types.js").FuelLog[],
 *   maintenanceLogs?: import("../types.js").MaintenanceLog[],
 *   exportedAt?: string
 * }} [params]
 * @returns {BackupPayload}
 */
export function buildBackupPayload({
  vehicles = [],
  fuelLogs = [],
  maintenanceLogs = [],
  exportedAt = new Date().toISOString()
} = {}) {
  return {
    app: BACKUP_APP_ID,
    schema_version: BACKUP_SCHEMA_VERSION,
    exported_at: exportedAt,
    vehicles: asArray(vehicles),
    fuel_logs: asArray(fuelLogs),
    maintenance_logs: asArray(maintenanceLogs)
  };
}

/**
 * @param {BackupPayload} payload
 * @returns {BackupSummary}
 */
export function summarizeBackup(payload) {
  return {
    vehicles: asArray(payload?.vehicles).length,
    fuelLogs: asArray(payload?.fuel_logs).length,
    maintenanceLogs: asArray(payload?.maintenance_logs).length,
    exportedAt: String(payload?.exported_at || "")
  };
}

/**
 * Parses and validates a backup file. Throws a user-facing Indonesian error
 * when the file is not a usable backup.
 *
 * @param {string} text
 * @returns {BackupPayload}
 */
export function parseBackupPayload(text) {
  let parsed;
  try {
    parsed = JSON.parse(String(text ?? ""));
  } catch {
    throw new Error("File backup bukan JSON yang valid.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Struktur file backup tidak dikenali.");
  }

  if (parsed.app !== BACKUP_APP_ID) {
    throw new Error("File ini bukan backup Vehicle Logbook.");
  }

  const version = Number(parsed.schema_version);
  if (!Number.isFinite(version) || version < 1) {
    throw new Error("Versi skema backup tidak dikenali.");
  }
  if (version > BACKUP_SCHEMA_VERSION) {
    throw new Error(
      `Backup dibuat oleh versi aplikasi yang lebih baru (skema ${version}). Perbarui aplikasi lalu coba lagi.`
    );
  }

  const vehicles = asArray(parsed.vehicles).filter(
    (vehicle) => vehicle && typeof vehicle === "object" && vehicle.id
  );
  if (!vehicles.length) {
    throw new Error("Backup tidak berisi kendaraan apa pun.");
  }

  const vehicleIds = new Set(vehicles.map((vehicle) => String(vehicle.id)));
  const fuelLogs = asArray(parsed.fuel_logs).filter(
    (log) => log && typeof log === "object" && vehicleIds.has(String(log.vehicle_id))
  );
  const maintenanceLogs = asArray(parsed.maintenance_logs).filter(
    (log) => log && typeof log === "object" && vehicleIds.has(String(log.vehicle_id))
  );

  return {
    app: BACKUP_APP_ID,
    schema_version: version,
    exported_at: String(parsed.exported_at || ""),
    vehicles,
    fuel_logs: fuelLogs,
    maintenance_logs: maintenanceLogs
  };
}

/**
 * @param {string} [isoDate]
 * @returns {string}
 */
export function buildBackupFilename(isoDate = new Date().toISOString()) {
  const stamp = String(isoDate).slice(0, 10) || "backup";
  return `vehicle-logbook-backup-${stamp}.json`;
}
