import { extractIsoDate, formatDateID, formatMonthYearID, getLocalTodayIso } from "./date.js";
import { formatIDR, formatLiters, formatNumber } from "./format.js";

/**
 * Single-month fuel & maintenance report: summary, shareable text and CSV.
 *
 * @module utils/monthly-report
 */

/**
 * Resolves the default report month (YYYY-MM), preferring the current month when it has activity.
 *
 * @param {import("../types.js").FuelLog[]} [fuelLogs]
 * @param {import("../types.js").MaintenanceLog[]} [maintenanceLogs]
 * @param {string} [todayIso]
 * @returns {string}
 */
export function resolveDefaultReportMonth(
  fuelLogs = [],
  maintenanceLogs = [],
  todayIso = getLocalTodayIso()
) {
  const currentMonth = (extractIsoDate(todayIso) || getLocalTodayIso()).slice(0, 7);
  const allMonths = [
    ...fuelLogs.map((f) => String(f.logged_at || "").slice(0, 7)),
    ...maintenanceLogs.map((m) => String(m.logged_at || "").slice(0, 7))
  ]
    .filter((m) => /^\d{4}-\d{2}$/.test(m))
    .sort((a, b) => b.localeCompare(a));

  if (allMonths.includes(currentMonth) || !allMonths.length) {
    return currentMonth;
  }
  return allMonths[0];
}

/**
 * Builds a single-month (YYYY-MM) fuel & maintenance usage report.
 *
 * @param {import("../types.js").Vehicle | null} vehicle
 * @param {import("../types.js").FuelLog[]} [fuelLogs]
 * @param {import("../types.js").MaintenanceLog[]} [maintenanceLogs]
 * @param {string} [monthKey]
 * @returns {import("../types.js").MonthlyReportSummary}
 */
export function summarizeMonthlyReport(
  vehicle,
  fuelLogs = [],
  maintenanceLogs = [],
  monthKey = getLocalTodayIso().slice(0, 7)
) {
  const targetMonth = /^\d{4}-\d{2}$/.test(String(monthKey || ""))
    ? String(monthKey)
    : getLocalTodayIso().slice(0, 7);

  const monthFuelLogs = fuelLogs
    .filter((f) => String(f.logged_at || "").slice(0, 7) === targetMonth)
    .sort((a, b) => {
      const d = String(a.logged_at || "").localeCompare(String(b.logged_at || ""));
      return d !== 0 ? d : Number(a.odometer_km) - Number(b.odometer_km);
    });

  const monthMaintLogs = maintenanceLogs
    .filter((m) => String(m.logged_at || "").slice(0, 7) === targetMonth)
    .sort((a, b) => {
      const d = String(a.logged_at || "").localeCompare(String(b.logged_at || ""));
      return d !== 0 ? d : Number(a.odometer_km) - Number(b.odometer_km);
    });

  const initialOdo = Math.max(0, Number(vehicle?.initial_odometer_km) || 0);
  const priorOdos = [
    ...(initialOdo > 0 ? [initialOdo] : []),
    ...fuelLogs
      .filter((f) => String(f.logged_at || "").slice(0, 7) < targetMonth)
      .map((f) => Number(f.odometer_km)),
    ...maintenanceLogs
      .filter((m) => String(m.logged_at || "").slice(0, 7) < targetMonth)
      .map((m) => Number(m.odometer_km))
  ].filter((n) => Number.isFinite(n) && n >= 0);

  const monthOdos = [
    ...monthFuelLogs.map((f) => Number(f.odometer_km)),
    ...monthMaintLogs.map((m) => Number(m.odometer_km))
  ].filter((n) => Number.isFinite(n) && n >= 0);

  const endOdometer = monthOdos.length ? Math.max(...monthOdos) : null;
  const startOdometer =
    endOdometer !== null
      ? priorOdos.length
        ? Math.min(endOdometer, Math.max(...priorOdos))
        : Math.min(...monthOdos)
      : null;
  const distanceKm =
    startOdometer !== null && endOdometer !== null ? Math.max(0, endOdometer - startOdometer) : 0;

  const totalLiters = monthFuelLogs.reduce((acc, f) => acc + (Number(f.liters) || 0), 0);
  const fuelTotalCost = monthFuelLogs.reduce((acc, f) => acc + (Number(f.total_cost) || 0), 0);
  const maintTotalCost = monthMaintLogs.reduce((acc, m) => acc + (Number(m.total_cost) || 0), 0);
  const totalCost = fuelTotalCost + maintTotalCost;

  const avgPricePerLiter = totalLiters > 0 ? fuelTotalCost / totalLiters : null;
  const avgKmPerLiter = distanceKm > 0 && totalLiters > 0 ? distanceKm / totalLiters : null;
  const fuelCostPerKm = distanceKm > 0 ? fuelTotalCost / distanceKm : null;
  const maintCostPerKm = distanceKm > 0 ? maintTotalCost / distanceKm : null;
  const totalCostPerKm = distanceKm > 0 ? totalCost / distanceKm : null;

  return {
    monthKey: targetMonth,
    monthLabel: formatMonthYearID(targetMonth),
    startOdometer,
    endOdometer,
    distanceKm,
    fuel: {
      fillCount: monthFuelLogs.length,
      totalLiters,
      totalCost: fuelTotalCost,
      avgPricePerLiter,
      avgKmPerLiter,
      costPerKm: fuelCostPerKm,
      logs: monthFuelLogs
    },
    maintenance: {
      serviceCount: monthMaintLogs.length,
      totalCost: maintTotalCost,
      costPerKm: maintCostPerKm,
      logs: monthMaintLogs
    },
    totalCost,
    totalCostPerKm
  };
}

