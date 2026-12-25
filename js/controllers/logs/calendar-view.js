import {
  collectCalendarEntries,
  renderLogCalendar,
  renderReminderRow
} from "../../components/log-calendar.js";
import { formatDateID, getLocalTodayIso } from "../../utils/date.js";
import { qs } from "../../utils/dom.js";
import { buildMaintenanceForecast, computeKmPerDay } from "../../utils/forecast.js";
import { summarizeTaxReminders, summarizeVehicleTelemetry } from "../../utils/metrics.js";
import {
  buildOilReminderMessage,
  buildOilReminderWhatsAppUrl,
  resolveOilChangeReminder,
  resolveOilRuleId
} from "../../utils/oil-reminder.js";
import { summarizeRuleServiceReminders } from "../../utils/service-reminders.js";
import { buildFuelRow, buildMaintRow } from "./rows.js";
import { state } from "./state.js";

/**
 * Calendar view mode toggle, reminder aggregation, and rendering for logs page.
 *
 * @module controllers/logs/calendar-view
 */

export function renderViewModeToggle() {
  const listBtn = qs("#view-mode-list");
  const calendarBtn = qs("#view-mode-calendar");
  if (!listBtn || !calendarBtn) return;

  const activeClasses = [
    "bg-white",
    "text-slate-900",
    "shadow-xs",
    "dark:bg-slate-700",
    "dark:text-white"
  ];
  const inactiveClasses = [
    "text-slate-600",
    "hover:text-slate-900",
    "dark:text-slate-300",
    "dark:hover:text-white"
  ];
  const isCalendar = state.viewMode === "calendar";

  const activeEl = isCalendar ? calendarBtn : listBtn;
  const inactiveEl = isCalendar ? listBtn : calendarBtn;

  activeEl.classList.add(...activeClasses);
  activeEl.classList.remove(...inactiveClasses);
  activeEl.setAttribute("aria-pressed", "true");

  inactiveEl.classList.remove(...activeClasses);
  inactiveEl.classList.add(...inactiveClasses);
  inactiveEl.setAttribute("aria-pressed", "false");
}

/**
 * Builds due-date reminders (service rules, monthly oil, STNK tax and plate)
 * from the already-loaded logs. No network access.
 *
 * @returns {Array<{
 *   id: string,
 *   date: string,
 *   title: string,
 *   label: string,
 *   action: "" | "oil" | "tax" | "plate" | "service",
 *   actionRuleId?: string,
 *   whatsappUrl?: string
 * }>}
 */
export function buildCalendarReminders() {
  const vehicle = state.vehicles.find((v) => v.id === state.activeVehicleId) || null;
  if (!vehicle) return [];

  const todayIso = getLocalTodayIso();
  const telemetry = summarizeVehicleTelemetry(
    vehicle,
    state.fuelLogs,
    state.maintenanceLogs,
    todayIso
  );

  const rows = summarizeRuleServiceReminders({
    rules: state.componentRules,
    maintenanceLogs: state.maintenanceLogs,
    fuelLogs: state.fuelLogs,
    vehicle,
    runningOdo: telemetry.currentOdometer,
    initialOdo: Number(vehicle.initial_odometer_km ?? 0),
    todayIso
  });

  const estimate = computeKmPerDay({
    fuelLogs: state.fuelLogs,
    maintenanceLogs: state.maintenanceLogs,
    vehicle,
    todayIso
  });
  const forecast = buildMaintenanceForecast({
    rows,
    kmPerDay: estimate.kmPerDay,
    todayIso
  });
  const forecastByRule = new Map(forecast.map((item) => [item.ruleId, item]));

  /** @type {ReturnType<typeof buildCalendarReminders>} */
  const reminders = [];

  for (const row of rows) {
    const predicted = forecastByRule.get(row.ruleId);
    const date = row.nextDueDate || predicted?.predictedDate || "";
    if (!date) continue;

    reminders.push({
      id: `reminder-${row.ruleId}`,
      date,
      title: row.categoryName,
      label: row.status === "overdue" ? "Terlambat" : "Jatuh tempo",
      action: "service",
      actionRuleId: row.ruleId
    });
  }

  const oil = resolveOilChangeReminder({
    vehicle,
    maintenanceLogs: state.maintenanceLogs,
    todayIso
  });
  if (oil.hasHistory && oil.dueDate) {
    const message = buildOilReminderMessage({ vehicle, reminder: oil, todayIso });
    reminders.push({
      id: "reminder-oil",
      date: oil.dueDate,
      title: "Ganti Oli Mesin",
      label: "Jatuh tempo",
      action: "oil",
      actionRuleId: resolveOilRuleId(state.componentRules),
      whatsappUrl: buildOilReminderWhatsAppUrl(vehicle.whatsapp_number, message)
    });
  }

  for (const item of summarizeTaxReminders(vehicle, todayIso, state.maintenanceLogs)) {
    const statusLine = item.overdue
      ? `Status: TERLAMBAT ${Math.abs(item.daysRemaining)} hari`
      : `Status: ${item.daysRemaining} hari lagi`;
    const message = [
      `*Pengingat ${item.label}*`,
      `${vehicle.name}${vehicle.plate_number ? ` (${vehicle.plate_number})` : ""}`,
      "",
      `Jatuh tempo: ${formatDateID(item.dueDate)}`,
      statusLine
    ].join("\n");

    reminders.push({
      id: `reminder-${item.kind}`,
      date: item.dueDate,
      title: item.label,
      label: item.overdue ? "Terlambat" : "Jatuh tempo",
      action: item.kind,
      whatsappUrl: buildOilReminderWhatsAppUrl(vehicle.whatsapp_number, message)
    });
  }

  return reminders;
}

export function renderCalendar() {
  const container = qs("#logs-calendar-view");
  if (!container) return;

  const todayIso = getLocalTodayIso();
  const entries = collectCalendarEntries({
    fuelLogs: state.fuelLogs,
    maintenanceLogs: state.maintenanceLogs,
    reminders: buildCalendarReminders(),
    searchQuery: state.searchQuery,
    category: "all",
    showReminders: state.showReminders,
    todayIso
  });

  container.innerHTML = renderLogCalendar({
    monthKey: state.currentMonth,
    todayIso,
    selectedDate: state.selectedDate,
    showReminders: state.showReminders,
    entries,
    renderEntryRow: (entry) => {
      if (!entry.log) return "";
      return entry.kind === "fuel" ? buildFuelRow(entry.log) : buildMaintRow(entry.log);
    },
    renderReminderRow: (entry) => renderReminderRow(entry, todayIso)
  });
}
