/**
 * @typedef {{ lat: number, lon: number }} GeoCoords
 *
 * @typedef {{
 *   id: string,
 *   name: string,
 *   brand: string,
 *   lat: number | null,
 *   lon: number | null,
 *   distanceMeters: number | null,
 *   distanceLabel: string,
 *   mapsUrl: string,
 *   source: "live" | "fallback",
 *   visitCount?: number,
 *   lastFuelProduct?: string | null
 * }} NearbyStation
 */

const BRAND_RULES = [
  { brand: "Pertamina", keywords: ["pertamina", "pertashop", "spbu 31", "spbu 34", "spbu 44", "spbu 54"] },
  { brand: "Shell", keywords: ["shell"] },
  { brand: "BP", keywords: ["bp ", "bp-", "bp akr", "british petroleum"] },
  { brand: "Vivo", keywords: ["vivo"] }
];

/**
 * Calculates Haversine distance in meters between two WGS84 coordinates.
 *
 * @param {number} lat1
 * @param {number} lon1
 * @param {number} lat2
 * @param {number} lon2
 * @returns {number}
 */
export function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Formats meter distance into compact Indonesian m / km label.
 *
 * @param {number | null | undefined} meters
 * @returns {string}
 */
export function formatDistanceID(meters) {
  const num = Number(meters);
  if (!Number.isFinite(num) || num < 0) return "";
  if (num < 1000) return `${Math.round(num)} m`;
  return `${(num / 1000).toFixed(1).replace(".", ",")} km`;
}

/**
 * Detects canonical fuel station brand from station name/brand/operator tags.
 *
 * @param {string} rawText
 * @returns {string}
 */
export function detectStationBrand(rawText) {
  const lower = ` ${String(rawText || "").toLowerCase()} `;
  for (const rule of BRAND_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      return rule.brand;
    }
  }
  return "Lainnya";
}

/**
 * Builds a Google Maps directions or search URL for a station.
 *
 * @param {{ name: string, lat?: number | null, lon?: number | null }} station
 * @param {GeoCoords | null} [origin]
 * @returns {string}
 */
export function buildGoogleMapsDirectionsUrl(station, origin = null) {
  if (
    typeof station.lat === "number" &&
    Number.isFinite(station.lat) &&
    typeof station.lon === "number" &&
    Number.isFinite(station.lon)
  ) {
    const dest = `${station.lat},${station.lon}`;
    const originParam =
      origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lon)
        ? `&origin=${origin.lat},${origin.lon}`
        : "";
    return `https://www.google.com/maps/dir/?api=1${originParam}&destination=${encodeURIComponent(
      dest
    )}&travelmode=driving`;
  }

  const query = station.name ? `SPBU ${station.name}` : "SPBU terdekat";
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/**
 * Parses Overpass API JSON elements into sorted, deduplicated nearby stations.
 *
 * @param {any} payload
 * @param {GeoCoords} userCoords
 * @param {number} [limit=5]
 * @returns {NearbyStation[]}
 */
export function parseOverpassStations(payload, userCoords, limit = 5) {
  const elements = Array.isArray(payload?.elements) ? payload.elements : [];

  /** @type {NearbyStation[]} */
  const candidates = [];

  for (const el of elements) {
    const lat = Number(el?.lat ?? el?.center?.lat);
    const lon = Number(el?.lon ?? el?.center?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const tags = el?.tags || {};
    const rawName = String(tags.name || tags["name:id"] || "").trim();
    const rawBrand = String(tags.brand || tags.operator || "").trim();
    const brand = detectStationBrand(`${rawName} ${rawBrand}`);

    const displayName = rawName
      ? rawName
      : rawBrand
        ? `SPBU ${rawBrand}`
        : brand !== "Lainnya"
          ? `SPBU ${brand}`
          : "SPBU Terdekat";

    const distanceMeters = calculateDistanceMeters(userCoords.lat, userCoords.lon, lat, lon);

    candidates.push({
      id: `${el.type || "node"}-${el.id || `${lat}-${lon}`}`,
      name: displayName,
      brand,
      lat,
      lon,
      distanceMeters,
      distanceLabel: formatDistanceID(distanceMeters),
      mapsUrl: buildGoogleMapsDirectionsUrl({ name: displayName, lat, lon }, userCoords),
      source: "live"
    });
  }

  candidates.sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity));

  /** @type {NearbyStation[]} */
  const deduped = [];
  for (const item of candidates) {
    const normName = item.name.toLowerCase().replace(/[^a-z0-9]/g, "");
    const isDuplicate = deduped.some((existing) => {
      const existingNorm = existing.name.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (normName !== existingNorm) return false;
      if (
        existing.lat === null ||
        existing.lon === null ||
        item.lat === null ||
        item.lon === null
      ) {
        return true;
      }
      return calculateDistanceMeters(existing.lat, existing.lon, item.lat, item.lon) < 80;
    });

    if (!isDuplicate) {
      deduped.push(item);
      if (deduped.length >= limit) break;
    }
  }

  return deduped;
}

/**
 * Extracts frequently visited stations from local fuel logs as offline/GPS fallback.
 *
 * @param {import("../types.js").FuelLog[]} [fuelLogs]
 * @param {number} [limit=5]
 * @returns {NearbyStation[]}
 */
export function summarizeFallbackStations(fuelLogs = [], limit = 5) {
  /** @type {Map<string, { name: string, count: number, latestDate: string, lastProduct: string }>} */
  const grouped = new Map();

  for (const log of fuelLogs) {
    const rawName = String(log.station_name || "").trim();
    if (!rawName) continue;

    const key = rawName.toLowerCase();
    const dateStr = String(log.logged_at || "");
    const current = grouped.get(key) || {
      name: rawName,
      count: 0,
      latestDate: dateStr,
      lastProduct: String(log.fuel_brand || "").trim()
    };

    current.count += 1;
    if (dateStr >= current.latestDate) {
      current.latestDate = dateStr;
      current.name = rawName;
      if (log.fuel_brand) current.lastProduct = String(log.fuel_brand).trim();
    }
    grouped.set(key, current);
  }

  return [...grouped.values()]
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return b.latestDate.localeCompare(a.latestDate);
    })
    .slice(0, limit)
    .map((entry, idx) => {
      const brand = detectStationBrand(`${entry.name} ${entry.lastProduct}`);
      return {
        id: `fallback-${idx}-${entry.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        name: entry.name,
        brand,
        lat: null,
        lon: null,
        distanceMeters: null,
        distanceLabel: `${entry.count}x riwayat`,
        mapsUrl: buildGoogleMapsDirectionsUrl({ name: entry.name }),
        source: "fallback",
        visitCount: entry.count,
        lastFuelProduct: entry.lastProduct || null
      };
    });
}