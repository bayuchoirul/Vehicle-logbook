import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMonthlyReportCsv,
  calculateLitersFromCost,
  calculateNextTaxDueDate,
  formatMonthlyReportText,
  parseNumericInput,
  resolveDefaultReportMonth,
  summarizeFuelBrandBreakdown,
  summarizeMonthlyReport,
  summarizeMonthlySpend,
  summarizeServiceReminders,
  summarizeVehicleTelemetry
} from "../js/utils/metrics.js";

test("calculateLitersFromCost computes 3-decimal liters safely", () => {
  assert.equal(calculateLitersFromCost(22300, 10000), 2.23);
  assert.equal(calculateLitersFromCost(0, 10000), 0);
  assert.equal(calculateLitersFromCost(25000, 0), 0);
});

test("summarizeVehicleTelemetry computes Rp/km breakdown, shares, and rare-usage rhythm", () => {
  const vehicle = {
    id: "v-vario",
    name: "Honda Vario 110 eSP",
    initial_odometer_km: 52000,
    tank_capacity_liters: 3.7
  };

  const fuelLogs = [
    {
      id: "f1",
      vehicle_id: "v-vario",
      logged_at: "2026-08-28",
      odometer_km: 52000,
      liters: 3.0,
      total_cost: 30000,
      fuel_brand: "Pertalite",
      is_full_tank: true
    },
    {
      id: "f2",
      vehicle_id: "v-vario",
      logged_at: "2026-11-10",
      odometer_km: 53000,
      liters: 2.5,
      total_cost: 30000,
      fuel_brand: "Pertamax",
      is_full_tank: true
    }
  ];

  const maintenanceLogs = [
    {
      id: "m1",
      vehicle_id: "v-vario",
      logged_at: "2026-10-01",
      odometer_km: 52500,
      category: "oil_change",
      title: "Oli Mesin (Engine Oil)",
      total_cost: 90000,
      next_due_km: 55000
    }
  ];

  const summary = summarizeVehicleTelemetry(vehicle, fuelLogs, maintenanceLogs, "2026-11-29");

  assert.equal(summary.currentOdometer, 53000);
  assert.equal(summary.trackedDistance, 1000);
  assert.equal(summary.totalFuelCost, 60000);
  assert.equal(summary.totalMaintenanceCost, 90000);
  assert.equal(summary.totalSpend, 150000);
  assert.equal(summary.fuelCostPerKm, 60);
  assert.equal(summary.maintCostPerKm, 90);
  assert.equal(summary.totalCostPerKm, 150);
  assert.equal(Math.round(summary.fuelSharePct), 40);
  assert.equal(Math.round(summary.maintSharePct), 60);
  assert.equal(summary.avgKmPerFill, 500);
  assert.equal(summary.daysSinceLastLog, 19);
  assert.ok(summary.avgKmPerMonth !== null && Math.abs(summary.avgKmPerMonth - 1000 / 3.1) < 0.01);
});

test("summarizeMonthlyReport aggregates 1-month fuel, service, distance, and plain-text output", () => {
  const vehicle = {
    id: "v-vario",
    name: "Vario 110 Esp",
    plate_number: "B 6667 ZNO",
    initial_odometer_km: 52840
  };

  const fuelLogs = [
    {
      id: "f1",
      vehicle_id: "v-vario",
      logged_at: "2026-11-10",
      odometer_km: 52920,
      liters: 2.21,
      total_cost: 22100,
      fuel_brand: "Pertalite",
      station_name: "SPBU Cinere"
    },
    {
      id: "f2",
      vehicle_id: "v-vario",
      logged_at: "2026-11-28",
      odometer_km: 53013,
      liters: 2.22,
      total_cost: 22200,
      fuel_brand: "Pertalite",
      station_name: "SPBU Jagakarsa"
    }
  ];

  const maintenanceLogs = [
    {
      id: "m1",
      vehicle_id: "v-vario",
      logged_at: "2026-11-15",
      odometer_km: 52950,
      category: "oil_change",
      title: "Ganti Oli Mesin & Gardan",
      workshop_name: "AHASS Depok",
      total_cost: 85000
    }
  ];

  const report = summarizeMonthlyReport(vehicle, fuelLogs, maintenanceLogs, "2026-11");
  assert.equal(report.monthKey, "2026-11");
  assert.equal(report.monthLabel, "November 2026");
  assert.equal(report.startOdometer, 52840);
  assert.equal(report.endOdometer, 53013);
  assert.equal(report.distanceKm, 173);
  assert.equal(report.fuel.fillCount, 2);
  assert.ok(Math.abs(report.fuel.totalLiters - 4.43) < 0.001);
  assert.equal(report.fuel.totalCost, 44300);
  assert.equal(report.maintenance.serviceCount, 1);
  assert.equal(report.maintenance.totalCost, 85000);
  assert.equal(report.totalCost, 129300);

  const text = formatMonthlyReportText(vehicle, report);
  assert.match(text, /NOVEMBER 2026/);
  assert.match(text, /Ganti Oli Mesin & Gardan/);
  assert.match(text, /173 km/);

  const emptyReport = summarizeMonthlyReport(vehicle, fuelLogs, maintenanceLogs, "2026-12");
  assert.equal(emptyReport.distanceKm, 0);
  assert.equal(emptyReport.fuel.costPerKm, null);
  assert.equal(emptyReport.totalCost, 0);
});

