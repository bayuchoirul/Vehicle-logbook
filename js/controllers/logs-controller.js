import { isAdminUser, requireAuth, signOut } from "../services/auth-service.js";
import {
  deleteFuelLog,
  deleteMaintenanceLog,
  exportAllData,
  loadActiveVehicleLogs,
  listVehicleComponentRules,
  listVehicles,
  restoreBackup,
  updateFuelLog,
  updateMaintenanceLog
} from "../services/vehicle-service.js";
import {
  collectCalendarEntries,
  renderLogCalendar,
  renderReminderRow,
  shiftMonthKey
} from "../components/log-calendar.js";
import { extractIsoDate, formatDateID, formatMonthYearID, getLocalTodayIso } from "../utils/date.js";
import {
  bindModalDismissHandlers,
  closeModal,
  createModalSubmitHandler,
  escapeHtml,
  openModal,
  populateVehicleSelect,
  qs,
  renderUserRoleBadge,
  resolveInitialVehicleId,
  saveActiveVehicleId,
  setInputValue,
  setModalError,
  showToast,
  triggerTextFileDownload
} from "../utils/dom.js";
import {
  buildBackupFilename,
  parseBackupPayload,
  summarizeBackup
} from "../utils/backup.js";
import { buildLogTimeline, groupTimelineByMonth } from "../utils/log-timeline.js";
import { ensureAdmin } from "../utils/admin-guard.js";
import { createVehiclePageState } from "../utils/page-state.js";
import { initThemeToggle } from "../utils/theme.js";
import { buildMaintenanceForecast, computeKmPerDay } from "../utils/forecast.js";
import {
  MAINTENANCE_CATEGORIES,
  formatIDR,
  formatLiters,
  formatNumber,
  parseNumericInput,
  summarizeTaxReminders,
  summarizeVehicleTelemetry
} from "../utils/metrics.js";
import {
  buildOilReminderMessage,
  buildOilReminderWhatsAppUrl,
  resolveOilChangeReminder,
  resolveOilRuleId
} from "../utils/oil-reminder.js";
import { summarizeRuleServiceReminders } from "../utils/service-reminders.js";

const state = {
  ...createVehiclePageState(),
  viewMode: /** @type {"list" | "calendar"} */ ("list"),
  currentMonth: getLocalTodayIso().slice(0, 7),
  /** @type {string | null} */
  selectedDate: null,
  showReminders: true,
  searchQuery: "",
  dateFrom: "",
  dateTo: ""
};

function ensureAdminOrToast(actionLabel) {
  return ensureAdmin(state.isAdmin, `Hanya user Admin yang dapat ${actionLabel}.`);
}

/**
 * @param {"fuel" | "maint"} kind
 * @param {string} id
 * @returns {string}
 */
function renderAdminActions(kind, id) {
  if (!state.isAdmin) return "";
  const safeId = escapeHtml(id);
  return `
    <button
      type="button"
      data-edit-${kind}="${safeId}"
      class="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-300 dark:hover:bg-sky-500/20"
    >
      Edit
    </button>
    <button
      type="button"
      data-delete-${kind}="${safeId}"
      class="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
    >
      Hapus
    </button>
  `;
}

/**
 * @param {{
 *   kindBadgeHtml: string,
 *   title: string,
 *   badgesHtml: string,
 *   metaLine: string,
 *   cost: number,
 *   adminActionsHtml: string
 * }} params
 * @returns {string}
 */
function renderLogRow({ kindBadgeHtml, title, badgesHtml, metaLine, cost, adminActionsHtml }) {
  return `
    <div class="flex flex-wrap items-center justify-between gap-3 py-3.5">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          ${kindBadgeHtml}
          <p class="text-sm font-bold text-slate-900 dark:text-slate-100">${escapeHtml(title)}</p>
          ${badgesHtml}
        </div>
        <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">${metaLine}</p>
      </div>
      <div class="flex items-center gap-2">
        <p class="text-sm font-bold text-slate-900 dark:text-slate-100">${escapeHtml(formatIDR(cost))}</p>
        ${adminActionsHtml}
      </div>
    </div>
  `;
}

