import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTripTrend,
  compareTripMonths,
  deriveTripDistance,
  estimateTripFuel,
  summarizeTrips,
  tripRoute
} from "../js/utils/trip-analytics.js";

/**
 * @param {Partial<import("../js/types.js").Trip>} overrides
 * @returns {import("../js/types.js").Trip}
 */
function makeTrip(overrides = {}) {
  return {
    id: "t1",
    vehicle_id: "v1",
    started_at: "2025-01-10",
    origin: "Rumah",
    destination: "Kantor",
    distance_km: 20,
    odometer_start: null,
    odometer_end: null,
    notes: "",
    ...overrides
  };
}

test("tripRoute renders origin to destination and falls back to a dash", () => {
  assert.equal(tripRoute(makeTrip()), "Rumah → Kantor");
  assert.equal(tripRoute(makeTrip({ origin: "", destination: "Bandung" })), "— → Bandung");
  assert.equal(tripRoute(makeTrip({ origin: "Bogor", destination: "" })), "Bogor → —");
  assert.equal(tripRoute(makeTrip({ origin: "", destination: "" })), "—");
});

test("deriveTripDistance subtracts the odometers and rounds to one decimal", () => {
  assert.deepEqual(deriveTripDistance(1200, 1218.5), { distanceKm: 18.5, error: null });
  assert.deepEqual(deriveTripDistance("1.200,4", "1.218,9"), {
    distanceKm: 18.5,
    error: null
  });
});

test("deriveTripDistance leaves the distance empty when an odometer is missing", () => {
  assert.deepEqual(deriveTripDistance("", 1218), { distanceKm: null, error: null });
  assert.deepEqual(deriveTripDistance(1200, null), { distanceKm: null, error: null });
  assert.deepEqual(deriveTripDistance("abc", 1218), { distanceKm: null, error: null });
});

test("deriveTripDistance rejects an end odometer that is not greater", () => {
  assert.equal(deriveTripDistance(1200, 1200).distanceKm, null);
  assert.match(deriveTripDistance(1200, 1200).error || "", /lebih besar/);
  assert.equal(deriveTripDistance(1200, 1100).distanceKm, null);
  assert.match(deriveTripDistance(1200, 1100).error || "", /tidak boleh lebih kecil/);
});

test("summarizeTrips aggregates distance, months and routes", () => {
  const summary = summarizeTrips([
    makeTrip({ id: "a", distance_km: 20, started_at: "2025-01-05" }),
    makeTrip({ id: "b", distance_km: 30, started_at: "2025-01-20" }),
    makeTrip({
      id: "c",
      distance_km: 100,
      started_at: "2025-02-02",
      origin: "Rumah",
      destination: "Bandung"
    })
  ]);

  assert.equal(summary.count, 3);
  assert.equal(summary.totalDistanceKm, 150);
  assert.equal(summary.avgDistanceKm, 50);
  assert.equal(summary.longestTrip?.id, "c");
  assert.equal(summary.shortestTrip?.id, "a");
  assert.deepEqual(
    summary.byMonth.map((row) => row.monthKey),
    ["2025-02", "2025-01"]
  );
  assert.equal(summary.byMonth[1].count, 2);
  assert.equal(summary.byMonth[1].distanceKm, 50);
  assert.equal(summary.topRoutes[0].route, "Rumah → Kantor");
  assert.equal(summary.topRoutes[0].count, 2);
});

test("summarizeTrips tolerates empty and malformed input", () => {
  const empty = summarizeTrips();
  assert.equal(empty.count, 0);
  assert.equal(empty.totalDistanceKm, 0);
  assert.equal(empty.avgDistanceKm, 0);
  assert.equal(empty.longestTrip, null);
  assert.equal(empty.shortestTrip, null);
  assert.deepEqual(empty.byMonth, []);
  assert.deepEqual(empty.topRoutes, []);

  const withZero = summarizeTrips([makeTrip({ distance_km: 0 })]);
  assert.equal(withZero.count, 1);
  assert.equal(withZero.totalDistanceKm, 0);
  assert.equal(withZero.avgDistanceKm, 0);
  assert.equal(withZero.longestTrip, null);
});

test("estimateTripFuel converts distance and efficiency into liters and cost", () => {
  const estimate = estimateTripFuel(makeTrip({ distance_km: 30 }), {
    kmPerLiter: 12,
    pricePerLiter: 13500
  });

  assert.equal(estimate.liters, 2.5);
  assert.equal(estimate.cost, 33750);
  assert.equal(estimate.costPerKm, 1125);

  assert.deepEqual(estimateTripFuel(makeTrip({ distance_km: 0 }), { kmPerLiter: 12 }), {
    liters: null,
    cost: null,
    costPerKm: null
  });
  assert.deepEqual(estimateTripFuel(makeTrip(), { kmPerLiter: 0 }), {
    liters: null,
    cost: null,
    costPerKm: null
  });
  assert.deepEqual(estimateTripFuel(makeTrip(), {}), {
    liters: null,
    cost: null,
    costPerKm: null
  });

  const noPrice = estimateTripFuel(makeTrip({ distance_km: 24 }), { kmPerLiter: 12 });
  assert.equal(noPrice.liters, 2);
  assert.equal(noPrice.cost, null);
  assert.equal(noPrice.costPerKm, null);
});