test("summarizeVehicleTelemetry returns null distance-based metrics when trackedDistance is 0", () => {
  const vehicle = {
    id: "v-new",
    name: "Motor Baru",
    initial_odometer_km: 1000
  };

  const summary = summarizeVehicleTelemetry(vehicle, [], [], "2026-11-29");
  assert.equal(summary.currentOdometer, 1000);
  assert.equal(summary.trackedDistance, 0);
  assert.equal(summary.fuelCostPerKm, null);
  assert.equal(summary.maintCostPerKm, null);
  assert.equal(summary.totalCostPerKm, null);
});

test("calculateNextTaxDueDate and service/brand summaries work accurately", () => {
  assert.equal(calculateNextTaxDueDate("2026-03-04", "tax", "2026-03-05"), "2027-03-04");
  assert.equal(calculateNextTaxDueDate("2026-03-04", "plate", "2026-03-05"), "2031-03-04");

  const reminders = summarizeServiceReminders(
    [
      {
        id: "m1",
        vehicle_id: "v1",
        logged_at: "2026-10-01",
        odometer_km: 10000,
        category: "oil_change",
        title: "Oli Mesin",
        total_cost: 65000,
        next_due_km: 12500
      }
    ],
    12200
  );
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].remainingKm, 300);

  const monthly = summarizeMonthlySpend(
    [{ id: "f1", vehicle_id: "v1", logged_at: "2026-11-28", odometer_km: 100, liters: 2.23, total_cost: 22300 }],
    [],
    2,
    "2026-11-29"
  );
  assert.equal(monthly[1].fuel, 22300);

  const brands = summarizeFuelBrandBreakdown([
    { id: "f1", vehicle_id: "v1", logged_at: "2026-11-28", odometer_km: 100, liters: 2.23, total_cost: 22300, fuel_brand: "Pertalite" }
  ]);
  assert.equal(brands[0].brand, "Pertalite");
});

test("parseNumericInput handles dot/comma decimals and empty values", () => {
  assert.equal(parseNumericInput("20200"), 20200);
  assert.equal(parseNumericInput("3,7"), 3.7);
  assert.equal(parseNumericInput("3.7"), 3.7);
  assert.equal(parseNumericInput("0"), 0);
  assert.equal(Number.isNaN(parseNumericInput("")), true);
  assert.equal(Number.isNaN(parseNumericInput(null)), true);
});

test("resolveDefaultReportMonth prefers current month when active or empty", () => {
  const fuelLogs = [
    { id: "f1", vehicle_id: "v1", logged_at: "2026-09-10", odometer_km: 100, liters: 2, total_cost: 20000 },
    { id: "f2", vehicle_id: "v1", logged_at: "2026-11-10", odometer_km: 200, liters: 2, total_cost: 20000 }
  ];

  assert.equal(resolveDefaultReportMonth(fuelLogs, [], "2026-11-29"), "2026-11");
  assert.equal(resolveDefaultReportMonth([], [], "2026-11-29"), "2026-11");
  assert.equal(resolveDefaultReportMonth(fuelLogs, [], "2026-12-03"), "2026-11");
  assert.equal(
    resolveDefaultReportMonth(
      [],
      [{ id: "m1", vehicle_id: "v1", logged_at: "2026-10-01", odometer_km: 150, category: "oil_change", title: "Oli Mesin", total_cost: 50000 }],
      "2026-12-03"
    ),
    "2026-10"
  );
});

test("buildMonthlyReportCsv emits BOM, headers, rows, escaped quotes, and summary", () => {
  const vehicle = { id: "v1", name: "Vario", plate_number: "B 6667 ZNO", initial_odometer_km: 52840 };

  const fuelLogs = [
    {
      id: "f1",
      vehicle_id: "v1",
      logged_at: "2026-11-10",
      odometer_km: 52920,
      liters: 2.21,
      total_cost: 22100,
      fuel_brand: "Pertalite",
      station_name: 'SPBU "Cinere"'
    }
  ];

  const maintenanceLogs = [
    {
      id: "m1",
      vehicle_id: "v1",
      logged_at: "2026-11-15",
      odometer_km: 52950,
      category: "oil_change",
      title: "Ganti Oli Mesin",
      workshop_name: 'AHASS "Depok"',
      total_cost: 85000
    }
  ];

  const report = summarizeMonthlyReport(vehicle, fuelLogs, maintenanceLogs, "2026-11");
  const csv = buildMonthlyReportCsv(report);

  assert.equal(csv.startsWith("\uFEFF"), true);
  assert.match(csv, /"Tanggal","Jenis","Odometer \(km\)","Deskripsi \/ Produk","Volume \(L\)","Lokasi \/ Bengkel","Biaya \(Rp\)"/);
  assert.match(csv, /"2026-11-10","BBM","52920","Pertalite","2.21","SPBU ""Cinere""","22100"/);
  assert.match(csv, /"2026-11-15","Servis","52950","Ganti Oli Mesin","","AHASS ""Depok""","85000"/);
  assert.match(csv, /"Ringkasan Bulan","November 2026","Jarak: 110 km","BBM: 22100","Servis: 85000","Total","107100"/);
  assert.equal(csv.includes("\r\n"), true);
});