import {
  parseOverpassStations,
  summarizeFallbackStations
} from "../utils/station-finder.js";

const OVERPASS_FALLBACK_ENDPOINT = "https://overpass-api.de/api/interpreter";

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
 * Queries same-origin /api/nearby-stations first (CORS-free on Vercel),
 * falling back to direct Overpass GET for plain static local servers.
 *
 * @param {import("../types.js").GeoCoords} coords
 * @param {number} [radiusMeters=3000]
 * @param {number} [timeoutMs=7000]
 * @param {number} [limit=5]
 * @returns {Promise<import("../types.js").NearbyStation[]>}
 */
export async function fetchNearbyStationsFromOverpass(
  coords,
  radiusMeters = 3000,
  timeoutMs = 7000,
  limit = 5
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const apiUrl = `/api/nearby-stations?lat=${encodeURIComponent(
      String(coords.lat)
    )}&lon=${encodeURIComponent(String(coords.lon))}&radius=${encodeURIComponent(
      String(radiusMeters)
    )}`;

    const apiRes = await fetch(apiUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal
    });

    if (apiRes.ok) {
      const json = await apiRes.json();
      return parseOverpassStations(json, coords, limit);
    }

    // Fallback untuk preview lokal tanpa Vercel serverless (/api mengembalikan 404/405)
    if (apiRes.status === 404 || apiRes.status === 405) {
      const query = `[out:json][timeout:6];(node["amenity"="fuel"](around:${radiusMeters},${coords.lat},${coords.lon});way["amenity"="fuel"](around:${radiusMeters},${coords.lat},${coords.lon}););out center 20;`;
      const directRes = await fetch(
        `${OVERPASS_FALLBACK_ENDPOINT}?data=${encodeURIComponent(query)}`,
        {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: controller.signal
        }
      );
      if (!directRes.ok) {
        throw new Error(`Server peta merespons status ${directRes.status}.`);
      }
      const directJson = await directRes.json();
      return parseOverpassStations(directJson, coords, limit);
    }

    throw new Error(`Server pencarian SPBU merespons status ${apiRes.status}.`);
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
 * Finds nearest fuel stations via GPS + Overpass API, falling back to local fuel history.
 *
 * @param {{
 *   fuelLogs?: import("../types.js").FuelLog[],
 *   radiusMeters?: number,
 *   limit?: number
 * }} [params]
 * @returns {Promise<{
 *   source: "live" | "fallback",
 *   stations: import("../types.js").NearbyStation[],
 *   coords: import("../types.js").GeoCoords | null,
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
    const liveStations = await fetchNearbyStationsFromOverpass(coords, radiusMeters, 7000, limit);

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