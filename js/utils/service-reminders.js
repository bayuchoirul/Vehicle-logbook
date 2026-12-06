import {
  evaluateComponentRules,
  filterRulesByVehicleType,
  getFallbackBaselineDate,
  getVehicleMotorType
} from "./component-rules.js";
import { extractIsoDate, getLocalTodayIso } from "./date.js";

export const SERVICE_REMINDER_KM_THRESHOLD = 500;
export const SERVICE_REMINDER_DAY_THRESHOLD = 30;

/**
 * @typedef {"overdue" | "due-soon" | "scheduled" | "no-history"} ServiceReminderStatus
 */

/**
 * @typedef {Object} RuleServiceReminder
 * @property {string} ruleId
 * @property {string} categoryName
 * @property {string} badgeLabel
 * @property {string} vehicleType
 * @property {string} description
 * @property {number} maxKm
 * @property {number} maxMonths
 * @property {boolean} hasServiceHistory
 * @property {string} lastServiceDate
 * @property {number} lastServiceOdo
 * @property {number | null} nextDueKm
 * @property {number | null} remainingKm
 * @property {string} nextDueDate
 * @property {number | null} remainingDays
 * @property {number} peakWearPct
 * @property {ServiceReminderStatus} status
 * @property {number} severityRank
 */

/**
 * @param {{
 *   remainingKm: number | null,
 *   remainingDays: number | null,
 *   hasServiceHistory: boolean
 * }} params
 * @returns {ServiceReminderStatus}
 */
function resolveReminderStatus({ remainingKm, remainingDays, hasServiceHistory }) {
  if (!hasServiceHistory) return "no-history";

  const kmOverdue = remainingKm !== null && remainingKm < 0;
  const dayOverdue = remainingDays !== null && remainingDays < 0;
  if (kmOverdue || dayOverdue) return "overdue";

  const kmSoon = remainingKm !== null && remainingKm <= SERVICE_REMINDER_KM_THRESHOLD;
  const daySoon = remainingDays !== null && remainingDays <= SERVICE_REMINDER_DAY_THRESHOLD;
  if (kmSoon || daySoon) return "due-soon";

  return "scheduled";
}

/**
 * @param {ServiceReminderStatus} status
 * @returns {number}
 */
function statusRank(status) {
  if (status === "overdue") return 0;
  if (status === "due-soon") return 1;
  if (status === "scheduled") return 2;
  return 3;
}

/**
 * Builds service reminders for every component rule from maintenance log history.
 * Each row keeps the rule interval and the last matching log so the page can show
 * where the schedule came from.
 *
 * @param {{
 *   rules: import("../types.js").VehicleComponentRule[],
 *   maintenanceLogs?: import("../types.js").MaintenanceLog[],
 *   fuelLogs?: import("../types.js").FuelLog[],
 *   vehicle?: import("../types.js").Vehicle | null,
 *   runningOdo?: number,
 *   initialOdo?: number,
 *   todayIso?: string,
 *   filterMode?: string
 * }} params
 * @returns {RuleServiceReminder[]}
 */
export function summarizeRuleServiceReminders({
  rules,
  maintenanceLogs = [],
  fuelLogs = [],
  vehicle = null,
  runningOdo = 0,
  initialOdo = 0,
  todayIso = getLocalTodayIso(),
  filterMode = "AUTO"
}) {
  const todayStr = extractIsoDate(todayIso) || getLocalTodayIso();
  const profileRules = filterRulesByVehicleType(rules || [], vehicle, filterMode);
  if (!profileRules.length) return [];

  const baseOdo = Math.max(Number(initialOdo) || 0, 0);
  const activeOdo = Math.max(Number(runningOdo) || 0, baseOdo);
  const fallbackBaseDate = getFallbackBaselineDate(
    vehicle,
    fuelLogs,
    maintenanceLogs,
    todayStr
  );

  const evaluated = evaluateComponentRules({
    rules: profileRules,
    maintenanceLogs,
    runningOdo: activeOdo,
    initialOdo: baseOdo,
    fallbackBaseDate,
    todayIso: todayStr
  });

  const rows = evaluated.map((item) => {
    const remainingKm = item.hasKmIndicator ? item.remainingKm : null;
    const remainingDays = item.hasTimeIndicator ? item.remainingDays : null;
    const status = resolveReminderStatus({
      remainingKm,
      remainingDays,
      hasServiceHistory: item.hasServiceHistory
    });

    return {
      ruleId: item.rule.id,
      categoryName: item.rule.category_name,
      badgeLabel: item.rule.badge_label,
      vehicleType: String(item.rule.vehicle_type || "all").toLowerCase(),
      description: String(item.rule.description || ""),
      maxKm: item.maxKm,
      maxMonths: item.maxMonths,
      hasServiceHistory: item.hasServiceHistory,
      lastServiceDate: item.matchedLog ? extractIsoDate(item.matchedLog.logged_at) || "" : "",
      lastServiceOdo: item.matchedLog ? Number(item.matchedLog.odometer_km) || 0 : 0,
      nextDueKm: item.hasKmIndicator ? item.targetOdo : null,
      remainingKm,
      nextDueDate: item.hasTimeIndicator ? item.targetDate : "",
      remainingDays,
      peakWearPct: item.peakWearPct,
      status,
      severityRank: statusRank(status)
    };
  });

  rows.sort((a, b) => {
    if (a.severityRank !== b.severityRank) return a.severityRank - b.severityRank;

    const aKm = a.remainingKm === null ? Number.POSITIVE_INFINITY : a.remainingKm;
    const bKm = b.remainingKm === null ? Number.POSITIVE_INFINITY : b.remainingKm;
    if (aKm !== bKm) return aKm - bKm;

    const aDays = a.remainingDays === null ? Number.POSITIVE_INFINITY : a.remainingDays;
    const bDays = b.remainingDays === null ? Number.POSITIVE_INFINITY : b.remainingDays;
    if (aDays !== bDays) return aDays - bDays;

    return a.categoryName.localeCompare(b.categoryName, "id");
  });

  return rows;
}

/**
 * Counts reminder rows per status for summary badges.
 *
 * @param {RuleServiceReminder[]} rows
 * @returns {{ overdue: number, dueSoon: number, scheduled: number, noHistory: number }}
 */
export function countReminderStatuses(rows = []) {
  return rows.reduce(
    (acc, row) => {
      if (row.status === "overdue") acc.overdue += 1;
      else if (row.status === "due-soon") acc.dueSoon += 1;
      else if (row.status === "scheduled") acc.scheduled += 1;
      else acc.noHistory += 1;
      return acc;
    },
    { overdue: 0, dueSoon: 0, scheduled: 0, noHistory: 0 }
  );
}

/**
 * Resolves the motor type label used by the page subtitle.
 *
 * @param {import("../types.js").Vehicle | null} vehicle
 * @param {string} [filterMode="AUTO"]
 * @returns {string}
 */
export function resolveRuleTypeLabel(vehicle, filterMode = "AUTO") {
  const effective = filterMode === "AUTO" ? getVehicleMotorType(vehicle) : filterMode;
  if (effective === "matic") return "Motor Matic";
  if (effective === "bebek") return "Motor Bebek";
  return "Semua Jenis Motor";
}
