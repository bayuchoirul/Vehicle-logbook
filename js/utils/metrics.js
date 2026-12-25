import {
  MONTHS_SHORT_ID,
  diffCalendarDaysIso,
  extractIsoDate,
  getLocalTodayIso
} from "./date.js";

/**
 * Vehicle metrics: service reminders, monthly spend, brand mix and telemetry.
 *
 * Formatting, tax reminders and monthly reports live in their own modules and are
 * re-exported here so existing imports keep working.
 *
 * @module utils/metrics
 */

export { formatDateID, formatMonthYearID } from "./date.js";
export {
  calculateLitersFromCost,
  formatIDR,
  formatLiters,
  formatNumber,
  parseNumericInput,
  validateNumericInput
} from "./format.js";
export { calculateNextTaxDueDate, summarizeTaxReminders } from "./tax-reminders.js";
export {
  buildMonthlyReportCsv,
  formatMonthlyReportText,
  resolveDefaultReportMonth,
  summarizeMonthlyReport
} from "./monthly-report.js";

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