/**
 * Formats a 1-month fuel & maintenance report into plain text for WhatsApp/Notes sharing.
 *
 * @param {import("../types.js").Vehicle | null} vehicle
 * @param {import("../types.js").MonthlyReportSummary} report
 * @returns {string}
 */
export function formatMonthlyReportText(vehicle, report) {
  const title = vehicle
    ? `${vehicle.name}${vehicle.plate_number ? ` (${vehicle.plate_number})` : ""}`
    : "Kendaraan";

  const odoRange =
    report.startOdometer !== null && report.endOdometer !== null
      ? `${formatNumber(report.startOdometer, 0)} → ${formatNumber(
          report.endOdometer,
          0
        )} km (${formatNumber(report.distanceKm, 0)} km)`
      : "Belum ada pergerakan odometer";

  const fuelLines = report.fuel.logs.length
    ? report.fuel.logs.map(
        (f) =>
          `- ${formatDateID(f.logged_at)} | ${formatNumber(f.odometer_km, 0)} km | ${
            f.fuel_brand || "BBM"
          } ${formatLiters(f.liters)} | ${formatIDR(f.total_cost)}`
      )
    : ["- Tidak ada pengisian BBM"];

  const maintLines = report.maintenance.logs.length
    ? report.maintenance.logs.map(
        (m) =>
          `- ${formatDateID(m.logged_at)} | ${formatNumber(m.odometer_km, 0)} km | ${
            m.title
          } | ${formatIDR(m.total_cost)}`
      )
    : ["- Tidak ada catatan servis"];

  return [
    `LAPORAN PENGGUNAAN BBM & SERVIS — ${report.monthLabel.toUpperCase()}`,
    `Kendaraan: ${title}`,
    `Odometer: ${odoRange}`,
    ``,
    `1. RINGKASAN BBM (${report.fuel.fillCount}x isi)`,
    `   Total Volume: ${formatLiters(report.fuel.totalLiters)}`,
    `   Total Biaya BBM: ${formatIDR(report.fuel.totalCost)}${
      report.fuel.costPerKm !== null ? ` (${formatIDR(report.fuel.costPerKm)}/km)` : ""
    }`,
    `   Konsumsi Rata-Rata: ${
      report.fuel.avgKmPerLiter !== null
        ? `${formatNumber(report.fuel.avgKmPerLiter, 2)} km/L`
        : "—"
    }`,
    ...fuelLines,
    ``,
    `2. RINGKASAN SERVIS (${report.maintenance.serviceCount}x servis)`,
    `   Total Biaya Servis: ${formatIDR(report.maintenance.totalCost)}${
      report.maintenance.costPerKm !== null
        ? ` (${formatIDR(report.maintenance.costPerKm)}/km)`
        : ""
    }`,
    ...maintLines,
    ``,
    `TOTAL PENGELUARAN BULAN INI: ${formatIDR(report.totalCost)}${
      report.totalCostPerKm !== null ? ` (${formatIDR(report.totalCostPerKm)}/km)` : ""
    }`
  ].join("\n");
}

/**
 * Formats a 1-month fuel & maintenance report into a UTF-8 BOM CSV string.
 *
 * @param {import("../types.js").MonthlyReportSummary} report
 * @returns {string}
 */
export function buildMonthlyReportCsv(report) {
  const escCsv = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;

  const rows = [
    [
      "Tanggal",
      "Jenis",
      "Odometer (km)",
      "Deskripsi / Produk",
      "Volume (L)",
      "Lokasi / Bengkel",
      "Biaya (Rp)"
    ],
    ...report.fuel.logs.map((f) => [
      f.logged_at,
      "BBM",
      f.odometer_km,
      f.fuel_brand || "BBM",
      Number(f.liters || 0).toFixed(2),
      f.station_name || "",
      Math.round(Number(f.total_cost) || 0)
    ]),
    ...report.maintenance.logs.map((m) => [
      m.logged_at,
      "Servis",
      m.odometer_km,
      m.title,
      "",
      m.workshop_name || "",
      Math.round(Number(m.total_cost) || 0)
    ]),
    [],
    [
      "Ringkasan Bulan",
      report.monthLabel,
      `Jarak: ${report.distanceKm} km`,
      `BBM: ${report.fuel.totalCost}`,
      `Servis: ${report.maintenance.totalCost}`,
      "Total",
      Math.round(report.totalCost)
    ]
  ];

  return "\uFEFF" + rows.map((r) => r.map(escCsv).join(",")).join("\r\n");
}
