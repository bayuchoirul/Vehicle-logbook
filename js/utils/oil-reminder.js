import {
  addDaysToIsoDate,
  addMonthsToIsoDate,
  diffCalendarDaysIso,
  extractIsoDate,
  formatDateID,
  getLocalTodayIso
} from "./date.js";

export const OIL_CHANGE_INTERVAL_MONTHS = 1;
export const OIL_REMINDER_LEAD_DAYS = 3;

const OIL_TITLE_KEYWORDS = ["oli mesin", "oli gardan", "engine oil", "ganti oli"];

/**
 * @param {import("../types.js").MaintenanceLog | null | undefined} log
 * @returns {boolean}
 */
export function isOilChangeLog(log) {
  if (!log) return false;
  if (String(log.category || "").toLowerCase() === "oil_change") return true;

  const title = String(log.title || "").toLowerCase();
  return OIL_TITLE_KEYWORDS.some((keyword) => title.includes(keyword));
}

/**
 * Returns the most recent oil change log, preferring the newest date and then
 * the highest odometer reading.
 *
 * @param {import("../types.js").MaintenanceLog[]} [logs=[]]
 * @returns {import("../types.js").MaintenanceLog | null}
 */
export function findLatestOilChangeLog(logs = []) {
  const candidates = (logs || []).filter(
    (log) => isOilChangeLog(log) && extractIsoDate(log.logged_at)
  );
  if (!candidates.length) return null;

  candidates.sort((a, b) => {
    const dateDiff = String(extractIsoDate(b.logged_at)).localeCompare(
      String(extractIsoDate(a.logged_at))
    );
    if (dateDiff !== 0) return dateDiff;
    return Number(b.odometer_km || 0) - Number(a.odometer_km || 0);
  });

  return candidates[0];
}

/**
 * Resolves the monthly engine oil schedule from the latest oil change log.
 * The next due date is one month after the last change and the H-3 reminder
 * date is three days before that due date.
 *
 * @param {{
 *   vehicle?: import("../types.js").Vehicle | null,
 *   maintenanceLogs?: import("../types.js").MaintenanceLog[],
 *   todayIso?: string,
 *   intervalMonths?: number,
 *   leadDays?: number
 * }} [params]
 * @returns {import("../types.js").OilChangeReminder}
 */
export function resolveOilChangeReminder({
  vehicle = null,
  maintenanceLogs = [],
  todayIso = getLocalTodayIso(),
  intervalMonths = OIL_CHANGE_INTERVAL_MONTHS,
  leadDays = OIL_REMINDER_LEAD_DAYS
} = {}) {
  const today = extractIsoDate(todayIso) || getLocalTodayIso();

  const parsedMonths = Number(intervalMonths);
  const months =
    Number.isFinite(parsedMonths) && parsedMonths > 0
      ? Math.round(parsedMonths)
      : OIL_CHANGE_INTERVAL_MONTHS;

  const parsedLead = Number(leadDays);
  const lead =
    Number.isFinite(parsedLead) && parsedLead >= 0
      ? Math.round(parsedLead)
      : OIL_REMINDER_LEAD_DAYS;

  const latestLog = findLatestOilChangeLog(maintenanceLogs);

  if (!latestLog) {
    return {
      hasHistory: false,
      lastChangeDate: "",
      lastChangeOdometer: 0,
      intervalMonths: months,
      leadDays: lead,
      dueDate: "",
      reminderDate: "",
      daysUntilDue: 0,
      daysUntilReminder: 0,
      status: "no-history",
      shouldNotify: false
    };
  }

  const lastChangeDate = /** @type {string} */ (extractIsoDate(latestLog.logged_at));
  const dueDate = addMonthsToIsoDate(lastChangeDate, months);
  const reminderDate = addDaysToIsoDate(dueDate, -lead);
  const daysUntilDue = diffCalendarDaysIso(today, dueDate);
  const daysUntilReminder = diffCalendarDaysIso(today, reminderDate);

  /** @type {import("../types.js").OilChangeReminderStatus} */
  let status = "scheduled";
  if (daysUntilDue < 0) status = "overdue";
  else if (daysUntilDue === 0) status = "due-today";
  else if (daysUntilDue <= lead) status = "due-soon";

  return {
    hasHistory: true,
    lastChangeDate,
    lastChangeOdometer: Number(latestLog.odometer_km || 0),
    intervalMonths: months,
    leadDays: lead,
    dueDate,
    reminderDate,
    daysUntilDue,
    daysUntilReminder,
    status,
    shouldNotify: daysUntilDue <= lead
  };
}

/**
 * Builds the Indonesian WhatsApp reminder text for one vehicle.
 *
 * @param {{
 *   vehicle?: import("../types.js").Vehicle | null,
 *   reminder: import("../types.js").OilChangeReminder,
 *   todayIso?: string
 * }} params
 * @returns {string}
 */
export function buildOilReminderMessage({ vehicle = null, reminder, todayIso = getLocalTodayIso() }) {
  const name = String(vehicle?.name || "Kendaraan").trim() || "Kendaraan";
  const plate = String(vehicle?.plate_number || "").trim();
  const title = plate ? `${name} (${plate})` : name;

  const lines = [
    "*Pengingat Ganti Oli Mesin*",
    title,
    "",
    `Oli terakhir diganti: ${formatDateID(reminder.lastChangeDate)}`,
    `Jadwal ganti berikutnya: ${formatDateID(reminder.dueDate)}`
  ];

  if (reminder.status === "overdue") {
    lines.push(`Status: TERLAMBAT ${Math.abs(reminder.daysUntilDue)} hari`);
  } else if (reminder.status === "due-today") {
    lines.push("Status: jatuh tempo HARI INI");
  } else {
    lines.push(`Status: H-${reminder.daysUntilDue} menuju jadwal ganti oli`);
  }

  lines.push(
    "",
    `Jadwal pengingat H-${reminder.leadDays}: ${formatDateID(reminder.reminderDate)}`,
    "Segera jadwalkan ganti oli mesin agar performa mesin tetap optimal."
  );

  return lines.join("\n");
}

/**
 * Normalizes an Indonesian phone number into international WhatsApp digits.
 *
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeWhatsAppNumber(raw) {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("62")) return digits;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

/**
 * Builds a wa.me share link with a prefilled reminder message.
 *
 * @param {unknown} phone
 * @param {string} message
 * @returns {string}
 */
export function buildOilReminderWhatsAppUrl(phone, message) {
  const target = normalizeWhatsAppNumber(phone);
  const text = encodeURIComponent(String(message || ""));
  return target ? `https://wa.me/${target}?text=${text}` : `https://wa.me/?text=${text}`;
}
