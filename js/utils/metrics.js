import {
  MONTHS_SHORT_ID,
  addYearsToIsoDate,
  diffCalendarDaysIso,
  extractIsoDate,
  formatDateID,
  formatMonthYearID,
  getLocalTodayIso
} from "./date.js";

export { formatDateID, formatMonthYearID };

export const DEFAULT_SERVICE_INTERVALS_KM = {
  oil_change: 2500,
  cvt_belt: 24000,
  tires: 18000,
  brakes: 12000,
  battery: 24000,
  tune_up: 8000,
  other: 10000
};

export const MAINTENANCE_CATEGORIES = {
  oil_change: "Ganti Oli Mesin / Gardan",
  cvt_belt: "Servis CVT / V-Belt / Roller",
  tires: "Ban & Roda",
  brakes: "Sistem Rem (Kampas / Minyak)",
  battery: "Aki & Kelistrikan",
  tune_up: "Tune Up / Filter Udara / Busi",
  other: "Lainnya / Pajak / STNK"
};

/**
 * @param {number} amount
 * @returns {string}
 */
export function formatIDR(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num) || num === 0) return "Rp 0";
  const rounded = Math.round(num);
  const absFormatted = Math.abs(rounded).toLocaleString("id-ID");
  return rounded < 0 ? `-Rp ${absFormatted}` : `Rp ${absFormatted}`;
}

/**
 * @param {number} value
 * @param {number} [decimals=0]
 * @returns {string}
 */
