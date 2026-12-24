import test from "node:test";
import assert from "node:assert/strict";
import { renderTripHistoryList } from "../js/controllers/dashboard/views/trips.js";

/**
 * The Riwayat tab lists every trip saved through the add-trip dialog, newest
 * first, with the odometer readings and notes that dialog captured.
 */

/**
 * @param {Partial<import("../js/types.js").Trip>} overrides
 * @returns {import("../js/types.js").Trip}
 */
function makeTrip(overrides = {}) {
  return {
    id: "t1",
    vehicle_id: "v1",
    started_at: "2026-12-24",
    origin: "SPBU Krukut",
    destination: "Rumah Andara",
    distance_km: 94,
    odometer_start: 53914,
    odometer_end: 54008,
    notes: "",
    ...overrides
  };
}

test("renderTripHistoryList shows an empty state before any trip exists", () => {
  const html = renderTripHistoryList([]);
  assert.match(html, /Belum ada perjalanan tercatat/);
  assert.match(html, /\+ Perjalanan/);
});

test("renderTripHistoryList renders route, date, distance and odometer", () => {
  const html = renderTripHistoryList([makeTrip()]);

  assert.match(html, /SPBU Krukut → Rumah Andara/);
  assert.match(html, /94,0 km/);
  assert.match(html, /53\.914 → 54\.008 km/);
  assert.match(html, /data-trip-delete="t1"/);
});

test("renderTripHistoryList orders trips newest first", () => {
  const html = renderTripHistoryList([
    makeTrip({ id: "old", started_at: "2026-12-01", origin: "Lama" }),
    makeTrip({ id: "new", started_at: "2026-12-24", origin: "Baru" })
  ]);

  assert.ok(html.indexOf("Baru") < html.indexOf("Lama"), "newest trip must come first");
});

test("renderTripHistoryList omits the odometer when readings are missing", () => {
  const html = renderTripHistoryList([
    makeTrip({ odometer_start: null, odometer_end: null })
  ]);

  assert.doesNotMatch(html, /→ 54\.008/);
  assert.match(html, /94,0 km/);
});

test("renderTripHistoryList escapes untrusted trip text", () => {
  const html = renderTripHistoryList([
    makeTrip({ origin: "<img src=x onerror=alert(1)>", notes: "<script>bad()</script>" })
  ]);

  assert.doesNotMatch(html, /<img src=x/);
  assert.doesNotMatch(html, /<script>bad\(\)<\/script>/);
  assert.match(html, /&lt;img/);
});