function renderSummary() {
  const container = qs("#logs-summary");
  if (!container) return;

  const fuelCount = state.fuelLogs.length;
  const maintCount = state.maintenanceLogs.length;
  const totalCost =
    state.fuelLogs.reduce((acc, log) => acc + (Number(log.total_cost) || 0), 0) +
    state.maintenanceLogs.reduce((acc, log) => acc + (Number(log.total_cost) || 0), 0);

  const chip = (classes, text) =>
    `<span class="rounded-full px-2.5 py-1 tabular-nums ${classes}">${escapeHtml(text)}</span>`;

  container.innerHTML = [
    chip("bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300", `BBM ${fuelCount}`),
    chip("bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300", `Servis ${maintCount}`),
    chip("bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300", `Total ${formatIDR(totalCost)}`)
  ].join("");
}

/**
 * @param {import("../types.js").FuelLog} f
 * @returns {string}
 */
function buildFuelRow(f) {
  const badgesHtml = `
    <span class="rounded-md bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
      ${formatLiters(f.liters)}
    </span>
    ${
      f.is_full_tank
        ? `<span class="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">Full Tank</span>`
        : ""
    }
  `;
  const metaLine = `${escapeHtml(formatDateID(f.logged_at))} • ${formatNumber(
    f.odometer_km,
    0
  )} km${f.station_name ? ` • ${escapeHtml(f.station_name)}` : ""}`;

  return renderLogRow({
    kindBadgeHtml: `<span class="rounded-md bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white dark:bg-sky-500 dark:text-slate-900">BBM</span>`,
    title: f.fuel_brand || "BBM",
    badgesHtml,
    metaLine,
    cost: f.total_cost,
    adminActionsHtml: renderAdminActions("fuel", f.id)
  });
}

/**
 * @param {import("../types.js").MaintenanceLog} m
 * @returns {string}
 */
function buildMaintRow(m) {
  const catLabel = MAINTENANCE_CATEGORIES[m.category] || m.category;
  const badgesHtml = `
    <span class="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
      ${escapeHtml(catLabel)}
    </span>
  `;
  const metaLine = `${escapeHtml(formatDateID(m.logged_at))} • ${formatNumber(
    m.odometer_km,
    0
  )} km${m.workshop_name ? ` • ${escapeHtml(m.workshop_name)}` : ""}${
    m.next_due_km ? ` • Next: ${formatNumber(m.next_due_km, 0)} km` : ""
  }`;

  return renderLogRow({
    kindBadgeHtml: `<span class="rounded-md bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white dark:bg-amber-400 dark:text-slate-900">Servis</span>`,
    title: m.title,
    badgesHtml,
    metaLine,
    cost: m.total_cost,
    adminActionsHtml: renderAdminActions("maint", m.id)
  });
}

