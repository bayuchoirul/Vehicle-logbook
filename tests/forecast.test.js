import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMaintenanceForecast,
  computeKmPerDay,
  computeObservationMonths,
  predictDueDate,
  summarizeTco
} from "../js/utils/forecast.js";

const fuelLogs = [
  { id: "f1", vehicle_id: "v1", logged_at: "2026-11-07", odometer_km: 50000, liters: 2, total_cost: 30000 },
  { id: "f2", vehicle_id: "v1", logged_at: "2026-11-22", odometer_km: 51500, liters: 2, total_cost: 30000 },
  { id: "f3", vehicle_id: "v1", logged_at: "2026-12-07", odometer_km: 53000, liters: 2, total_cost: 30000 }
];

test("computeKmPerDay derives the daily rate from odometer history", () => {
  const estimate = computeKmPerDay({ fuelLogs, todayIso: "2026-12-07" });

  assert.equal(estimate.kmPerDay, 100);
  assert.equal(estimate.sampleDays, 30);
  assert.equal(estimate.samplePoints, 3);
  assert.equal(estimate.confidence, "high");
});

test("computeKmPerDay returns none without enough history", () => {
  const estimate = computeKmPerDay({ fuelLogs: [fuelLogs[0]], todayIso: "2026-12-07" });
  assert.equal(estimate.kmPerDay, null);
  assert.equal(estimate.confidence, "none");
});

test("predictDueDate projects the date a component reaches its remaining km", () => {
  assert.equal(
    predictDueDate({ remainingKm: 500, kmPerDay: 100, todayIso: "2026-12-07" }),
    "2026-12-12"
  );
  assert.equal(predictDueDate({ remainingKm: 0, kmPerDay: 100, todayIso: "2026-12-07" }), "2026-12-07");
  assert.equal(predictDueDate({ remainingKm: 500, kmPerDay: null, todayIso: "2026-12-07" }), "");
  assert.equal(predictDueDate({ remainingKm: null, kmPerDay: 100, todayIso: "2026-12-07" }), "");
});

test("buildMaintenanceForecast sorts by nearest predicted date and flags status", () => {
  const rows = [
    {
      ruleId: "r1",
      categoryName: "V-Belt CVT",
      remainingKm: 2000,
      status: "due-soon",
      nextDueKm: 55000,
      nextDueDate: "",
      remainingDays: null
    },
    {
      ruleId: "r2",
      categoryName: "Kampas Rem",
      remainingKm: 100,
      status: "overdue",
      nextDueKm: 53100,
      nextDueDate: "",
      remainingDays: null
    },
    {
      ruleId: "r3",
      categoryName: "Ban Depan",
      remainingKm: null,
      status: "no-history",
      nextDueKm: null,
      nextDueDate: "",
      remainingDays: null
    }
  ];

  const forecast = buildMaintenanceForecast({
    rows: /** @type {any} */ (rows),
    kmPerDay: 100,
    todayIso: "2026-12-07"
  });

  assert.equal(forecast.length, 2);
  assert.equal(forecast[0].categoryName, "Kampas Rem");
  assert.equal(forecast[0].predictedDate, "2026-12-08");
  assert.equal(forecast[0].status, "due-soon");
  assert.equal(forecast[1].predictedDate, "2026-12-27");
  assert.equal(forecast[1].status, "scheduled");
});

test("computeObservationMonths counts the log span in months", () => {
  assert.equal(computeObservationMonths({ fuelLogs, todayIso: "2026-12-07" }), 1);
  assert.equal(computeObservationMonths({ fuelLogs: [], todayIso: "2026-12-07" }), 1);
});

test("summarizeTco projects monthly and yearly cost of ownership", () => {
  const summary = summarizeTco({
    telemetry: /** @type {any} */ ({
      totalSpend: 600000,
      trackedDistance: 3000,
      fuelSharePct: 60,
      maintSharePct: 40
    }),
    monthsObserved: 3
  });

  assert.equal(summary.totalCost, 600000);
  assert.equal(summary.costPerKm, 200);
  assert.equal(summary.monthlyCost, 200000);
  assert.equal(summary.yearlyProjection, 2400000);
  assert.equal(summary.fuelSharePct, 60);
  assert.equal(summary.maintSharePct, 40);
});

test("summarizeTco keeps cost per km empty without tracked distance", () => {
  const summary = summarizeTco({
    telemetry: /** @type {any} */ ({ totalSpend: 0, trackedDistance: 0 }),
    monthsObserved: 1
  });

  assert.equal(summary.costPerKm, null);
  assert.equal(summary.monthlyCost, null);
  assert.equal(summary.yearlyProjection, null);
});
