import { extractIsoDate } from "./date.js";
import { MAINTENANCE_CATEGORIES } from "./metrics.js";

/**
 * Merges fuel and maintenance logs into one chronological timeline so the log
 * history page can show both record types in a single view. Pure function: no
 * DOM access and no network calls.
 *
 * @module utils/log-timeline
 */

/**
 * @typedef {Object} TimelineEntry
 * @property {string} id
 * @property {"fuel" | "maintenance"} kind
 * @property {string} date ISO date (YYYY-MM-DD) or "" when unparseable
 * @property {number} odometer
 * @property {import("../types.js").FuelLog | import("../types.js").MaintenanceLog} log
 */

/**
 * @param {import("../types.js").FuelLog} log
 * @param {string} date
 * @returns {string}
 */
function fuelHaystack(log, date) {
  return [log.fuel_brand, log.station_name, date, String(log.odometer_km ?? ""), "bbm", "fuel"]
    .join(" ")
    .toLowerCase();
}

/**
 * @param {import("../types.js").MaintenanceLog} log
 * @param {string} date
 * @returns {string}
 */
function maintenanceHaystack(log, date) {
  const categoryLabel = MAINTENANCE_CATEGORIES[log.category] || log.category;
  return [
    log.title,
    log.workshop_name,
    categoryLabel,
    log.category,
    date,
    String(log.odometer_km ?? ""),
    "servis",
    "maintenance"
  ]
    .join(" ")
    .toLowerCase();
}

/**
 * Inclusive ISO date-range check. Empty bounds mean "unbounded".
 *
 * @param {string} date
 * @param {string} from
 * @param {string} to
 * @returns {boolean}
 */
function withinRange(date, from, to) {
  if (!date) return !from && !to;
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

/**
 * @param {{
 *   fuelLogs?: import("../types.js").FuelLog[],
 *   maintenanceLogs?: import("../types.js").MaintenanceLog[],
 *   searchQuery?: string,
 *   dateFrom?: string,
 *   dateTo?: string
 * }} [params]
 * @returns {TimelineEntry[]}
 */
export function buildLogTimeline({
  fuelLogs = [],
  maintenanceLogs = [],
  searchQuery = "",
  dateFrom = "",
  dateTo = ""
} = {}) {
  const query = String(searchQuery || "").trim().toLowerCase();
  const from = String(dateFrom || "").slice(0, 10);
  const to = String(dateTo || "").slice(0, 10);

  /** @type {TimelineEntry[]} */
  const entries = [];

  for (const log of fuelLogs) {
    const date = extractIsoDate(log.logged_at) || "";
    if (!withinRange(date, from, to)) continue;
    if (query && !fuelHaystack(log, date).includes(query)) continue;

    entries.push({
      id: `fuel-${log.id}`,
      kind: "fuel",
      date,
      odometer: Number(log.odometer_km) || 0,
      log
    });
  }

  for (const log of maintenanceLogs) {
    const date = extractIsoDate(log.logged_at) || "";
    if (!withinRange(date, from, to)) continue;
    if (query && !maintenanceHaystack(log, date).includes(query)) continue;

    entries.push({
      id: `maint-${log.id}`,
      kind: "maintenance",
      date,
      odometer: Number(log.odometer_km) || 0,
      log
    });
  }

  entries.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.odometer !== b.odometer) return b.odometer - a.odometer;
    return a.id.localeCompare(b.id);
  });

  return entries;
}

/**
 * Groups an already-sorted timeline into month buckets, preserving order.
 *
 * @param {TimelineEntry[]} entries
 * @returns {Array<{ monthKey: string, entries: TimelineEntry[] }>}
 */
export function groupTimelineByMonth(entries) {
  /** @type {Array<{ monthKey: string, entries: TimelineEntry[] }>} */
  const groups = [];

  for (const entry of entries) {
    const monthKey = entry.date.slice(0, 7);
    const last = groups[groups.length - 1];
    if (last && last.monthKey === monthKey) {
      last.entries.push(entry);
    } else {
      groups.push({ monthKey, entries: [entry] });
    }
  }

  return groups;
}