function renderViewModeToggle() {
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
function buildCalendarReminders() {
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

function renderCalendar() {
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

function renderLogs() {
  renderSummary();
  renderViewModeToggle();
  renderDateRangeReset();

  const isCalendar = state.viewMode === "calendar";
  qs("#logs-list-view")?.classList.toggle("hidden", isCalendar);
  qs("#logs-calendar-view")?.classList.toggle("hidden", !isCalendar);

  if (isCalendar) {
    renderCalendar();
    return;
  }

  renderLogsList();
}

/**
 * @param {string} message
 * @param {"info" | "success" | "error"} [tone="info"]
 */
function setBackupStatus(message, tone = "info") {
  const el = qs("#backup-status");
  if (!el) return;

  el.textContent = message;
  el.classList.remove(
    "hidden",
    "text-slate-500",
    "text-emerald-700",
    "text-rose-700",
    "dark:text-slate-400",
    "dark:text-emerald-300",
    "dark:text-rose-300"
  );
  el.classList.add(
    tone === "success"
      ? "text-emerald-700"
      : tone === "error"
        ? "text-rose-700"
        : "text-slate-500"
  );
  el.classList.add(
    tone === "success"
      ? "dark:text-emerald-300"
      : tone === "error"
        ? "dark:text-rose-300"
        : "dark:text-slate-400"
  );
}

async function handleBackupExport() {
  const button = /** @type {HTMLButtonElement | null} */ (qs("#btn-backup-export"));
  if (button) button.disabled = true;
  setBackupStatus("Menyiapkan backup...");

  try {
    const payload = await exportAllData();
    const summary = summarizeBackup(payload);

    triggerTextFileDownload(
      buildBackupFilename(payload.exported_at),
      JSON.stringify(payload, null, 2),
      "application/json;charset=utf-8;"
    );

    setBackupStatus(
      `Backup terunduh: ${summary.vehicles} kendaraan, ${summary.fuelLogs} log BBM, ${summary.maintenanceLogs} log servis.`,
      "success"
    );
  } catch (err) {
    setBackupStatus(err instanceof Error ? err.message : "Gagal membuat backup.", "error");
  } finally {
    if (button) button.disabled = false;
  }
}

/**
 * @param {File | null | undefined} file
 */
async function handleBackupRestore(file) {
  if (!file) return;
  if (!ensureAdminOrToast("memulihkan backup")) return;

  let payload;
  try {
    payload = parseBackupPayload(await file.text());
  } catch (err) {
    setBackupStatus(err instanceof Error ? err.message : "File backup tidak valid.", "error");
    return;
  }

  const summary = summarizeBackup(payload);
  const confirmed = window.confirm(
    `Pulihkan ${summary.vehicles} kendaraan, ${summary.fuelLogs} log BBM, dan ${summary.maintenanceLogs} log servis?\n\nData akan DITAMBAHKAN ke akun ini, bukan menggantikan data yang sudah ada.`
  );
  if (!confirmed) return;

  const button = /** @type {HTMLButtonElement | null} */ (qs("#btn-backup-restore"));
  if (button) button.disabled = true;
  setBackupStatus("Memulihkan data...");

  try {
    const result = await restoreBackup(payload, {
      onProgress: ({ phase, done, total }) => {
        const label =
          phase === "vehicle" ? "kendaraan" : phase === "fuel" ? "log BBM" : "log servis";
        setBackupStatus(`Memulihkan ${label} ${done}/${total}...`);
      }
    });

    state.vehicles = await listVehicles();
    if (!state.activeVehicleId && state.vehicles.length) {
      state.activeVehicleId = state.vehicles[0].id;
    }
    populateVehicleSelect(
      /** @type {HTMLSelectElement | null} */ (qs("#logs-vehicle-selector")),
      state.vehicles,
      state.activeVehicleId
    );
    await loadLogsForActiveVehicle();

    setBackupStatus(
      `Pemulihan selesai: ${result.vehicles} kendaraan, ${result.fuelLogs} log BBM, ${result.maintenanceLogs} log servis.`,
      "success"
    );
  } catch (err) {
    setBackupStatus(err instanceof Error ? err.message : "Gagal memulihkan backup.", "error");
  } finally {
    if (button) button.disabled = false;
  }
}

function renderDateRangeReset() {
  const reset = qs("#logs-date-reset");
  if (!reset) return;
  reset.classList.toggle("hidden", !state.dateFrom && !state.dateTo);
}

function renderLogsList() {
  const container = qs("#logs-list-container");
  if (!container) return;

  const timeline = buildLogTimeline({
    fuelLogs: state.fuelLogs,
    maintenanceLogs: state.maintenanceLogs,
    searchQuery: state.searchQuery,
    dateFrom: state.dateFrom,
    dateTo: state.dateTo
  });

  if (!timeline.length) {
    container.innerHTML = `<p class="py-8 text-center text-sm text-slate-500 dark:text-slate-400">Tidak ada catatan BBM atau servis yang cocok.</p>`;
    return;
  }

  container.innerHTML = groupTimelineByMonth(timeline)
    .map(
      (group) => `
        <div class="flex items-center justify-between gap-2 pt-3 pb-1">
          <p class="text-[11px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500">
            ${escapeHtml(group.monthKey ? formatMonthYearID(group.monthKey) : "Tanpa tanggal")}
          </p>
          <span class="text-[11px] font-semibold text-slate-400 tabular-nums dark:text-slate-500">
            ${group.entries.length} catatan
          </span>
        </div>
        ${group.entries
          .map((entry) =>
            entry.kind === "fuel"
              ? buildFuelRow(/** @type {import("../types.js").FuelLog} */ (entry.log))
              : buildMaintRow(/** @type {import("../types.js").MaintenanceLog} */ (entry.log))
          )
          .join("")}
      `
    )
    .join("");
}

async function loadLogsForActiveVehicle() {
  if (!state.activeVehicleId) {
    state.fuelLogs = [];
    state.maintenanceLogs = [];
    renderLogs();
    return;
  }

  saveActiveVehicleId(state.activeVehicleId);
  const { fuelLogs, maintenanceLogs, fuelError, maintenanceError } =
    await loadActiveVehicleLogs(state.activeVehicleId);

  state.fuelLogs = fuelLogs;
  state.maintenanceLogs = maintenanceLogs;

  if (fuelError) showToast(fuelError.message || "Gagal memuat log BBM.", "error");
  if (maintenanceError) showToast(maintenanceError.message || "Gagal memuat log servis.", "error");

  renderLogs();
}

/**
 * @param {import("../types.js").FuelLog} log
 */
function openEditFuelModal(log) {
  setModalError("modal-edit-fuel", "");
  setInputValue("#edit-fuel-id", log.id);
  setInputValue("#edit-fuel-date", String(log.logged_at).slice(0, 10));
  setInputValue("#edit-fuel-odometer", String(log.odometer_km));
  setInputValue("#edit-fuel-brand", log.fuel_brand || "Pertamax");
  setInputValue("#edit-fuel-price", String(log.price_per_liter ?? ""));
  setInputValue("#edit-fuel-total", String(log.total_cost));
  setInputValue("#edit-fuel-station", log.station_name || "");
  const fullCheck = /** @type {HTMLInputElement | null} */ (qs("#edit-fuel-full"));
  if (fullCheck) fullCheck.checked = Boolean(log.is_full_tank);
  openModal("modal-edit-fuel");
}

/**
 * @param {import("../types.js").MaintenanceLog} log
 */
function openEditMaintModal(log) {
  setModalError("modal-edit-maint", "");
  setInputValue("#edit-maint-id", log.id);
  setInputValue("#edit-maint-date", String(log.logged_at).slice(0, 10));
  setInputValue("#edit-maint-odometer", String(log.odometer_km));
  setInputValue("#edit-maint-category", log.category || "other");
  setInputValue("#edit-maint-cost", String(log.total_cost));
  setInputValue("#edit-maint-title", log.title || "");
  setInputValue("#edit-maint-workshop", log.workshop_name || "");
  setInputValue("#edit-maint-next-due", log.next_due_km ? String(log.next_due_km) : "");
  openModal("modal-edit-maint");
}

/**
 * @param {{
 *   confirmText: string,
 *   successText: string,
 *   errorText: string,
 *   removeFn: () => Promise<void>
 * }} params
 */
async function confirmAndDeleteLog({ confirmText, successText, errorText, removeFn }) {
  if (!ensureAdminOrToast("menghapus log")) return;
  if (!window.confirm(confirmText)) return;
  try {
    await removeFn();
    await loadLogsForActiveVehicle();
    showToast(successText, "success");
  } catch (err) {
    showToast(err instanceof Error ? err.message : errorText, "error");
  }
}

/**
 * @param {string} dateIso
 */
function openAddLogModal(dateIso) {
  setInputValue("#add-log-date", extractIsoDate(dateIso) || getLocalTodayIso());
  openModal("modal-add-log-date");
}

/**
 * @param {"fuel" | "maint"} kind
 */
function goToAddLog(kind) {
  const dateInput = /** @type {HTMLInputElement | null} */ (qs("#add-log-date"));
  const date = extractIsoDate(dateInput?.value) || getLocalTodayIso();
  window.location.href = `./index.html?add=${kind}&date=${encodeURIComponent(date)}`;
}

function bindLogsEvents() {
  bindModalDismissHandlers();

  qs("#btn-signout")?.addEventListener("click", async () => {
    await signOut("./login.html");
  });

  qs("#logs-vehicle-selector")?.addEventListener("change", async (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    state.activeVehicleId = select.value;
    state.selectedDate = null;
    await loadLogsForActiveVehicle();
  });

  qs("#logs-search")?.addEventListener("input", (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    state.searchQuery = input.value;
    renderLogs();
  });

  qs("#logs-date-from")?.addEventListener("change", (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    state.dateFrom = input.value;
    renderLogs();
  });

  qs("#logs-date-to")?.addEventListener("change", (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    state.dateTo = input.value;
    renderLogs();
  });

  qs("#logs-date-reset")?.addEventListener("click", () => {
    state.dateFrom = "";
    state.dateTo = "";
    setInputValue("#logs-date-from", "");
    setInputValue("#logs-date-to", "");
    renderLogs();
  });

  qs("#logs-list-container")?.addEventListener("click", handleLogActionClick);
  qs("#logs-calendar-view")?.addEventListener("click", handleLogActionClick);

  qs("#btn-backup-export")?.addEventListener("click", handleBackupExport);

  qs("#btn-backup-restore")?.addEventListener("click", () => {
    const input = /** @type {HTMLInputElement | null} */ (qs("#backup-file-input"));
    input?.click();
  });

  qs("#backup-file-input")?.addEventListener("change", async (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    const file = input.files?.[0];
    await handleBackupRestore(file);
    input.value = "";
  });

  bindCalendarEvents();

  async function handleLogActionClick(event) {
    const target = /** @type {HTMLElement} */ (event.target);

    const editFuelBtn = target.closest("[data-edit-fuel]");
    if (editFuelBtn) {
      if (!ensureAdminOrToast("mengedit log")) return;
      const id = editFuelBtn.getAttribute("data-edit-fuel") || "";
      const log = state.fuelLogs.find((item) => item.id === id);
      if (log) openEditFuelModal(log);
      return;
    }

    const editMaintBtn = target.closest("[data-edit-maint]");
    if (editMaintBtn) {
      if (!ensureAdminOrToast("mengedit log")) return;
      const id = editMaintBtn.getAttribute("data-edit-maint") || "";
      const log = state.maintenanceLogs.find((item) => item.id === id);
      if (log) openEditMaintModal(log);
      return;
    }

    const delFuelBtn = target.closest("[data-delete-fuel]");
    if (delFuelBtn) {
      const id = delFuelBtn.getAttribute("data-delete-fuel") || "";
      if (!id) return;
      await confirmAndDeleteLog({
        confirmText: "Hapus catatan BBM ini?",
        successText: "Catatan BBM dihapus.",
        errorText: "Gagal menghapus log BBM.",
        removeFn: () => deleteFuelLog(id)
      });
      return;
    }

    const delMaintBtn = target.closest("[data-delete-maint]");
    if (delMaintBtn) {
      const id = delMaintBtn.getAttribute("data-delete-maint") || "";
      if (!id) return;
      await confirmAndDeleteLog({
        confirmText: "Hapus catatan servis ini?",
        successText: "Catatan servis dihapus.",
        errorText: "Gagal menghapus log servis.",
        removeFn: () => deleteMaintenanceLog(id)
      });
    }
  }

  function bindCalendarEvents() {
    qs("#view-mode-list")?.addEventListener("click", () => {
      state.viewMode = "list";
      renderLogs();
    });

    qs("#view-mode-calendar")?.addEventListener("click", () => {
      state.viewMode = "calendar";
      renderLogs();
    });

    qs("#logs-calendar-view")?.addEventListener("change", (event) => {
      const input = /** @type {HTMLInputElement} */ (event.target);
      if (input.id !== "calendar-show-reminders") return;
      state.showReminders = input.checked;
      renderLogs();
    });

    qs("#logs-calendar-view")?.addEventListener("click", (event) => {
      const target = /** @type {HTMLElement} */ (event.target);

      const navBtn = target.closest("[data-cal-nav]");
      if (navBtn) {
        state.currentMonth = shiftMonthKey(
          state.currentMonth,
          Number(navBtn.getAttribute("data-cal-nav") || 0)
        );
        state.selectedDate = null;
        renderLogs();
        return;
      }

      if (target.closest("[data-cal-today]")) {
        state.currentMonth = getLocalTodayIso().slice(0, 7);
        state.selectedDate = null;
        renderLogs();
        return;
      }

      if (target.closest("[data-cal-show-all]")) {
        state.selectedDate = null;
        renderLogs();
        return;
      }

      const dateBtn = target.closest("[data-cal-date]");
      if (dateBtn) {
        const iso = dateBtn.getAttribute("data-cal-date") || "";
        state.selectedDate = state.selectedDate === iso ? null : iso;
        renderLogs();
        return;
      }

      const addBtn = target.closest("[data-add-log-date]");
      if (addBtn) {
        openAddLogModal(addBtn.getAttribute("data-add-log-date") || "");
      }
    });

    qs("#btn-add-log-fuel")?.addEventListener("click", () => goToAddLog("fuel"));
    qs("#btn-add-log-maint")?.addEventListener("click", () => goToAddLog("maint"));
  }

  qs("#form-edit-fuel")?.addEventListener(
    "submit",
    createModalSubmitHandler({
      modalId: "modal-edit-fuel",
      buttonSelector: "#btn-submit-edit-fuel",
      fallbackError: "Gagal memperbarui catatan BBM.",
      guard: () => ensureAdminOrToast("mengedit"),
      onSubmit: async (formData) => {
        const id = String(formData.get("id") || "");
        await updateFuelLog(id, {
          logged_at: String(formData.get("logged_at") || ""),
          odometer_km: parseNumericInput(formData.get("odometer_km"), 0),
          fuel_brand: String(formData.get("fuel_brand") || "Pertamax"),
          price_per_liter: parseNumericInput(formData.get("price_per_liter"), 0),
          total_cost: parseNumericInput(formData.get("total_cost"), 0),
          station_name: String(formData.get("station_name") || ""),
          is_full_tank: formData.get("is_full_tank") === "on"
        });

        closeModal("modal-edit-fuel");
        await loadLogsForActiveVehicle();
        showToast("Catatan BBM berhasil diperbarui.", "success");
      }
    })
  );

  qs("#form-edit-maint")?.addEventListener(
    "submit",
    createModalSubmitHandler({
      modalId: "modal-edit-maint",
      buttonSelector: "#btn-submit-edit-maint",
      fallbackError: "Gagal memperbarui catatan servis.",
      guard: () => ensureAdminOrToast("mengedit"),
      onSubmit: async (formData) => {
        const id = String(formData.get("id") || "");
        const nextDueKm = parseNumericInput(formData.get("next_due_km"), 0);

        await updateMaintenanceLog(id, {
          logged_at: String(formData.get("logged_at") || ""),
          odometer_km: parseNumericInput(formData.get("odometer_km"), 0),
          category: String(formData.get("category") || "other"),
          title: String(formData.get("title") || ""),
          workshop_name: String(formData.get("workshop_name") || ""),
          total_cost: parseNumericInput(formData.get("total_cost"), 0),
          next_due_km: nextDueKm > 0 ? nextDueKm : null
        });

        closeModal("modal-edit-maint");
        await loadLogsForActiveVehicle();
        showToast("Catatan servis berhasil diperbarui.", "success");
      }
    })
  );
}

async function initLogsPage() {
  try {
    const user = await requireAuth("./login.html");
    state.isAdmin = isAdminUser(user);
    renderUserRoleBadge(user.email || "", state.isAdmin);
    bindLogsEvents();
    initThemeToggle({
      button: /** @type {HTMLElement | null} */ (qs("[data-theme-toggle]")),
      metaThemeColor: qs('meta[name="theme-color"]')
    });

    state.vehicles = await listVehicles();
    state.activeVehicleId = resolveInitialVehicleId(state.vehicles);
    state.componentRules = await listVehicleComponentRules().catch(() => []);

    populateVehicleSelect(
      /** @type {HTMLSelectElement | null} */ (qs("#logs-vehicle-selector")),
      state.vehicles,
      state.activeVehicleId
    );
    await loadLogsForActiveVehicle();
  } catch (err) {
    if (err instanceof Error && err.message === "AUTH_REDIRECT") return;
    showToast(err instanceof Error ? err.message : "Gagal memuat riwayat log.", "error");
  }
}

document.addEventListener("DOMContentLoaded", initLogsPage);
