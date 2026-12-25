import {
  addDaysToIsoDate,
  diffCalendarDaysIso,
  extractIsoDate,
  formatMonthYearID,
  getLocalTodayIso
} from "../../utils/date.js";
import { formatNumber } from "../../utils/metrics.js";

/**
 * Pure calendar matrix builder and entry collector.
 *
 * @module components/calendar/model
 */

export const WEEKDAY_LABELS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

const PAYMENT_KEYWORDS = ["pajak", "stnk", "plat", "samsat", "perpanjang"];

/**
 * @typedef {Object} CalendarEntry
 * @property {string} id
 * @property {string} date
 * @property {"fuel" | "service" | "payment" | "reminder" | "trip"} kind
 * @property {string} title
 * @property {string} label
 * @property {number} cost
 * @property {boolean} reminder
 * @property {"amber" | "rose"} tone
 * @property {"" | "oil" | "tax" | "plate" | "service"} action
 * @property {string} actionRuleId
 * @property {string} whatsappUrl
 * @property {any} [log]
 * @property {any} [trip]
 */

/**
 * @typedef {Object} CalendarCell
 * @property {string} iso
 * @property {number} day
 * @property {boolean} inMonth
 * @property {boolean} isToday
 */

/**
 * Builds a calendar entry with the shared defaults filled in.
 *
 * @param {Partial<CalendarEntry> & Pick<CalendarEntry, "id" | "date" | "kind" | "title">} entry
 * @returns {CalendarEntry}
 */
function makeEntry(entry) {
  return {
    label: "",
    cost: 0,
    reminder: false,
    tone: "amber",
    action: "",
    actionRuleId: "",
    whatsappUrl: "",
    ...entry
  };
}

/**
 * @param {string} monthKey
 * @param {number} delta
 * @returns {string}
 */
export function shiftMonthKey(monthKey, delta) {
  const match = /^(\d{4})-(\d{2})/.exec(String(monthKey || ""));
  const today = getLocalTodayIso();
  const year = match ? Number(match[1]) : Number(today.slice(0, 4));
  const monthIndex = match ? Number(match[2]) - 1 : Number(today.slice(5, 7)) - 1;

  const total = monthIndex + Math.round(delta);
  const targetYear = year + Math.floor(total / 12);
  const targetMonth = ((total % 12) + 12) % 12;

  return `${targetYear}-${String(targetMonth + 1).padStart(2, "0")}`;
}

/**
 * Builds a Monday-first month matrix with UTC-safe ISO dates.
 *
 * @param {string} monthKey
 * @param {string} [todayIso]
 * @returns {{ monthKey: string, label: string, weekdayLabels: string[], weeks: CalendarCell[][] }}
 */
export function buildMonthGrid(monthKey, todayIso = getLocalTodayIso()) {
  const match = /^(\d{4})-(\d{2})/.exec(String(monthKey || ""));
  const today = extractIsoDate(todayIso) || getLocalTodayIso();
  const year = match ? Number(match[1]) : Number(today.slice(0, 4));
  const monthIndex = match ? Number(match[2]) - 1 : Number(today.slice(5, 7)) - 1;
  const normalizedKey = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;

  const firstIso = `${normalizedKey}-01`;
  const firstWeekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const leading = (firstWeekday + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((leading + daysInMonth) / 7) * 7;

  /** @type {CalendarCell[]} */
  const cells = [];
  for (let index = 0; index < totalCells; index += 1) {
    const iso = addDaysToIsoDate(firstIso, index - leading);
    const day = Number(iso.slice(8, 10));
    cells.push({
      iso,
      day,
      inMonth: iso.slice(0, 7) === normalizedKey,
      isToday: iso === today
    });
  }

  /** @type {CalendarCell[][]} */
  const weeks = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }

  return {
    monthKey: normalizedKey,
    label: formatMonthYearID(normalizedKey),
    weekdayLabels: WEEKDAY_LABELS,
    weeks
  };
}

/**
 * @param {string} title
 * @returns {boolean}
 */
function isPaymentLog(title) {
  const lower = String(title || "").toLowerCase();
  return PAYMENT_KEYWORDS.some((keyword) => lower.includes(keyword));
}

/**
 * @param {string} date
 * @param {string} todayIso
 * @returns {"amber" | "rose"}
 */
