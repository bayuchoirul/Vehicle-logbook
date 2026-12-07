import { addDaysToIsoDate, diffCalendarDaysIso, extractIsoDate, getLocalTodayIso } from "./date.js";

/**
 * @typedef {Object} KmRateEstimate
 * @property {number | null} kmPerDay
 * @property {number} sampleDays
 * @property {number} samplePoints
 * @property {"high" | "medium" | "low" | "none"} confidence
 */

/**
 * @typedef {Object} MaintenanceForecastRow
 * @property {string} ruleId
 * @property {string} categoryName
 * @property {number | null} remainingKm
 * @property {string} predictedDate
 * @property {number | null} daysUntilPredicted
 * @property {"overdue" | "due-soon" | "scheduled" | "unknown"} status
 */

/**
 * @typedef {Object} TcoSummary
 * @property {number} totalCost
 * @property {number | null} costPerKm
 * @property {number | null} monthlyCost
 * @property {number | null} yearlyProjection
 * @property {number} fuelSharePct
 * @property {number} maintSharePct
 * @property {number} monthsObserved
 */

/**
 * @param {import("../types.js").FuelLog[]} fuelLogs
 * @param {import("../types.js").MaintenanceLog[]} maintenanceLogs
 * @returns {{ iso: string, odometer: number }[]}
 */
function collectOdometerPoints(fuelLogs = [], maintenanceLogs = []) {
  /** @type {{ iso: string, odometer: number }[]} */
  const points = [];

  for (const log of fuelLogs || []) {
    const iso = extractIsoDate(log?.logged_at);
    const odometer = Number(log?.odometer_km);
    if (!iso || !Number.isFinite(odometer) || odometer <= 0) continue;
    points.push({ iso, odometer });
  }

  for (const log of maintenanceLogs || []) {
    const iso = extractIsoDate(log?.logged_at);
    const odometer = Number(log?.odometer_km);
    if (!iso || !Number.isFinite(odometer) || odometer <= 0) continue;
    points.push({ iso, odometer });
  }

  return points.sort((a, b) => (a.iso === b.iso ? a.odometer - b.odometer : a.iso < b.iso ? -1 : 1));
}

/**
 * Estimates the average daily distance from the odometer history.
 *
 * @param {{
 *   fuelLogs?: import("../types.js").FuelLog[],
 *   maintenanceLogs?: import("../types.js").MaintenanceLog[],
 *   vehicle?: import("../types.js").Vehicle | null,
 *   todayIso?: string,
 *   windowDays?: number
 * }} [params]
 * @returns {KmRateEstimate}
 */
export function computeKmPerDay({
  fuelLogs = [],
  maintenanceLogs = [],
  vehicle = null,
  todayIso = getLocalTodayIso(),
  windowDays = 90
} = {}) {
  const today = extractIsoDate(todayIso) || getLocalTodayIso();
  const points = collectOdometerPoints(fuelLogs, maintenanceLogs);

  const initialOdo = Number(vehicle?.initial_odometer_km);
  if (Number.isFinite(initialOdo) && initialOdo > 0) {
    const createdAt = extractIsoDate(vehicle?.created_at);
    if (createdAt) points.unshift({ iso: createdAt, odometer: initialOdo });
  }

  if (points.length < 2) {
    return { kmPerDay: null, sampleDays: 0, samplePoints: points.length, confidence: "none" };
  }

  const windowStart = addDaysToIsoDate(today, -Math.abs(windowDays));
  const inWindow = points.filter((point) => point.iso >= windowStart);
  const usable = inWindow.length >= 2 ? inWindow : points;

  const first = usable[0];
  const last = usable[usable.length - 1];
  const sampleDays = diffCalendarDaysIso(first.iso, last.iso);
  const distance = last.odometer - first.odometer;

  if (sampleDays <= 0 || distance <= 0) {
    return { kmPerDay: null, sampleDays, samplePoints: usable.length, confidence: "none" };
  }

  const kmPerDay = Number((distance / sampleDays).toFixed(2));
  const confidence =
    sampleDays >= 30 && usable.length >= 3
      ? "high"
      : sampleDays >= 14 && usable.length >= 2
        ? "medium"
        : "low";

  return { kmPerDay, sampleDays, samplePoints: usable.length, confidence };
}

/**
 * Projects the date a component reaches its remaining kilometres.
 *
 * @param {{
 *   remainingKm: number | null,
 *   kmPerDay: number | null,
 *   todayIso?: string
 * }} params
 * @returns {string}
 */