export function formatNumber(value, decimals = 0) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0";
  return num.toLocaleString("id-ID", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

/**
 * @param {number} liters
 * @returns {string}
 */
export function formatLiters(liters) {
  return `${formatNumber(liters, 2)} L`;
}

/**
 * Parses numeric form input supporting both dot and comma decimal separators.
 *
 * @param {unknown} value
 * @param {number} [fallback=NaN]
 * @returns {number}
 */
export function parseNumericInput(value, fallback = NaN) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : fallback;
  }
  if (value === null || value === undefined) return fallback;

  const raw = String(value).trim();
  if (!raw) return fallback;

  const parsed = Number(raw.replace(/\s+/g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * @param {number} totalCost
 * @param {number} pricePerLiter
 * @returns {number}
 */
export function calculateLitersFromCost(totalCost, pricePerLiter) {
  const cost = Number(totalCost);
  const price = Number(pricePerLiter);
  if (!Number.isFinite(cost) || !Number.isFinite(price) || cost <= 0 || price <= 0) {
    return 0;
  }
  return Number((cost / price).toFixed(3));
}

/**
 * @param {string | null | undefined} currentDueDate
 * @param {"tax" | "plate"} [kind="tax"]
 * @param {string} [referenceDateIso]
 * @returns {string}
 */
export function calculateNextTaxDueDate(currentDueDate, kind = "tax", referenceDateIso) {
  const stepYears = kind === "plate" ? 5 : 1;
  const refIso = extractIsoDate(referenceDateIso) || getLocalTodayIso();

  const validCurrent = extractIsoDate(currentDueDate);
  let nextDue = validCurrent
    ? addYearsToIsoDate(validCurrent, stepYears)
    : addYearsToIsoDate(refIso, stepYears);

  let guard = 0;
  while (nextDue <= refIso && guard < 10) {
    nextDue = addYearsToIsoDate(nextDue, stepYears);
    guard += 1;
  }

  return nextDue;
}

/**
 * @param {import("../types.js").Vehicle | null} vehicle
 * @param {string} [todayIso]
 * @param {import("../types.js").MaintenanceLog[]} [maintenanceLogs]
 * @returns {import("../types.js").TaxReminderItem[]}
 */
export function summarizeTaxReminders(vehicle, todayIso = getLocalTodayIso(), maintenanceLogs = []) {
  if (!vehicle) return [];
  const refToday = String(todayIso || getLocalTodayIso()).slice(0, 10);

  /** @type {import("../types.js").TaxReminderItem[]} */
  const items = [];

  const configs = [
    {
      kind: /** @type {const} */ ("tax"),
      label: "Pajak Tahunan (STNK)",
      rawDue: vehicle.tax_due_date,
      keywords: ["pajak tahunan", "pajak stnk", "stnk"]
    },
    {
      kind: /** @type {const} */ ("plate"),
      label: "Ganti Plat & STNK 5 Tahunan",
      rawDue: vehicle.plate_due_date,
      keywords: ["plat 5 tahunan", "ganti plat", "5 tahunan"]
    }
  ];

  for (const cfg of configs) {
    const rawDueStr = extractIsoDate(cfg.rawDue);
    if (!rawDueStr) continue;

    let effectiveDue = rawDueStr;
    let needsProfileSync = false;
    let paymentApplied = false;

    const matchingPayments = (maintenanceLogs || [])
      .filter((m) => {
        const titleLower = String(m.title || "").toLowerCase();
        if (cfg.kind === "tax" && (titleLower.includes("5 tahunan") || titleLower.includes("ganti plat"))) {
          return false;
        }
        return cfg.keywords.some((kw) => titleLower.includes(kw));
      })
      .sort((a, b) => String(b.logged_at || "").localeCompare(String(a.logged_at || "")));

    if (matchingPayments.length > 0) {
      const latestPaidDate = extractIsoDate(matchingPayments[0].logged_at);
      if (latestPaidDate) {
        const daysBeforeDue = diffCalendarDaysIso(latestPaidDate, effectiveDue);
        if (daysBeforeDue <= 90 && latestPaidDate >= addYearsToIsoDate(effectiveDue, -1)) {
          effectiveDue = calculateNextTaxDueDate(effectiveDue, cfg.kind, latestPaidDate);
          needsProfileSync = effectiveDue !== rawDueStr;
          paymentApplied = true;
        }
      }
    }

    const daysRemaining = diffCalendarDaysIso(refToday, effectiveDue);
    const overdue = daysRemaining < 0;
    const urgent = !overdue && daysRemaining <= 30;
    const paid = paymentApplied && !overdue;
    const canPay = overdue || daysRemaining <= 90;

    items.push({
      kind: cfg.kind,
      label: cfg.label,
      dueDate: effectiveDue,
      daysRemaining,
      overdue,
      urgent,
      paid,
      canPay,
      needsProfileSync
    });
  }

  return items;
}

/**
 * @param {import("../types.js").MaintenanceLog[]} maintenanceLogs
 * @param {number} currentOdometer
 * @param {number} [warnThresholdKm=500]
 * @returns {import("../types.js").ServiceReminderItem[]}
 */
export function summarizeServiceReminders(
  maintenanceLogs = [],
  currentOdometer = 0,
  warnThresholdKm = 500
) {
  /** @type {Map<string, import("../types.js").MaintenanceLog>} */
  const latestByKey = new Map();

  const sortedDesc = [...maintenanceLogs].sort((a, b) => {
    const odoDiff = Number(b.odometer_km) - Number(a.odometer_km);
    if (odoDiff !== 0) return odoDiff;
    return String(b.logged_at || "").localeCompare(String(a.logged_at || ""));
  });

  for (const log of sortedDesc) {
    const key = String(log.title || log.category || "").trim().toLowerCase();
    if (!key || latestByKey.has(key)) continue;
    latestByKey.set(key, log);
  }

  /** @type {import("../types.js").ServiceReminderItem[]} */
  const reminders = [];

  for (const log of latestByKey.values()) {
    const nextDueKm = Number(log.next_due_km);
    if (!Number.isFinite(nextDueKm) || nextDueKm <= 0) continue;

    const remainingKm = Math.round(nextDueKm - Number(currentOdometer || 0));
    if (remainingKm <= warnThresholdKm) {
      reminders.push({
        title: log.title,
        category: log.category,
        nextDueKm,
        remainingKm,
        overdue: remainingKm < 0
      });
    }
  }

  reminders.sort((a, b) => a.remainingKm - b.remainingKm);
  return reminders;
}

/**
 * @param {import("../types.js").FuelLog[]} fuelLogs
 * @param {import("../types.js").MaintenanceLog[]} maintenanceLogs
 * @param {number} [monthsCount=6]
 * @param {string} [todayIso]
 * @returns {import("../types.js").MonthlySpendBucket[]}
 */
export function summarizeMonthlySpend(
  fuelLogs = [],
  maintenanceLogs = [],
  monthsCount = 6,
  todayIso = getLocalTodayIso()
) {
  const refIso = extractIsoDate(todayIso) || getLocalTodayIso();
  const baseYear = Number(refIso.slice(0, 4));
  const baseMonthIndex = Number(refIso.slice(5, 7)) - 1;

  /** @type {import("../types.js").MonthlySpendBucket[]} */
  const buckets = [];
  /** @type {Map<string, import("../types.js").MonthlySpendBucket>} */
  const bucketMap = new Map();

  for (let i = monthsCount - 1; i >= 0; i -= 1) {
    const totalMonths = baseMonthIndex - i;
    const year = baseYear + Math.floor(totalMonths / 12);
    const monthIndex = ((totalMonths % 12) + 12) % 12;
    const key = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
    const label = `${MONTHS_SHORT_ID[monthIndex]} ${String(year).slice(-2)}`;
    const entry = { key, label, fuel: 0, maintenance: 0, total: 0 };
    buckets.push(entry);
    bucketMap.set(key, entry);
  }

  for (const f of fuelLogs) {
    const key = String(f.logged_at || "").slice(0, 7);
    const bucket = bucketMap.get(key);
    if (bucket) {
      const cost = Number(f.total_cost) || 0;
      bucket.fuel += cost;
      bucket.total += cost;
    }
  }

  for (const m of maintenanceLogs) {
    const key = String(m.logged_at || "").slice(0, 7);
    const bucket = bucketMap.get(key);
    if (bucket) {
      const cost = Number(m.total_cost) || 0;
      bucket.maintenance += cost;
      bucket.total += cost;
    }
  }

  return buckets;
}

/**
 * @param {import("../types.js").FuelLog[]} fuelLogs
 * @returns {import("../types.js").FuelBrandSummary[]}
 */
export function summarizeFuelBrandBreakdown(fuelLogs = []) {
  /** @type {Map<string, import("../types.js").FuelBrandSummary>} */
  const byBrand = new Map();

  for (const log of fuelLogs) {
    const brand = String(log.fuel_brand || "Lainnya").trim() || "Lainnya";
    const current = byBrand.get(brand) || {
      brand,
      fillCount: 0,
      totalLiters: 0,
      totalCost: 0,
      avgPricePerLiter: 0
    };
    current.fillCount += 1;
    current.totalLiters += Number(log.liters) || 0;
    current.totalCost += Number(log.total_cost) || 0;
    byBrand.set(brand, current);
  }

  const rows = [...byBrand.values()].map((row) => ({
    ...row,
    avgPricePerLiter: row.totalLiters > 0 ? row.totalCost / row.totalLiters : 0
  }));

  rows.sort((a, b) => b.totalCost - a.totalCost);
  return rows;
}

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
    ["Tanggal", "Jenis", "Odometer (km)", "Deskripsi / Produk", "Volume (L)", "Lokasi / Bengkel", "Biaya (Rp)"],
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
    ["Ringkasan Bulan", report.monthLabel, `Jarak: ${report.distanceKm} km`, `BBM: ${report.fuel.totalCost}`, `Servis: ${report.maintenance.totalCost}`, "Total", Math.round(report.totalCost)]
  ];

  return "\uFEFF" + rows.map((r) => r.map(escCsv).join(",")).join("\r\n");
}

