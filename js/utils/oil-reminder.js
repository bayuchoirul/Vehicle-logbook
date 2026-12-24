import {
  addDaysToIsoDate,
  addMonthsToIsoDate,
  diffCalendarDaysIso,
  extractIsoDate,
  formatDateID,
  getLocalTodayIso
} from "./date.js";
import { formatNumber } from "./format.js";

const OIL_CHANGE_INTERVAL_MONTHS = 1;
export const OIL_REMINDER_LEAD_DAYS = 3;
const OIL_OVERDUE_REPEAT_DAYS = 3;

const OIL_EXPLICIT_KEYWORDS = ["oli mesin", "engine oil"];
const OIL_GENERIC_KEYWORDS = ["ganti oli"];
const OIL_EXCLUDE_KEYWORDS = ["gardan", "gear", "transmisi", "transmission"];

/**
 * @typedef {"h3" | "h1" | "due" | "overdue"} OilReminderStage
 */

/**
 * @param {import("../types.js").MaintenanceLog | null | undefined} log
 * @returns {boolean}
 */
export function isOilChangeLog(log) {
  if (!log) return false;

  const title = String(log.title || "").toLowerCase();

  // An explicit engine-oil mention wins, so a combined "Oli Mesin & Gardan"
  // entry still resets the engine schedule.
  if (OIL_EXPLICIT_KEYWORDS.some((keyword) => title.includes(keyword))) return true;

  // Gear/transmission oil is a separate component: it must never reset the
  // monthly engine oil schedule.
  if (OIL_EXCLUDE_KEYWORDS.some((keyword) => title.includes(keyword))) return false;

  if (OIL_GENERIC_KEYWORDS.some((keyword) => title.includes(keyword))) return true;

  return String(log.category || "").toLowerCase() === "oil_change";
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
      intervalDays: 0,
      elapsedDays: 0,
      progressPct: 0,
      stage: null,
      status: "no-history",
      shouldNotify: false
    };
  }

  const lastChangeDate = /** @type {string} */ (extractIsoDate(latestLog.logged_at));
  const dueDate = addMonthsToIsoDate(lastChangeDate, months);
  const reminderDate = addDaysToIsoDate(dueDate, -lead);
  const daysUntilDue = diffCalendarDaysIso(today, dueDate);
  const daysUntilReminder = diffCalendarDaysIso(today, reminderDate);
  const intervalDays = diffCalendarDaysIso(lastChangeDate, dueDate);
  const elapsedDays = diffCalendarDaysIso(lastChangeDate, today);
  const progressPct =
    intervalDays > 0
      ? Math.max(0, Math.min(100, Math.round((elapsedDays / intervalDays) * 100)))
      : 100;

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
    intervalDays,
    elapsedDays,
    progressPct,
    stage: resolveOilReminderStage({ daysUntilDue, leadDays: lead, hasHistory: true }),
    status,
    shouldNotify: daysUntilDue <= lead
  };
}

/**
 * Maps the countdown to the escalation stage that drives notification copy.
 *
 * @param {{
 *   daysUntilDue: number,
 *   leadDays?: number,
 *   hasHistory?: boolean
 * }} params
 * @returns {OilReminderStage | null}
 */
function resolveOilReminderStage({
  daysUntilDue,
  leadDays = OIL_REMINDER_LEAD_DAYS,
  hasHistory = true
}) {
  if (!hasHistory) return null;

  const days = Number(daysUntilDue);
  if (!Number.isFinite(days)) return null;

  if (days < 0) return "overdue";
  if (days === 0) return "due";
  if (days === 1) return "h1";
  if (days <= Number(leadDays)) return "h3";
  return null;
}

/**
 * Decides whether the cron should send now, given the last stage already sent
 * for this due date. Overdue reminders repeat every few days so an ignored
 * reminder does not go silent.
 *
 * @param {{
 *   stage: OilReminderStage | null,
 *   daysUntilDue: number,
 *   lastSentStage?: OilReminderStage | null,
 *   lastSentAtIso?: string | null,
 *   todayIso?: string,
 *   repeatDays?: number
 * }} params
 * @returns {boolean}
 */
export function shouldSendOilReminder({
  stage,
  daysUntilDue,
  lastSentStage = null,
  lastSentAtIso = null,
  todayIso = getLocalTodayIso(),
  repeatDays = OIL_OVERDUE_REPEAT_DAYS
}) {
  if (!stage) return false;

  if (stage !== "overdue") {
    return lastSentStage !== stage;
  }

  if (lastSentStage !== "overdue") return true;

  const lastSentDate = extractIsoDate(lastSentAtIso);
  if (!lastSentDate) return true;

  const today = extractIsoDate(todayIso) || getLocalTodayIso();
  const sinceLast = diffCalendarDaysIso(lastSentDate, today);
  return sinceLast >= Math.max(1, Number(repeatDays) || OIL_OVERDUE_REPEAT_DAYS);
}

/**
 * Builds the Indonesian WhatsApp reminder text for one vehicle, adapted to the
 * escalation stage so the call to action matches the urgency.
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

  const stage = reminder.stage || resolveOilReminderStage(reminder);

  const headline =
    stage === "overdue"
      ? "*Oli Mesin TERLAMBAT Diganti*"
      : stage === "due"
        ? "*Jadwal Ganti Oli Mesin HARI INI*"
        : "*Pengingat Ganti Oli Mesin*";

  const lines = [
    headline,
    title,
    "",
    `Oli terakhir diganti: ${formatDateID(reminder.lastChangeDate)}`,
    `Jadwal ganti berikutnya: ${formatDateID(reminder.dueDate)}`
  ];

  if (stage === "overdue") {
    lines.push(`Status: TERLAMBAT ${Math.abs(reminder.daysUntilDue)} hari`);
  } else if (stage === "due") {
    lines.push("Status: jatuh tempo HARI INI");
  } else if (stage === "h1") {
    lines.push("Status: jatuh tempo BESOK");
  } else {
    lines.push(`Status: H-${reminder.daysUntilDue} menuju jadwal ganti oli`);
  }

  if (reminder.lastChangeOdometer > 0) {
    lines.push(`Odometer saat ganti terakhir: ${formatNumber(reminder.lastChangeOdometer, 0)} km`);
  }

  const action =
    stage === "overdue"
      ? "Segera ganti oli mesin. Menunda berisiko mempercepat keausan mesin."
      : stage === "due"
        ? "Ganti oli mesin hari ini agar performa mesin tetap optimal."
        : stage === "h1" || stage === "h3"
          ? "Segera jadwalkan ganti oli mesin agar performa mesin tetap optimal."
          : `Jadwal ganti oli masih ${reminder.daysUntilDue} hari lagi. Tidak ada tindakan mendesak.`;

  lines.push("", action);

  return lines.join("\n");
}

/**
 * Finds the component rule id for engine oil so the UI can preselect the
 * maintenance category when logging an oil change from the reminder card.
 *
 * @param {import("../types.js").VehicleComponentRule[]} [rules=[]]
 * @returns {string}
 */
export function resolveOilRuleId(rules = []) {
  const match = (rules || []).find((rule) => {
    const name = String(rule.category_name || "").toLowerCase();
    return name.includes("oli mesin") || name.includes("engine oil");
  });
  return match?.id || "";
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
