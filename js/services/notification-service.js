import { getLocalTodayIso } from "../utils/date.js";

const STORAGE_KEY = "vehicle_logbook_notified_v1";

/**
 * @typedef {Object} ReminderNotification
 * @property {string} id
 * @property {string} title
 * @property {string} body
 * @property {"overdue" | "due-soon" | "info"} tone
 */

/**
 * @returns {boolean}
 */
export function isNotificationSupported() {
  return typeof window !== "undefined" && "Notification" in window;
}

/**
 * @returns {NotificationPermission | "unsupported"}
 */
export function getNotificationPermission() {
  if (!isNotificationSupported()) return "unsupported";
  return Notification.permission;
}

/**
 * @returns {Promise<NotificationPermission | "unsupported">}
 */
export async function requestNotificationPermission() {
  if (!isNotificationSupported()) return "unsupported";
  if (Notification.permission === "granted") return "granted";
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/**
 * @returns {Record<string, string>}
 */
function readSentLog() {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * @param {Record<string, string>} log
 */
function writeSentLog(log) {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(log));
  } catch {
    // Penyimpanan penuh atau mode privat: notifikasi tetap tampil, hanya dedupe yang hilang.
  }
}

/**
 * Builds the notification list from the same reminder data the dashboard renders.
 *
 * @param {{
 *   oilReminder?: import("../types.js").OilChangeReminder | null,
 *   serviceRows?: import("../types.js").RuleServiceReminder[],
 *   taxItems?: import("../types.js").TaxReminderItem[],
 *   vehicleName?: string
 * }} params
 * @returns {ReminderNotification[]}
 */
export function buildReminderNotifications({
  oilReminder = null,
  serviceRows = [],
  taxItems = [],
  vehicleName = "Kendaraan"
}) {
  /** @type {ReminderNotification[]} */
  const items = [];

  if (oilReminder?.hasHistory && oilReminder.shouldNotify) {
    const overdue = oilReminder.status === "overdue";
    items.push({
      id: `oil-${oilReminder.dueDate}`,
      title: overdue ? "Oli mesin terlambat diganti" : "Jadwal ganti oli mesin",
      body: overdue
        ? `${vehicleName}: terlambat ${Math.abs(oilReminder.daysUntilDue)} hari dari jadwal.`
        : `${vehicleName}: jatuh tempo ${oilReminder.daysUntilDue === 0 ? "hari ini" : `${oilReminder.daysUntilDue} hari lagi`}.`,
      tone: overdue ? "overdue" : "due-soon"
    });
  }

  for (const row of serviceRows) {
    if (row.status !== "overdue" && row.status !== "due-soon") continue;
    items.push({
      id: `service-${row.ruleId}-${row.nextDueDate || row.nextDueKm || ""}`,
      title: `${row.categoryName} ${row.status === "overdue" ? "terlambat" : "segera servis"}`,
      body: `${vehicleName}: ${
        row.remainingKm !== null
          ? row.remainingKm < 0
            ? `lewat ${Math.abs(row.remainingKm)} km`
            : `sisa ${row.remainingKm} km`
          : "cek jadwal servis"
      }.`,
      tone: row.status === "overdue" ? "overdue" : "due-soon"
    });
  }

  for (const item of taxItems) {
    if (!item.overdue && !item.urgent) continue;
    items.push({
      id: `tax-${item.kind}-${item.dueDate}`,
      title: item.overdue ? `${item.label} terlambat` : `${item.label} mendekati jatuh tempo`,
      body: `${vehicleName}: jatuh tempo ${item.dueDate} (${Math.abs(item.daysRemaining)} hari).`,
      tone: item.overdue ? "overdue" : "due-soon"
    });
  }

  return items;
}

/**
 * Shows one browser notification per reminder per day.
 *
 * @param {ReminderNotification[]} items
 * @param {{ todayIso?: string, force?: boolean }} [options]
 * @returns {number} jumlah notifikasi yang benar-benar ditampilkan
 */
export function notifyDueReminders(items = [], { todayIso = getLocalTodayIso(), force = false } = {}) {
  if (!isNotificationSupported() || Notification.permission !== "granted") return 0;

  const today = String(todayIso).slice(0, 10);
  const sentLog = readSentLog();
  let shown = 0;

  for (const item of items) {
    if (!force && sentLog[item.id] === today) continue;

    try {
      new Notification(item.title, {
        body: item.body,
        tag: item.id,
        icon: "./icon.svg",
        badge: "./favicon.svg"
      });
      sentLog[item.id] = today;
      shown += 1;
    } catch {
      // Browser menolak notifikasi (mis. fokus/izin berubah): lewati tanpa menghentikan render.
    }
  }

  if (shown > 0) writeSentLog(sentLog);
  return shown;
}
