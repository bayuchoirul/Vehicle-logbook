import test from "node:test";
import assert from "node:assert/strict";

const { buildLogTimeline, groupTimelineByMonth } = await import("../js/utils/log-timeline.js");

const fuelLogs = [
  {
    id: "f1",
    vehicle_id: "v1",
    logged_at: "2026-12-03",
    odometer_km: 13060,
    liters: 3.1,
    total_cost: 46500,
    fuel_brand: "Pertalite",
    station_name: "Pertamina Cinere",
    is_full_tank: true
  },
  {
    id: "f2",
    vehicle_id: "v1",
    logged_at: "2026-11-28",
    odometer_km: 12980,
    liters: 4.2,
    total_cost: 63000,
    fuel_brand: "Pertamax",
    station_name: "Shell Fatmawati",
    is_full_tank: false
  }
];

const maintenanceLogs = [
  {
    id: "m1",
    vehicle_id: "v1",
    logged_at: "2026-12-05",
    odometer_km: 13100,
    category: "oil_change",
    title: "Ganti Oli Mesin",
    workshop_name: "AHASS",
    total_cost: 85000,
    next_due_km: 15600
  },
  {
    id: "m2",
    vehicle_id: "v1",
    logged_at: "2026-12-03",
    odometer_km: 13060,
    category: "other",
    title: "Servis Ringan",
    workshop_name: "Bengkel Jaya",
    total_cost: 25000,
    next_due_km: null
  }
];

test("buildLogTimeline merges fuel and maintenance logs newest first", () => {
  const timeline = buildLogTimeline({ fuelLogs, maintenanceLogs });

  assert.equal(timeline.length, 4);
  assert.deepEqual(
    timeline.map((entry) => entry.id),
    ["maint-m1", "fuel-f1", "maint-m2", "fuel-f2"]
  );
  assert.deepEqual(
    timeline.map((entry) => entry.kind),
    ["maintenance", "fuel", "maintenance", "fuel"]
  );
});

test("buildLogTimeline breaks same-date ties by higher odometer", () => {
  const timeline = buildLogTimeline({ fuelLogs, maintenanceLogs });
  const sameDate = timeline.filter((entry) => entry.date === "2026-12-03");

  assert.deepEqual(
    sameDate.map((entry) => entry.id),
    ["fuel-f1", "maint-m2"]
  );
});

test("buildLogTimeline searches across both record types", () => {
  const byStation = buildLogTimeline({ fuelLogs, maintenanceLogs, searchQuery: "shell" });
  assert.deepEqual(
    byStation.map((entry) => entry.id),
    ["fuel-f2"]
  );

  const byWorkshop = buildLogTimeline({ fuelLogs, maintenanceLogs, searchQuery: "ahass" });
  assert.deepEqual(
    byWorkshop.map((entry) => entry.id),
    ["maint-m1"]
  );

  const byCategoryLabel = buildLogTimeline({
    fuelLogs,
    maintenanceLogs,
    searchQuery: "ganti oli"
  });
  assert.deepEqual(
    byCategoryLabel.map((entry) => entry.id),
    ["maint-m1"]
  );

  const byKind = buildLogTimeline({ fuelLogs, maintenanceLogs, searchQuery: "servis" });
  assert.deepEqual(
    byKind.map((entry) => entry.id),
    ["maint-m1", "maint-m2"]
  );
});

test("buildLogTimeline filters by an inclusive date range", () => {
  const december = buildLogTimeline({
    fuelLogs,
    maintenanceLogs,
    dateFrom: "2026-12-01",
    dateTo: "2026-12-31"
  });

  assert.deepEqual(
    december.map((entry) => entry.id),
    ["maint-m1", "fuel-f1", "maint-m2"]
  );

  const fromOnly = buildLogTimeline({ fuelLogs, maintenanceLogs, dateFrom: "2026-12-04" });
  assert.deepEqual(
    fromOnly.map((entry) => entry.id),
    ["maint-m1"]
  );

  const toOnly = buildLogTimeline({ fuelLogs, maintenanceLogs, dateTo: "2026-11-30" });
  assert.deepEqual(
    toOnly.map((entry) => entry.id),
    ["fuel-f2"]
  );
});

test("buildLogTimeline treats range bounds as inclusive", () => {
  const exact = buildLogTimeline({
    fuelLogs,
    maintenanceLogs,
    dateFrom: "2026-12-03",
    dateTo: "2026-12-03"
  });

  assert.deepEqual(
    exact.map((entry) => entry.id),
    ["fuel-f1", "maint-m2"]
  );
});

test("buildLogTimeline combines date range with search", () => {
  const combined = buildLogTimeline({
    fuelLogs,
    maintenanceLogs,
    dateFrom: "2026-12-01",
    searchQuery: "ahass"
  });

  assert.deepEqual(
    combined.map((entry) => entry.id),
    ["maint-m1"]
  );
});

test("buildLogTimeline returns an empty list when nothing matches", () => {
  assert.deepEqual(buildLogTimeline({ fuelLogs, maintenanceLogs, searchQuery: "tidak-ada" }), []);
  assert.deepEqual(buildLogTimeline(), []);
});

test("groupTimelineByMonth keeps order and counts each month", () => {
  const timeline = buildLogTimeline({ fuelLogs, maintenanceLogs });
  const groups = groupTimelineByMonth(timeline);

  assert.deepEqual(
    groups.map((group) => group.monthKey),
    ["2026-12", "2026-11"]
  );
  assert.deepEqual(
    groups.map((group) => group.entries.length),
    [3, 1]
  );
  assert.deepEqual(
    groups[0].entries.map((entry) => entry.id),
    ["maint-m1", "fuel-f1", "maint-m2"]
  );
});
