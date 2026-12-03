const OVERPASS_MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter"
];

const REQUEST_HEADERS = {
  Accept: "application/json",
  "User-Agent": "VehicleLogbookPWA/1.0 (https://vehicle-logbook-iota.vercel.app)"
};

/**
 * @param {string} url
 * @param {number} [timeoutMs=5500]
 * @returns {Promise<any>}
 */
async function fetchJsonWithTimeout(url, timeoutMs = 5500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: REQUEST_HEADERS,
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fallback search via OpenStreetMap Nominatim bounding box if Overpass mirrors are busy.
 *
 * @param {number} lat
 * @param {number} lon
 * @param {number} radiusMeters
 * @returns {Promise<any[]>}
 */
async function fetchFromNominatim(lat, lon, radiusMeters) {
  const deltaDeg = Math.max(0.01, radiusMeters / 111320);
  const viewbox = `${lon - deltaDeg},${lat + deltaDeg},${lon + deltaDeg},${lat - deltaDeg}`;
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
    "SPBU"
  )}&limit=10&bounded=1&viewbox=${encodeURIComponent(viewbox)}`;

  const items = await fetchJsonWithTimeout(url, 5000);
  if (!Array.isArray(items)) return [];

  return items.map((item, idx) => ({
    type: "node",
    id: item.osm_id || `nom-${idx}`,
    lat: Number(item.lat),
    lon: Number(item.lon),
    tags: {
      name: item.name || String(item.display_name || "").split(",")[0].trim()
    }
  }));
}

/**
 * @param {number} lat
 * @param {number} lon
 * @param {number} radius
 * @returns {string}
 */
function buildOverpassFuelQuery(lat, lon, radius) {
  return `[out:json][timeout:6];(node["amenity"="fuel"](around:${radius},${lat},${lon});way["amenity"="fuel"](around:${radius},${lat},${lon}););out center 20;`;
}

/**
 * @param {any} req
 * @param {any} res
 */
export default async function handler(req, res) {
  if (req?.method && req.method !== "GET") {
    res.setHeader?.("Allow", "GET");
    res.status(405).json({ error: "Metode tidak diizinkan." });
    return;
  }

  const rawLat = req?.query?.lat;
  const rawLon = req?.query?.lon;
  if (
    rawLat == null ||
    rawLon == null ||
    String(rawLat).trim() === "" ||
    String(rawLon).trim() === ""
  ) {
    res.status(400).json({ error: "Koordinat lat/lon tidak valid." });
    return;
  }

  const lat = Number(rawLat);
  const lon = Number(rawLon);
  const rawRadius = Number(req?.query?.radius ?? 3000);
  const radius = Number.isFinite(rawRadius)
    ? Math.min(10000, Math.max(500, Math.round(rawRadius)))
    : 3000;

  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
    res.status(400).json({ error: "Koordinat lat/lon tidak valid." });
    return;
  }

  const query = buildOverpassFuelQuery(lat, lon, radius);

  for (const mirror of OVERPASS_MIRRORS) {
    try {
      const data = await fetchJsonWithTimeout(`${mirror}?data=${encodeURIComponent(query)}`, 5500);
      if (Array.isArray(data?.elements)) {
        res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
        res.status(200).json({ elements: data.elements });
        return;
      }
    } catch {
      // Lanjut ke mirror berikutnya
    }
  }

  try {
    const elements = await fetchFromNominatim(lat, lon, radius);
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    res.status(200).json({ elements });
  } catch {
    res.status(502).json({ error: "Server pencarian SPBU sedang sibuk.", elements: [] });
  }
}