test("buildTripTrend sorts the series and rolls it up per month", () => {
  const trend = buildTripTrend(
    [
      makeTrip({ id: "b", distance_km: 24, started_at: "2025-02-11" }),
      makeTrip({ id: "a", distance_km: 12, started_at: "2025-01-15" })
    ],
    { kmPerLiter: 12, pricePerLiter: 12000 }
  );

  assert.deepEqual(
    trend.series.map((point) => point.id),
    ["a", "b"]
  );
  assert.equal(trend.series[0].liters, 1);
  assert.equal(trend.series[0].cost, 12000);
  assert.equal(trend.series[0].costPerKm, 1000);
  assert.equal(trend.series[0].route, "Rumah → Kantor");

  assert.deepEqual(
    trend.monthly.map((row) => row.monthKey),
    ["2025-02", "2025-01"]
  );
  assert.equal(trend.monthly[0].count, 1);
  assert.equal(trend.monthly[0].distanceKm, 24);
  assert.equal(trend.monthly[0].liters, 2);
  assert.equal(trend.monthly[0].cost, 24000);
  assert.equal(trend.monthly[0].costPerKm, 1000);
  assert.equal(trend.avgCostPerKm, 1000);
});

test("buildTripTrend returns nulls when efficiency is unknown", () => {
  const trend = buildTripTrend([makeTrip({ distance_km: 10 })]);
  assert.equal(trend.series[0].liters, null);
  assert.equal(trend.series[0].cost, null);
  assert.equal(trend.series[0].costPerKm, null);
  assert.equal(trend.monthly[0].liters, null);
  assert.equal(trend.monthly[0].cost, null);
  assert.equal(trend.monthly[0].costPerKm, null);
  assert.equal(trend.avgCostPerKm, null);
  assert.deepEqual(buildTripTrend().series, []);
  assert.deepEqual(buildTripTrend().monthly, []);
});

test("compareTripMonths flags improving and declining cost per km from real fuel spend", () => {
  const trips = [
    makeTrip({ id: "old", distance_km: 100, started_at: "2025-01-10" }),
    makeTrip({ id: "new", distance_km: 100, started_at: "2025-02-10" })
  ];

  const improving = compareTripMonths(trips, {
    fuelLogs: [
      /** @type {any} */ ({ logged_at: "2025-01-05", total_cost: 200000 }),
      /** @type {any} */ ({ logged_at: "2025-02-05", total_cost: 150000 })
    ]
  });
  assert.equal(improving.currentMonth, "2025-02");
  assert.equal(improving.previousMonth, "2025-01");
  assert.equal(improving.currentCostPerKm, 1500);
  assert.equal(improving.previousCostPerKm, 2000);
  assert.equal(improving.deltaPct, -25);
  assert.equal(improving.direction, "improving");

  const declining = compareTripMonths(trips, {
    fuelLogs: [
      /** @type {any} */ ({ logged_at: "2025-01-05", total_cost: 150000 }),
      /** @type {any} */ ({ logged_at: "2025-02-05", total_cost: 200000 })
    ]
  });
  assert.equal(declining.deltaPct, 33.33);
  assert.equal(declining.direction, "declining");

  const stable = compareTripMonths(trips, {
    fuelLogs: [
      /** @type {any} */ ({ logged_at: "2025-01-05", total_cost: 150000 }),
      /** @type {any} */ ({ logged_at: "2025-02-05", total_cost: 150000 })
    ]
  });
  assert.equal(stable.deltaPct, 0);
  assert.equal(stable.direction, "stable");
});

test("compareTripMonths falls back to the estimated price without fuel logs", () => {
  const comparison = compareTripMonths(
    [
      makeTrip({ id: "old", distance_km: 12, started_at: "2025-01-10" }),
      makeTrip({ id: "new", distance_km: 12, started_at: "2025-02-10" })
    ],
    { kmPerLiter: 12, pricePerLiter: 12000 }
  );
  assert.equal(comparison.currentMonth, "2025-02");
  assert.equal(comparison.currentCostPerKm, 1000);
  assert.equal(comparison.previousCostPerKm, 1000);
  assert.equal(comparison.deltaPct, 0);
  assert.equal(comparison.direction, "stable");
});

test("compareTripMonths reports insufficient data below two months", () => {
  const single = compareTripMonths([makeTrip({ distance_km: 12 })], {
    kmPerLiter: 12,
    pricePerLiter: 12000
  });
  assert.equal(single.direction, "insufficient-data");
  assert.equal(single.deltaPct, null);
  assert.equal(single.previousMonth, "");
  assert.equal(single.previousCostPerKm, null);

  const none = compareTripMonths([], { kmPerLiter: 12, pricePerLiter: 12000 });
  assert.equal(none.direction, "insufficient-data");
  assert.equal(none.currentMonth, "");
  assert.equal(none.currentCostPerKm, null);
});