/**
 * Computes odometer progress, fuel efficiency (km/L), operational cost breakdown (Rp/km),
 * and usage rhythm metrics deterministically.
 *
 * @param {import("../types.js").Vehicle | null} vehicle
 * @param {import("../types.js").FuelLog[]} [fuelLogs]
 * @param {import("../types.js").MaintenanceLog[]} [maintenanceLogs]
 * @param {string} [todayIso]
 * @returns {import("../types.js").VehicleTelemetrySummary}
 */
export function summarizeVehicleTelemetry(
  vehicle,
  fuelLogs = [],
  maintenanceLogs = [],
  todayIso = getLocalTodayIso()
) {
  const initialOdo = Math.max(0, Number(vehicle?.initial_odometer_km) || 0);
  const refToday = extractIsoDate(todayIso) || getLocalTodayIso();

  /** @type {number[]} */
  const allOdos = [];
  /** @type {string[]} */
  const allDates = [];

  let totalFuelCost = 0;
  let totalFuelLiters = 0;

  for (const f of fuelLogs) {
    const odo = Number(f.odometer_km);
    if (Number.isFinite(odo) && odo >= 0) allOdos.push(odo);

    const d = extractIsoDate(f.logged_at);
    if (d) allDates.push(d);

    totalFuelCost += Number(f.total_cost) || 0;
    totalFuelLiters += Number(f.liters) || 0;
  }

  let totalMaintenanceCost = 0;

  for (const m of maintenanceLogs) {
    const odo = Number(m.odometer_km);
    if (Number.isFinite(odo) && odo >= 0) allOdos.push(odo);

    const d = extractIsoDate(m.logged_at);
    if (d) allDates.push(d);

    totalMaintenanceCost += Number(m.total_cost) || 0;
  }

  const maxLoggedOdo = allOdos.length ? Math.max(...allOdos) : 0;
  const minLoggedOdo = allOdos.length ? Math.min(...allOdos) : 0;
  const currentOdometer = Math.max(initialOdo, maxLoggedOdo);

  const trackedDistance =
    initialOdo > 0
      ? Math.max(0, currentOdometer - initialOdo)
      : allOdos.length >= 2
        ? Math.max(0, maxLoggedOdo - minLoggedOdo)
        : 0;

  const totalSpend = totalFuelCost + totalMaintenanceCost;

  const fuelCostPerKm = trackedDistance > 0 ? totalFuelCost / trackedDistance : null;
  const maintCostPerKm = trackedDistance > 0 ? totalMaintenanceCost / trackedDistance : null;
  const totalCostPerKm = trackedDistance > 0 ? totalSpend / trackedDistance : null;

  const fuelSharePct = totalSpend > 0 ? (totalFuelCost / totalSpend) * 100 : 0;
  const maintSharePct = totalSpend > 0 ? (totalMaintenanceCost / totalSpend) * 100 : 0;

  const avgKmPerFill =
    trackedDistance > 0 && fuelLogs.length > 0 ? trackedDistance / fuelLogs.length : null;

  allDates.sort((a, b) => a.localeCompare(b));
  const earliestLogDate = allDates.length ? allDates[0] : null;
  const latestLogDate = allDates.length ? allDates[allDates.length - 1] : null;

  const daysSinceLastLog = latestLogDate
    ? Math.max(0, diffCalendarDaysIso(latestLogDate, refToday))
    : null;

  const elapsedDays = earliestLogDate
    ? Math.max(0, diffCalendarDaysIso(earliestLogDate, refToday))
    : 0;
  const effectiveMonths = Math.max(1, elapsedDays / 30);
  const avgKmPerMonth = trackedDistance > 0 ? trackedDistance / effectiveMonths : null;

  const sortedFuelAsc = [...fuelLogs].sort((a, b) => {
    const odoDiff = Number(a.odometer_km) - Number(b.odometer_km);
    if (odoDiff !== 0) return odoDiff;
    return String(a.logged_at || "").localeCompare(String(b.logged_at || ""));
  });

  /** @type {import("../types.js").EfficiencyPoint[]} */
  const efficiencySeries = [];
  /** @type {number | null} */
  let lastFullTankOdo = null;
  let accumulatedLiters = 0;

  for (const log of sortedFuelAsc) {
    const odo = Number(log.odometer_km);
    const liters = Number(log.liters) || 0;
    if (!Number.isFinite(odo) || odo < 0) continue;

    if (log.is_full_tank) {
      if (lastFullTankOdo !== null) {
        const distanceKm = odo - lastFullTankOdo;
        const litersUsed = accumulatedLiters + liters;
        if (distanceKm > 0 && litersUsed > 0) {
          efficiencySeries.push({
            logged_at: log.logged_at,
            odometer_km: odo,
            distance_km: distanceKm,
            liters_used: litersUsed,
            km_per_liter: distanceKm / litersUsed
          });
        }
      }
      lastFullTankOdo = odo;
      accumulatedLiters = 0;
    } else if (lastFullTankOdo !== null) {
      accumulatedLiters += liters;
    }
  }

  let avgKmPerLiter = null;
  let lastKmPerLiter = null;

  if (efficiencySeries.length > 0) {
    const totalSeriesKm = efficiencySeries.reduce((acc, p) => acc + p.distance_km, 0);
    const totalSeriesLiters = efficiencySeries.reduce((acc, p) => acc + p.liters_used, 0);
    avgKmPerLiter = totalSeriesLiters > 0 ? totalSeriesKm / totalSeriesLiters : null;
    lastKmPerLiter = efficiencySeries[efficiencySeries.length - 1].km_per_liter;
  }

  return {
    currentOdometer,
    trackedDistance,
    totalFuelCost,
    totalFuelLiters,
    totalMaintenanceCost,
    totalSpend,
    fuelCostPerKm,
    maintCostPerKm,
    totalCostPerKm,
    fuelSharePct,
    maintSharePct,
    avgKmPerFill,
    avgKmPerMonth,
    daysSinceLastLog,
    avgKmPerLiter,
    lastKmPerLiter,
    efficiencySeries
  };
}