export function predictDueDate({ remainingKm, kmPerDay, todayIso = getLocalTodayIso() }) {
  const today = extractIsoDate(todayIso) || getLocalTodayIso();

  if (remainingKm === null || remainingKm === undefined) return "";
  if (kmPerDay === null || kmPerDay === undefined) return "";

  const remaining = Number(remainingKm);
  const rate = Number(kmPerDay);

  if (!Number.isFinite(remaining) || !Number.isFinite(rate) || rate <= 0) return "";
  if (remaining <= 0) return today;

  const days = Math.ceil(remaining / rate);
  return addDaysToIsoDate(today, days);
}

/**
 * Adds a predicted replacement date to every service reminder row.
 *
 * @param {{
 *   rows?: import("../types.js").RuleServiceReminder[],
 *   kmPerDay: number | null,
 *   todayIso?: string
 * }} params
 * @returns {MaintenanceForecastRow[]}
 */
export function buildMaintenanceForecast({ rows = [], kmPerDay, todayIso = getLocalTodayIso() }) {
  const today = extractIsoDate(todayIso) || getLocalTodayIso();

  return (rows || [])
    .filter((row) => row && row.remainingKm !== null && row.remainingKm !== undefined)
    .map((row) => {
      const predictedDate = predictDueDate({
        remainingKm: row.remainingKm,
        kmPerDay,
        todayIso: today
      });

      const daysUntilPredicted = predictedDate
        ? diffCalendarDaysIso(today, predictedDate)
        : null;

      /** @type {MaintenanceForecastRow["status"]} */
      let status = "unknown";
      if (daysUntilPredicted !== null) {
        if (daysUntilPredicted <= 0) status = "overdue";
        else if (daysUntilPredicted <= 14) status = "due-soon";
        else status = "scheduled";
      }

      return {
        ruleId: String(row.ruleId || row.categoryName || ""),
        categoryName: String(row.categoryName || "Komponen"),
        remainingKm: Number.isFinite(Number(row.remainingKm)) ? Number(row.remainingKm) : null,
        predictedDate,
        daysUntilPredicted,
        status
      };
    })
    .sort((a, b) => {
      if (a.daysUntilPredicted === null && b.daysUntilPredicted === null) return 0;
      if (a.daysUntilPredicted === null) return 1;
      if (b.daysUntilPredicted === null) return -1;
      return a.daysUntilPredicted - b.daysUntilPredicted;
    });
}

/**
 * Counts how many months of history the logs cover (minimum 1).
 *
 * @param {{
 *   fuelLogs?: import("../types.js").FuelLog[],
 *   maintenanceLogs?: import("../types.js").MaintenanceLog[],
 *   todayIso?: string
 * }} [params]
 * @returns {number}
 */
export function computeObservationMonths({
  fuelLogs = [],
  maintenanceLogs = [],
  todayIso = getLocalTodayIso()
} = {}) {
  const today = extractIsoDate(todayIso) || getLocalTodayIso();
  const points = collectOdometerPoints(fuelLogs, maintenanceLogs);
  if (!points.length) return 1;

  const days = diffCalendarDaysIso(points[0].iso, today);
  if (!Number.isFinite(days) || days <= 0) return 1;
  return Math.max(1, Number((days / 30.44).toFixed(1)));
}

/**
 * Total cost of ownership per kilometre plus monthly/yearly projections.
 *
 * @param {{
 *   telemetry: import("../types.js").VehicleTelemetrySummary,
 *   monthsObserved?: number
 * }} params
 * @returns {TcoSummary}
 */
export function summarizeTco({ telemetry, monthsObserved = 1 }) {
  const totalCost = Number(telemetry?.totalSpend) || 0;
  const distance = Number(telemetry?.trackedDistance) || 0;
  const months = Number(monthsObserved) > 0 ? Number(monthsObserved) : 1;

  const costPerKm = distance > 0 ? Number((totalCost / distance).toFixed(2)) : null;
  const monthlyCost = totalCost > 0 ? Number((totalCost / months).toFixed(0)) : null;

  return {
    totalCost,
    costPerKm,
    monthlyCost,
    yearlyProjection: monthlyCost !== null ? Math.round(monthlyCost * 12) : null,
    fuelSharePct: Number(telemetry?.fuelSharePct) || 0,
    maintSharePct: Number(telemetry?.maintSharePct) || 0,
    monthsObserved: months
  };
}
