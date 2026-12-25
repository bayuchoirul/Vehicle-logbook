import test from "node:test";
import assert from "node:assert/strict";

/**
 * Installs a fake browser environment: sessionStorage, geolocation and fetch.
 * `fetch` is scripted per URL prefix so each test controls which endpoint fails.
 *
 * @param {{
 *   coords?: { lat: number, lon: number },
 *   fetchImpl?: (url: string) => any
 * }} [options]
 */
function installBrowser({ coords = { lat: -6.2, lon: 106.8 }, fetchImpl } = {}) {
  const store = new Map();

  globalThis.sessionStorage = /** @type {any} */ ({
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
  });

  // Node exposes `navigator` as a getter-only global, so it must be redefined.
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    writable: true,
    value: {
      geolocation: {
        getCurrentPosition: (ok) =>
          ok({ coords: { latitude: coords.lat, longitude: coords.lon } })
      }
    }
  });

  const calls = [];
  globalThis.fetch = /** @type {any} */ (async (url) => {
    calls.push(String(url));
    return (fetchImpl || (() => jsonResponse({})))(String(url));
  });

  return { store, calls };
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  };
}

const ONE_STATION = {
  elements: [
    { type: "node", id: 1, lat: -6.201, lon: 106.801, tags: { amenity: "fuel", brand: "Pertamina", name: "SPBU Test" } }
  ]
};

test("falls back to the next Overpass mirror when the first one fails", async () => {
  const { calls } = installBrowser({
    fetchImpl: (url) => {
      if (url.startsWith("/api/nearby-stations")) return jsonResponse({}, 404);
      if (url.includes("overpass-api.de")) return jsonResponse({}, 504);
      return jsonResponse(ONE_STATION);
    }
  });

  const { findNearbyStations } = await import("../js/services/nearby-station-service.js");
  const result = await findNearbyStations({ forceRefresh: true });

  assert.equal(result.source, "live");
  assert.equal(result.stations.length, 1);
  assert.ok(calls.some((u) => u.includes("overpass.kumi.systems")), calls.join("\n"));
});

test("uses the serverless route when it answers, without touching a mirror", async () => {
  const { calls } = installBrowser({ fetchImpl: () => jsonResponse(ONE_STATION) });

  const { findNearbyStations } = await import("../js/services/nearby-station-service.js");
  const result = await findNearbyStations({ forceRefresh: true });

  assert.equal(result.source, "live");
  assert.equal(calls.length, 1);
  assert.ok(calls[0].startsWith("/api/nearby-stations"));
});

test("caches results per coordinate and serves them on the next call", async () => {
  const { calls } = installBrowser({ fetchImpl: () => jsonResponse(ONE_STATION) });

  const { findNearbyStations } = await import("../js/services/nearby-station-service.js");
  const first = await findNearbyStations({ forceRefresh: true });
  assert.equal(first.source, "live");

  const callsAfterFirst = calls.length;
  const second = await findNearbyStations();

  assert.equal(second.source, "cached");
  assert.equal(second.stations.length, 1);
  assert.equal(calls.length, callsAfterFirst, "cache hit must not hit the network");
});

test("forceRefresh bypasses the cache", async () => {
  const { calls } = installBrowser({ fetchImpl: () => jsonResponse(ONE_STATION) });

  const { findNearbyStations } = await import("../js/services/nearby-station-service.js");
  await findNearbyStations({ forceRefresh: true });
  const before = calls.length;
  const again = await findNearbyStations({ forceRefresh: true });

  assert.equal(again.source, "live");
  assert.ok(calls.length > before);
});

test("reports gps-denied with a retry flag when permission is refused", async () => {
  installBrowser({ fetchImpl: () => jsonResponse(ONE_STATION) });
  globalThis.navigator.geolocation.getCurrentPosition = /** @type {any} */ (
    (_ok, fail) => fail({ code: 1, PERMISSION_DENIED: 1 })
  );

  const { findNearbyStations } = await import("../js/services/nearby-station-service.js");
  const result = await findNearbyStations({ forceRefresh: true });

  assert.equal(result.source, "fallback");
  assert.equal(result.reason, "gps-denied");
  assert.equal(result.canRetry, true);
  assert.match(result.warningMessage, /Izin lokasi ditolak/);
});

test("reports empty when every mirror answers without stations", async () => {
  installBrowser({ fetchImpl: () => jsonResponse({ elements: [] }) });

  const { findNearbyStations } = await import("../js/services/nearby-station-service.js");
  const result = await findNearbyStations({ forceRefresh: true });

  assert.equal(result.source, "fallback");
  assert.equal(result.reason, "empty");
  assert.match(result.warningMessage, /Tidak ditemukan SPBU/);
});

test("reports network when every endpoint throws", async () => {
  installBrowser({
    fetchImpl: () => {
      throw new TypeError("Failed to fetch");
    }
  });

  const { findNearbyStations } = await import("../js/services/nearby-station-service.js");
  const result = await findNearbyStations({ forceRefresh: true });

  assert.equal(result.source, "fallback");
  assert.equal(result.reason, "network");
  assert.equal(result.canRetry, true);
});
