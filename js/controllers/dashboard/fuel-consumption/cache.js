const CACHE_PREFIX = "vehicle_logbook_fuel_analysis_v1:";

/**
 * Local cache for the Python fuel analysis.
 *
 * @module controllers/dashboard/fuel-consumption/cache
 */

/**
 * Stable cache key so a changed log set invalidates the stored analysis.
 *
 * @param {string} vehicleId
 * @param {import("../../../types.js").FuelLog[]} fuelLogs
 * @returns {string}
 */
export function buildCacheKey(vehicleId, fuelLogs = []) {
  const signature = fuelLogs
    .map((log) => `${log.id}:${log.odometer_km}:${log.liters}:${log.total_cost}`)
    .sort()
    .join("|");
  let hash = 0;
  for (let i = 0; i < signature.length; i += 1) {
    hash = (hash * 31 + signature.charCodeAt(i)) | 0;
  }
  return `${CACHE_PREFIX}${vehicleId}:${fuelLogs.length}:${hash}`;
}

/**
 * @param {string} key
 * @returns {any | null}
 */
export function readCache(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * @param {string} key
 * @param {any} value
 */
export function writeCache(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Cache penuh atau diblokir: analisis tetap tampil dari respons jaringan.
  }
}