function reminderTone(date, todayIso) {
  return diffCalendarDaysIso(todayIso, date) < 0 ? "rose" : "amber";
}

/**
 * Flattens fuel logs, maintenance logs and due reminders into calendar entries.
 *
 * @param {{
 *   fuelLogs?: import("../../types.js").FuelLog[],
 *   maintenanceLogs?: import("../../types.js").MaintenanceLog[],
 *   trips?: import("../../types.js").Trip[],
 *   reminders?: Array<{
 *     id: string,
 *     date: string,
 *     title: string,
 *     label: string,
 *     action: "" | "oil" | "tax" | "plate" | "service",
 *     actionRuleId?: string,
 *     whatsappUrl?: string
 *   }>,
 *   searchQuery?: string,
 *   category?: "fuel" | "maintenance" | "trip" | "all",
 *   showReminders?: boolean,
 *   todayIso?: string
 * }} [params]
 * @returns {CalendarEntry[]}
 */
export function collectCalendarEntries({
  fuelLogs = [],
  maintenanceLogs = [],
  trips = [],
  reminders = [],
  searchQuery = "",
  category = "all",
  showReminders = true,
  todayIso = getLocalTodayIso()
} = {}) {
  const query = String(searchQuery || "").trim().toLowerCase();
  const today = extractIsoDate(todayIso) || getLocalTodayIso();

  /** @type {CalendarEntry[]} */
  const entries = [];

  if (category === "fuel" || category === "all") {
    for (const log of fuelLogs) {
      const date = extractIsoDate(log.logged_at);
      if (!date) continue;

      const haystack = [
        log.fuel_brand,
        log.station_name,
        date,
        String(log.odometer_km ?? "")
      ]
        .join(" ")
        .toLowerCase();
      if (query && !haystack.includes(query)) continue;

      entries.push(
        makeEntry({
          id: `fuel-${log.id}`,
          date,
          kind: "fuel",
          title: String(log.fuel_brand || "BBM"),
          label: `${formatNumber(log.liters, 2)} L`,
          cost: Number(log.total_cost) || 0,
          log
        })
      );
    }
  }

  if (category === "maintenance" || category === "all") {
    for (const log of maintenanceLogs) {
      const date = extractIsoDate(log.logged_at);
      if (!date) continue;

      const haystack = [log.title, log.workshop_name, log.category, date]
        .join(" ")
        .toLowerCase();
      if (query && !haystack.includes(query)) continue;

      const payment = isPaymentLog(log.title);
      entries.push(
        makeEntry({
          id: `maint-${log.id}`,
          date,
          kind: payment ? "payment" : "service",
          title: String(log.title || "Servis"),
          label: payment ? "Pembayaran" : "Servis",
          cost: Number(log.total_cost) || 0,
          log
        })
      );
    }
  }

  if (category === "trip" || category === "all") {
    for (const trip of trips) {
      const date = extractIsoDate(trip.started_at);
      if (!date) continue;

      const haystack = [
        trip.origin,
        trip.destination,
        trip.notes,
        date,
        String(trip.distance_km ?? "")
      ]
        .join(" ")
        .toLowerCase();
      if (query && !haystack.includes(query)) continue;

      entries.push(
        makeEntry({
          id: `trip-${trip.id}`,
          date,
          kind: "trip",
          title: `${trip.origin || "?"} → ${trip.destination || "?"}`,
          label: `${formatNumber(trip.distance_km, 1)} km`,
          cost: 0,
          trip
        })
      );
    }
  }

  if (showReminders) {
    for (const reminder of reminders) {
      const date = extractIsoDate(reminder.date);
      if (!date) continue;
      if (query && !String(reminder.title || "").toLowerCase().includes(query)) continue;

      entries.push(
        makeEntry({
          id: reminder.id,
          date,
          kind: "reminder",
          title: reminder.title,
          label: reminder.label,
          reminder: true,
          tone: reminderTone(date, today),
          action: reminder.action,
          actionRuleId: reminder.actionRuleId || "",
          whatsappUrl: reminder.whatsappUrl || ""
        })
      );
    }
  }

  entries.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.reminder !== b.reminder) return a.reminder ? 1 : -1;
    return a.title.localeCompare(b.title, "id");
  });

  return entries;
}
