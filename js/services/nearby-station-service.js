import {
  parseOverpassStations,
  summarizeFallbackStations
} from "../utils/station-finder.js";

/**
 * Overpass mirrors tried in order. The first is the canonical instance; the
 * others are community mirrors used when the primary is slow, rate-limited, or
 * blocked. A mirror is only tried after the previous one fails, so a healthy
 * primary costs a single request.
 *
 * @type {readonly string[]}
 */
const OVERPASS_ENDPOINTS = Object.freeze([
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter"
]);

const CACHE_KEY = "vehicle-logbook-nearby-stations";
const CACHE_TTL_MS = 10 * 60 * 1000;

/**
 * @typedef {"live" | "cached" | "fallback"} NearbySource
 * @typedef {"gps-denied" | "gps-timeout" | "gps-unavailable" | "timeout" | "network" | "empty" | "unknown"} NearbyReason
 */

/**
 * Rounds coordinates so tiny GPS jitter does not miss the cache.
 *
 * @param {number} value
 * @returns {string}
 */
function roundCoord(value) {
  return Number(value).toFixed(4);
}

/**
 * @param {import("../types.js").GeoCoords} coords
 * @param {number} radiusMeters
 * @returns {string}
 */
function cacheKeyFor(coords, radiusMeters) {
  return `${roundCoord(coords.lat)},${roundCoord(coords.lon)}@${radiusMeters}`;
}

/**
 * Reads cached stations for these coordinates when the entry is still fresh.
 *
 * @param {import("../types.js").GeoCoords} coords
 * @param {number} radiusMeters
 * @returns {import("../types.js").NearbyStation[] | null}
 */
function readCache(coords, radiusMeters) {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    const entry = parsed?.[cacheKeyFor(coords, radiusMeters)];
    if (!entry || !Array.isArray(entry.stations)) return null;
    if (Date.now() - Number(entry.savedAt || 0) > CACHE_TTL_MS) return null;

    return entry.stations;
  } catch {
    return null;
  }
}

/**
 * Stores stations for these coordinates, dropping expired entries.
 *
 * @param {import("../types.js").GeoCoords} coords
 * @param {number} radiusMeters
 * @param {import("../types.js").NearbyStation[]} stations
 * @returns {void}
 */
function writeCache(coords, radiusMeters, stations) {
  try {
    const now = Date.now();
    /** @type {Record<string, any>} */
    let store = {};
    try {
      store = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "{}") || {};
    } catch {
      store = {};
    }

    for (const [key, entry] of Object.entries(store)) {
      if (now - Number(/** @type {any} */ (entry)?.savedAt || 0) > CACHE_TTL_MS) {
        delete store[key];
      }
    }

    store[cacheKeyFor(coords, radiusMeters)] = { savedAt: now, stations };
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(store));
  } catch {
    // sessionStorage can be unavailable (private mode, quota); caching is optional.
  }
}

/**
 * Resolves the user's current coordinates via browser Geolocation API.
 *
 * @param {PositionOptions} [options]
 * @returns {Promise<{ lat: number, lon: number }>}
 */
function getCurrentBrowserPosition(options = {}) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(Object.assign(new Error("Browser tidak mendukung akses lokasi GPS."), {
        reason: "gps-unavailable"
      }));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            Object.assign(
              new Error(
                "Izin lokasi ditolak. Aktifkan izin lokasi di browser untuk mencari SPBU terdekat."
              ),
              { reason: "gps-denied" }
            )
          );
          return;
        }
        if (err.code === err.TIMEOUT) {
          reject(
            Object.assign(
              new Error("Waktu pencarian sinyal GPS habis. Coba lagi di area terbuka."),
              { reason: "gps-timeout" }
            )
          );
          return;
        }
        reject(
          Object.assign(new Error("Lokasi perangkat tidak tersedia saat ini."), {
            reason: "gps-unavailable"
          })
        );
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 60000,
        ...options
      }
    );
  });
}

/**
 * Builds the Overpass QL query for fuel stations around a point.
 *
 * @param {import("../types.js").GeoCoords} coords
 * @param {number} radiusMeters
 * @returns {string}
 */
function buildOverpassQuery(coords, radiusMeters) {
  return `[out:json][timeout:6];(node["amenity"="fuel"](around:${radiusMeters},${coords.lat},${coords.lon});way["amenity"="fuel"](around:${radiusMeters},${coords.lat},${coords.lon}););out center 20;`;
}

/**
 * Fetches JSON with its own timeout so one slow mirror cannot consume the whole
 * budget of the next one.
 *
 * @param {string} url
 * @param {number} timeoutMs
 * @returns {Promise<any>}
 */
