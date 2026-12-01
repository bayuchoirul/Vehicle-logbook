import {
  parseOverpassStations,
  summarizeFallbackStations
} from "../utils/station-finder.js";

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter"
];

/**
 * Resolves the user's current coordinates via browser Geolocation API.
 *
 * @param {PositionOptions} [options]
 * @returns {Promise<{ lat: number, lon: number }>}
 */
export function getCurrentBrowserPosition(options = {}) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("Browser tidak mendukung akses lokasi GPS."));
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
            new Error(
              "Izin lokasi ditolak. Aktifkan izin lokasi di browser untuk mencari SPBU terdekat."
            )
          );
          return;
        }
        if (err.code === err.TIMEOUT) {
          reject(new Error("Waktu pencarian sinyal GPS habis. Coba lagi di area terbuka."));
          return;
        }
        reject(new Error("Lokasi perangkat tidak tersedia saat ini."));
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
 * Fetches fuel stations from a single Overpass mirror using a CORS-safe GET request.
 *
 * @param {string} endpoint
 * @param {string} query
 * @param {number} timeoutMs
 * @returns {Promise<any>}
 */
async function queryOverpassEndpoint(endpoint, query, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `${endpoint}?data=${encodeURIComponent(query)}`;
    const response = await fetch(url, {
      method: "GET",
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`Server peta merespons status ${response.status}.`);
    }

    return await response.json();
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("Koneksi ke server pencarian SPBU terlalu lambat.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Queries OpenStreetMap Overpass API for fuel stations around given coordinates.
 *
 * @param {{ lat: number, lon: number }} coords
 * @param {number} [radiusMeters=3000]
 * @param {number} [timeoutMs=6000]
 * @returns {Promise<import("../utils/station-finder.js").NearbyStation[]>}
 */
export async function fetchNearbyStationsFromOverpass(
  coords,
  radiusMeters = 3000,
  timeoutMs = 6000
) {
  const query = `[out:json][timeout:6];(node["amenity"="fuel"](around:${radiusMeters},${coords.lat},${coords.lon});way["amenity"="fuel"](around:${radiusMeters},${coords.lat},${coords.lon}););out center tags 20;`;

  /** @type {unknown} */
  let lastError = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const json = await queryOverpassEndpoint(endpoint, query, timeoutMs);
      return parseOverpassStations(json, coords, 5);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Server pencarian SPBU sedang sibuk.");
}

/**
 * Finds nearest fuel stations via GPS + Overpass API, falling back to local fuel history.
 *
 * @param {{
 *   fuelLogs?: import("../types.js").FuelLog[],
 *   radiusMeters?: number,
 *   limit?: number
 * }} [params]
 * @returns {Promise<{
 *   source: "live" | "fallback",
 *   stations: import("../utils/station-finder.js").NearbyStation[],
 *   coords: { lat: number, lon: number } | null,
 *   warningMessage: string
 * }>}
 */
export async function findNearbyStations({
  fuelLogs = [],
  radiusMeters = 3000,
  limit = 5
} = {}) {
  const fallbackStations = summarizeFallbackStations(fuelLogs, limit);

  try {
    const coords = await getCurrentBrowserPosition();
    const liveStations = await fetchNearbyStationsFromOverpass(coords, radiusMeters, 6000);

    if (liveStations.length > 0) {
      return {
        source: "live",
        stations: liveStations.slice(0, limit),
        coords,
        warningMessage: ""
      };
    }

    return {
      source: "fallback",
      stations: fallbackStations,
      coords,
      warningMessage: `Tidak ditemukan SPBU dalam radius ${Math.round(
        radiusMeters / 1000
      )} km. Menampilkan riwayat SPBU Anda.`
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Gagal memuat SPBU terdekat.";
    return {
      source: "fallback",
      stations: fallbackStations,
      coords: null,
      warningMessage: reason
    };
  }
}