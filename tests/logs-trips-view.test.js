import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTripRow,
  filterTrips,
  groupTripsByMonth
} from "../js/controllers/logs/trips-view.js";

/** @returns {import("../js/types.js").Trip} */
function trip(overrides = {}) {
  return {
    id: "t1",
    vehicle_id: "v1",
    started_at: "2026-12-24",
    origin: "SPBU Krukut",
    destination: "Rumah Andara",
    distance_km: 94,
    odometer_start: 53914,
    odometer_end: 54008,
    notes: null,
    ...overrides
  };
}

test("sorts trips newest first", () => {
  const result = filterTrips([
    trip({ id: "a", started_at: "2026-11-01" }),
    trip({ id: "b", started_at: "2026-12-24" }),
    trip({ id: "c", started_at: "2026-12-01" })
  ]);
  assert.deepEqual(
    result.map((t) => t.id),
    ["b", "c", "a"]
  );
});

test("filters by the shared date range", () => {
  const trips = [
    trip({ id: "a", started_at: "2026-11-01" }),
    trip({ id: "b", started_at: "2026-12-24" })
  ];
  assert.deepEqual(
    filterTrips(trips, { dateFrom: "2026-12-01" }).map((t) => t.id),
    ["b"]
  );
  assert.deepEqual(
    filterTrips(trips, { dateTo: "2026-11-30" }).map((t) => t.id),
    ["a"]
  );
  assert.equal(filterTrips(trips, { dateFrom: "2026-12-01", dateTo: "2026-12-31" }).length, 1);
});

test("searches origin, destination and notes", () => {
  const trips = [
    trip({ id: "a", origin: "SPBU Krukut", destination: "Rumah Andara" }),
    trip({ id: "b", origin: "Kantor", destination: "Mall", notes: "lewat tol" })
  ];
  assert.deepEqual(filterTrips(trips, { searchQuery: "krukut" }).map((t) => t.id), ["a"]);
  assert.deepEqual(filterTrips(trips, { searchQuery: "MALL" }).map((t) => t.id), ["b"]);
  assert.deepEqual(filterTrips(trips, { searchQuery: "tol" }).map((t) => t.id), ["b"]);
  assert.equal(filterTrips(trips, { searchQuery: "tidak ada" }).length, 0);
});

test("keeps trips without a date only when no range is set", () => {
  const trips = [trip({ id: "a", started_at: "" })];
  assert.equal(filterTrips(trips).length, 1);
  assert.equal(filterTrips(trips, { dateFrom: "2026-01-01" }).length, 0);
});

test("groups trips into month buckets preserving order", () => {
  const groups = groupTripsByMonth([
    trip({ id: "a", started_at: "2026-12-24" }),
    trip({ id: "b", started_at: "2026-12-01" }),
    trip({ id: "c", started_at: "2026-11-05" })
  ]);
  assert.deepEqual(
    groups.map((g) => [g.monthKey, g.trips.length]),
    [
      ["2026-12", 2],
      ["2026-11", 1]
    ]
  );
});

test("buildTripRow escapes user text and shows distance", () => {
  const html = buildTripRow(
    trip({ origin: "<img src=x onerror=alert(1)>", destination: "A & B", notes: "<b>hi</b>" })
  );
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x/);
  assert.match(html, /A &amp; B/);
  assert.match(html, /&lt;b&gt;hi&lt;\/b&gt;/);
  assert.match(html, /94 km/);
  assert.match(html, /data-trip-id="t1"/);
});

test("buildTripRow omits the odometer line when it is missing", () => {
  const html = buildTripRow(trip({ odometer_start: null, odometer_end: null }));
  assert.doesNotMatch(html, /→ 54008/);
  assert.match(html, /Perjalanan/);
});