async function fetchJsonWithTimeout(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal
    });
    if (!response.ok) {
      throw Object.assign(new Error(`Server peta merespons status ${response.status}.`), {
        reason: "network",
        status: response.status
      });
    }
    return await response.json();
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw Object.assign(new Error("Koneksi ke server pencarian SPBU terlalu lambat."), {
        reason: "timeout"
      });
    }
    if (/** @type {any} */ (err)?.reason) throw err;
    throw Object.assign(new Error("Koneksi ke server pencarian SPBU terputus."), {
      reason: "network"
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Queries same-origin /api/nearby-stations first (CORS-free on Vercel), then
 * walks the Overpass mirrors. A mirror is tried when the serverless route is
 * missing (static preview), fails, times out, or is blocked by CORS.
 *
 * @param {import("../types.js").GeoCoords} coords
 * @param {number} [radiusMeters=3000]
 * @param {number} [timeoutMs=7000]
 * @param {number} [limit=5]
 * @returns {Promise<import("../types.js").NearbyStation[]>}
 */
async function fetchNearbyStationsFromOverpass(
  coords,
  radiusMeters = 3000,
  timeoutMs = 7000,
  limit = 5
) {
  const apiUrl = `/api/nearby-stations?lat=${encodeURIComponent(
    String(coords.lat)
  )}&lon=${encodeURIComponent(String(coords.lon))}&radius=${encodeURIComponent(
    String(radiusMeters)
  )}`;

  try {
    const json = await fetchJsonWithTimeout(apiUrl, timeoutMs);
    const stations = parseOverpassStations(json, coords, limit);
    if (stations.length) return stations;
  } catch {
    // Fall through to the public mirrors below.
  }

  const query = buildOverpassQuery(coords, radiusMeters);
  /** @type {any} */
  let lastError = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const json = await fetchJsonWithTimeout(
        `${endpoint}?data=${encodeURIComponent(query)}`,
        timeoutMs
      );
      return parseOverpassStations(json, coords, limit);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || Object.assign(new Error("Semua server peta gagal dihubungi."), {
    reason: "network"
  });
}

/**
 * Finds nearest fuel stations via GPS + Overpass API, falling back to local fuel history.
 *
 * @param {{
 *   fuelLogs?: import("../types.js").FuelLog[],
 *   radiusMeters?: number,
 *   limit?: number,
 *   forceRefresh?: boolean
 * }} [params]
 * @returns {Promise<{
 *   source: NearbySource,
 *   stations: import("../types.js").NearbyStation[],
 *   coords: import("../types.js").GeoCoords | null,
 *   warningMessage: string,
 *   reason: NearbyReason | null,
 *   canRetry: boolean
 * }>}
 */
export async function findNearbyStations({
  fuelLogs = [],
  radiusMeters = 3000,
  limit = 5,
  forceRefresh = false
} = {}) {
  const fallbackStations = summarizeFallbackStations(fuelLogs, limit);

  let coords = null;
  try {
    coords = await getCurrentBrowserPosition();
  } catch (err) {
    const reason = /** @type {any} */ (err)?.reason || "gps-unavailable";
    return {
      source: "fallback",
      stations: fallbackStations,
      coords: null,
      warningMessage: err instanceof Error ? err.message : "Gagal membaca lokasi GPS.",
      reason,
      canRetry: true
    };
  }

  if (!forceRefresh) {
    const cached = readCache(coords, radiusMeters);
    if (cached?.length) {
      return {
        source: "cached",
        stations: cached.slice(0, limit),
        coords,
        warningMessage: "",
        reason: null,
        canRetry: true
      };
    }
  }

  try {
    const liveStations = await fetchNearbyStationsFromOverpass(coords, radiusMeters, 7000, limit);

    if (liveStations.length > 0) {
      writeCache(coords, radiusMeters, liveStations);
      return {
        source: "live",
        stations: liveStations.slice(0, limit),
        coords,
        warningMessage: "",
        reason: null,
        canRetry: true
      };
    }

    return {
      source: "fallback",
      stations: fallbackStations,
      coords,
      warningMessage: `Tidak ditemukan SPBU dalam radius ${Math.round(
        radiusMeters / 1000
      )} km. Menampilkan riwayat SPBU Anda.`,
      reason: "empty",
      canRetry: true
    };
  } catch (err) {
    const reason = /** @type {any} */ (err)?.reason || "unknown";
    const message =
      err instanceof Error ? err.message : "Gagal memuat SPBU terdekat.";

    return {
      source: "fallback",
      stations: fallbackStations,
      coords,
      warningMessage: message,
      reason,
      canRetry: true
    };
  }
}

/**
 * Clears the nearby-station cache, e.g. after the user taps "Coba lagi".
 *
 * @returns {void}
 */
export function clearNearbyStationsCache() {
  try {
    sessionStorage.removeItem(CACHE_KEY);
  } catch {
    // ignore
  }
}
