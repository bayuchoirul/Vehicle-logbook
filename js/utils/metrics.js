import {
  MONTHS_SHORT_ID,
  addYearsToIsoDate,
  diffCalendarDaysIso,
  extractIsoDate,
  formatDateID,
  getLocalTodayIso
} from "./date.js";

export { formatDateID };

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
 * Parses a numeric input string (supporting comma decimal separator) or returns fallback.
 *
 * @param {unknown} value
 * @param {number} [fallback=NaN]
 * @returns {number}
 */
export function parseNumericInput(value, fallback = NaN) {
  const raw = String(value ?? "").trim();
  if (!raw) return fallback;
  const parsed = Number(raw.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : fallback;
}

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
  const currentIso = extractIsoDate(currentDueDate);

  let nextDue = addYearsToIsoDate(currentIso || refIso, stepYears);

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
export function summarizeTaxReminders(
  vehicle,
  todayIso = getLocalTodayIso(),
  maintenanceLogs = []
) {
  if (!vehicle) return [];
  const refToday = extractIsoDate(todayIso) || getLocalTodayIso();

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
        }
      }
    }

    const daysRemaining = diffCalendarDaysIso(refToday, effectiveDue);
    const overdue = daysRemaining < 0;
    const urgent = !overdue && daysRemaining <= 30;
    const paid = !overdue && daysRemaining > 300;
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
 * @param {import("../types.js").MaintenanceLog[]} [maintenanceLogs]
 * @param {number} [currentOdometer=0]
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
 * @param {import("../types.js").FuelLog[]} [fuelLogs]
 * @param {import("../types.js").MaintenanceLog[]} [maintenanceLogs]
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
  const refMatch = /^(\d{4})-(\d{2})/.exec(String(todayIso || getLocalTodayIso()));
  const baseYear = refMatch ? Number(refMatch[1]) : new Date().getFullYear();
  const baseMonthIndex = refMatch ? Number(refMatch[2]) - 1 : new Date().getMonth();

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

  const addCosts = (logs, field) => {
    for (const entry of logs) {
      const key = String(entry.logged_at || "").slice(0, 7);
      const bucket = bucketMap.get(key);
      if (bucket) {
        const cost = Number(entry.total_cost) || 0;
        bucket[field] += cost;
        bucket.total += cost;
      }
    }
  };

  addCosts(fuelLogs, "fuel");
  addCosts(maintenanceLogs, "maintenance");

  return buckets;
}

/**
 * @param {import("../types.js").FuelLog[]} [fuelLogs]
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
 * Computes full-tank-to-full-tank fuel efficiency series from sorted fuel logs.
 *
 * @param {import("../types.js").FuelLog[]} fuelLogs
 * @returns {{ avgKmPerLiter: number | null, lastKmPerLiter: number | null, efficiencySeries: import("../types.js").EfficiencyPoint[] }}
 */
function computeEfficiencySeries(fuelLogs) {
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

  if (!efficiencySeries.length) {
    return { avgKmPerLiter: null, lastKmPerLiter: null, efficiencySeries };
  }

  const totalSeriesKm = efficiencySeries.reduce((acc, p) => acc + p.distance_km, 0);
  const totalSeriesLiters = efficiencySeries.reduce((acc, p) => acc + p.liters_used, 0);
  const avgKmPerLiter = totalSeriesLiters > 0 ? totalSeriesKm / totalSeriesLiters : null;
  const lastKmPerLiter = efficiencySeries[efficiencySeries.length - 1].km_per_liter;

  return { avgKmPerLiter, lastKmPerLiter, efficiencySeries };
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

  const collectLogMetrics = (logs) => {
    for (const entry of logs) {
      const odo = Number(entry.odometer_km);
      if (Number.isFinite(odo) && odo >= 0) allOdos.push(odo);

      const dateStr = extractIsoDate(entry.logged_at);
      if (dateStr) allDates.push(dateStr);
    }
  };

  collectLogMetrics(fuelLogs);
  collectLogMetrics(maintenanceLogs);

  const totalFuelCost = fuelLogs.reduce((sum, f) => sum + (Number(f.total_cost) || 0), 0);
  const totalFuelLiters = fuelLogs.reduce((sum, f) => sum + (Number(f.liters) || 0), 0);
  const totalMaintenanceCost = maintenanceLogs.reduce(
    (sum, m) => sum + (Number(m.total_cost) || 0),
    0
  );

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
  const hasDistance = trackedDistance > 0;

  const fuelCostPerKm = hasDistance ? totalFuelCost / trackedDistance : null;
  const maintCostPerKm = hasDistance ? totalMaintenanceCost / trackedDistance : null;
  const totalCostPerKm = hasDistance ? totalSpend / trackedDistance : null;

  const fuelSharePct = totalSpend > 0 ? (totalFuelCost / totalSpend) * 100 : 0;
  const maintSharePct = totalSpend > 0 ? (totalMaintenanceCost / totalSpend) * 100 : 0;

  const avgKmPerFill =
    hasDistance && fuelLogs.length > 0 ? trackedDistance / fuelLogs.length : null;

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
  const avgKmPerMonth = hasDistance ? trackedDistance / effectiveMonths : null;

  const { avgKmPerLiter, lastKmPerLiter, efficiencySeries } = computeEfficiencySeries(fuelLogs);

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
