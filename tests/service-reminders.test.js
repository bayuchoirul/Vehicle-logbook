import test from "node:test";
import assert from "node:assert/strict";
import {
  countReminderStatuses,
  resolveRuleTypeLabel,
  summarizeRuleServiceReminders
} from "../js/utils/service-reminders.js";

const maticVehicle = {
  id: "v1",
  name: "Vario 110",
  vehicle_type: "matic",
  initial_odometer_km: 10000,
  created_at: "2026-01-01"
};

const rules = [
  {
    id: "r-oil",
    vehicle_type: "all",
    badge_label: "ENGINE",
    category_name: "Oli Mesin (Engine Oil)",
    description: "Oli mesin harian",
    default_max_km: 2500,
    default_max_months: 1,
    warn_threshold_pct: 75,
    crit_threshold_pct: 90
  },
  {
    id: "r-cvt",
    vehicle_type: "matic",
    badge_label: "CVT",
    category_name: "V-Belt CVT",
    description: "Sabuk CVT",
    default_max_km: 24000,
    default_max_months: 24,
    warn_threshold_pct: 75,
    crit_threshold_pct: 90
  },
  {
    id: "r-chain",
    vehicle_type: "bebek",
    badge_label: "DRIVETRAIN",
    category_name: "Rantai & Gir",
    description: "Rantai bebek",
    default_max_km: 10000,
    default_max_months: 12,
    warn_threshold_pct: 75,
    crit_threshold_pct: 90
  }
];

function oilLog(loggedAt, odometerKm) {
  return {
    id: `m-${loggedAt}`,
    vehicle_id: "v1",
    logged_at: loggedAt,
    odometer_km: odometerKm,
    category: "oil_change",
    title: "Ganti Oli Mesin",
    total_cost: 60000
  };
}

test("reminders are derived from maintenance log history and filtered by vehicle type", () => {
  const rows = summarizeRuleServiceReminders({
    rules,
    maintenanceLogs: [oilLog("2026-12-01", 12000)],
    vehicle: maticVehicle,
    runningOdo: 12300,
    initialOdo: 10000,
    todayIso: "2026-12-06"
  });

  assert.deepEqual(
    rows.map((row) => row.ruleId).sort(),
    ["r-cvt", "r-oil"]
  );

  const oil = rows.find((row) => row.ruleId === "r-oil");
  assert.equal(oil?.hasServiceHistory, true);
  assert.equal(oil?.lastServiceDate, "2026-12-01");
  assert.equal(oil?.lastServiceOdo, 12000);
  assert.equal(oil?.nextDueKm, 14500);
  assert.equal(oil?.remainingKm, 2200);
  assert.equal(oil?.nextDueDate, "2027-01-01");
  assert.equal(oil?.remainingDays, 26);
  assert.equal(oil?.status, "due-soon");
});

test("overdue and due-soon statuses follow KM and day thresholds", () => {
  const logs = [oilLog("2026-12-01", 12000)];

  const overdue = summarizeRuleServiceReminders({
    rules,
    maintenanceLogs: logs,
    vehicle: maticVehicle,
    runningOdo: 15000,
    initialOdo: 10000,
    todayIso: "2026-12-06"
  }).find((row) => row.ruleId === "r-oil");
  assert.equal(overdue?.remainingKm, -500);
  assert.equal(overdue?.status, "overdue");

  const dueSoonKm = summarizeRuleServiceReminders({
    rules,
    maintenanceLogs: logs,
    vehicle: maticVehicle,
    runningOdo: 14100,
    initialOdo: 10000,
    todayIso: "2026-12-06"
  }).find((row) => row.ruleId === "r-oil");
  assert.equal(dueSoonKm?.remainingKm, 400);
  assert.equal(dueSoonKm?.status, "due-soon");

  const dueSoonDay = summarizeRuleServiceReminders({
    rules,
    maintenanceLogs: logs,
    vehicle: maticVehicle,
    runningOdo: 12300,
    initialOdo: 10000,
    todayIso: "2026-12-29"
  }).find((row) => row.ruleId === "r-oil");
  assert.equal(dueSoonDay?.remainingDays, 3);
  assert.equal(dueSoonDay?.status, "due-soon");
});

test("rules without service history are marked no-history and sorted last", () => {
  const rows = summarizeRuleServiceReminders({
    rules,
    maintenanceLogs: [oilLog("2026-12-01", 12000)],
    vehicle: maticVehicle,
    runningOdo: 12300,
    initialOdo: 10000,
    todayIso: "2026-12-06"
  });

  const cvt = rows.find((row) => row.ruleId === "r-cvt");
  assert.equal(cvt?.hasServiceHistory, false);
  assert.equal(cvt?.status, "no-history");
  assert.equal(rows[rows.length - 1].ruleId, "r-cvt");
});

test("countReminderStatuses and resolveRuleTypeLabel summarize the page header", () => {
  const rows = summarizeRuleServiceReminders({
    rules,
    maintenanceLogs: [oilLog("2026-12-01", 12000)],
    vehicle: maticVehicle,
    runningOdo: 15000,
    initialOdo: 10000,
    todayIso: "2026-12-06"
  });

  const counts = countReminderStatuses(rows);
  assert.equal(counts.overdue, 1);
  assert.equal(counts.noHistory, 1);
  assert.equal(counts.scheduled + counts.dueSoon, 0);

  assert.equal(resolveRuleTypeLabel(maticVehicle, "AUTO"), "Motor Matic");
  assert.equal(resolveRuleTypeLabel(maticVehicle, "bebek"), "Motor Bebek");
  assert.equal(resolveRuleTypeLabel(maticVehicle, "ALL"), "Semua Jenis Motor");
});

test("empty rule sets return an empty reminder list", () => {
  assert.deepEqual(
    summarizeRuleServiceReminders({
      rules: [],
      maintenanceLogs: [],
      vehicle: maticVehicle,
      todayIso: "2026-12-06"
    }),
    []
  );
});
