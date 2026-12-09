import { isAdminUser, requireAuth, signOut } from "../services/auth-service.js";
import {
  deleteFuelLog,
  deleteMaintenanceLog,
  listFuelLogs,
  listMaintenanceLogs,
  listVehicleComponentRules,
  listVehicles,
  updateFuelLog,
  updateMaintenanceLog
} from "../services/vehicle-service.js";
import {
  collectCalendarEntries,
  renderLogCalendar,
  renderReminderRow,
  shiftMonthKey
} from "../components/log-calendar.js";
import { extractIsoDate, formatDateID, getLocalTodayIso } from "../utils/date.js";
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
  showToast
} from "../utils/dom.js";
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
  isAdmin: false,
  /** @type {import("../types.js").Vehicle[]} */
  vehicles: [],
  activeVehicleId: "",
  activeTab: /** @type {"fuel" | "maintenance"} */ ("fuel"),
  viewMode: /** @type {"list" | "calendar"} */ ("list"),
  currentMonth: getLocalTodayIso().slice(0, 7),
  /** @type {string | null} */
  selectedDate: null,
  showReminders: true,
  searchQuery: "",
  /** @type {import("../types.js").VehicleComponentRule[]} */
  componentRules: [],
  /** @type {import("../types.js").FuelLog[]} */
  fuelLogs: [],
  /** @type {import("../types.js").MaintenanceLog[]} */
  maintenanceLogs: []
};

function ensureAdminOrToast(actionLabel) {
  if (state.isAdmin) return true;
  showToast(`Hanya user Admin yang dapat ${actionLabel}.`, "error");
  return false;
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
      class="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100"
    >
      Edit
    </button>
    <button
      type="button"
      data-delete-${kind}="${safeId}"
      class="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
    >
      Hapus
    </button>
  `;
}

/**
 * @param {{
 *   title: string,
 *   badgesHtml: string,
 *   metaLine: string,
 *   cost: number,
 *   adminActionsHtml: string
 * }} params
 * @returns {string}
 */
function renderLogRow({ title, badgesHtml, metaLine, cost, adminActionsHtml }) {
  return `
    <div class="flex flex-wrap items-center justify-between gap-3 py-3.5">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <p class="text-sm font-bold text-slate-900">${escapeHtml(title)}</p>
          ${badgesHtml}
        </div>
        <p class="mt-1 text-xs text-slate-500">${metaLine}</p>
      </div>
      <div class="flex items-center gap-2">
        <p class="text-sm font-bold text-slate-900">${escapeHtml(formatIDR(cost))}</p>
        ${adminActionsHtml}
      </div>
    </div>
  `;
}

function renderTabCounters() {
  const fuelTab = qs("#tab-fuel");
  const maintTab = qs("#tab-maint");
  if (fuelTab) fuelTab.textContent = `Log BBM (${state.fuelLogs.length})`;
  if (maintTab) maintTab.textContent = `Log Servis (${state.maintenanceLogs.length})`;

  const activeClasses = ["bg-white", "text-slate-900", "shadow-xs"];
  const inactiveClasses = ["text-slate-600", "hover:text-slate-900"];

  const isFuel = state.activeTab === "fuel";
  const activeEl = isFuel ? fuelTab : maintTab;
  const inactiveEl = isFuel ? maintTab : fuelTab;

  activeEl?.classList.add(...activeClasses);
  activeEl?.classList.remove(...inactiveClasses);
  inactiveEl?.classList.remove(...activeClasses);
  inactiveEl?.classList.add(...inactiveClasses);
}

/**
 * @param {import("../types.js").FuelLog} f
 * @returns {string}
 */
function buildFuelRow(f) {
  const badgesHtml = `
    <span class="rounded-md bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">
      ${formatLiters(f.liters)}
    </span>
    ${
      f.is_full_tank
        ? `<span class="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Full Tank</span>`
        : ""
    }
  `;
  const metaLine = `${escapeHtml(formatDateID(f.logged_at))} • ${formatNumber(
    f.odometer_km,
    0
  )} km${f.station_name ? ` • ${escapeHtml(f.station_name)}` : ""}`;

  return renderLogRow({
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
    <span class="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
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

  const activeClasses = ["bg-white", "text-slate-900", "shadow-xs"];
  const inactiveClasses = ["text-slate-600", "hover:text-slate-900"];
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
    category: state.activeTab === "fuel" ? "fuel" : "maintenance",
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
  renderTabCounters();
  renderViewModeToggle();

  const isCalendar = state.viewMode === "calendar";
  qs("#logs-list-view")?.classList.toggle("hidden", isCalendar);
  qs("#logs-calendar-view")?.classList.toggle("hidden", !isCalendar);

  if (isCalendar) {
    renderCalendar();
    return;
  }

  renderLogsList();
}

function renderLogsList() {
  const container = qs("#logs-list-container");
  if (!container) return;

  const q = state.searchQuery.trim().toLowerCase();

  if (state.activeTab === "fuel") {
    const filtered = state.fuelLogs.filter((f) => {
      if (!q) return true;
      return (
        String(f.fuel_brand || "").toLowerCase().includes(q) ||
        String(f.station_name || "").toLowerCase().includes(q) ||
        String(f.logged_at || "").includes(q) ||
        String(f.odometer_km || "").includes(q)
      );
    });

    if (!filtered.length) {
      container.innerHTML = `<p class="py-8 text-center text-sm text-slate-500">Tidak ada catatan BBM yang cocok.</p>`;
      return;
    }

    container.innerHTML = filtered.map(buildFuelRow).join("");
    return;
  }

  const filteredMaint = state.maintenanceLogs.filter((m) => {
    if (!q) return true;
    const catLabel = MAINTENANCE_CATEGORIES[m.category] || m.category;
    return (
      String(m.title || "").toLowerCase().includes(q) ||
      String(m.workshop_name || "").toLowerCase().includes(q) ||
      String(catLabel).toLowerCase().includes(q) ||
      String(m.logged_at || "").includes(q)
    );
  });

  if (!filteredMaint.length) {
    container.innerHTML = `<p class="py-8 text-center text-sm text-slate-500">Tidak ada catatan servis yang cocok.</p>`;
    return;
  }

  container.innerHTML = filteredMaint.map(buildMaintRow).join("");
}

async function loadLogsForActiveVehicle() {
  if (!state.activeVehicleId) {
    state.fuelLogs = [];
    state.maintenanceLogs = [];
    renderLogs();
    return;
  }

  saveActiveVehicleId(state.activeVehicleId);
  const [fuelResult, maintResult] = await Promise.allSettled([
    listFuelLogs(state.activeVehicleId),
    listMaintenanceLogs(state.activeVehicleId)
  ]);

  if (fuelResult.status === "fulfilled") {
    state.fuelLogs = fuelResult.value;
  } else {
    state.fuelLogs = [];
    showToast(
      fuelResult.reason instanceof Error
        ? fuelResult.reason.message
        : "Gagal memuat log BBM.",
      "error"
    );
  }

  if (maintResult.status === "fulfilled") {
    state.maintenanceLogs = maintResult.value;
  } else {
    state.maintenanceLogs = [];
    showToast(
      maintResult.reason instanceof Error
        ? maintResult.reason.message
        : "Gagal memuat log servis.",
      "error"
    );
  }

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

  qs("#tab-fuel")?.addEventListener("click", () => {
    state.activeTab = "fuel";
    renderLogs();
  });

  qs("#tab-maint")?.addEventListener("click", () => {
    state.activeTab = "maintenance";
    renderLogs();
  });

  qs("#logs-search")?.addEventListener("input", (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    state.searchQuery = input.value;
    renderLogs();
  });

  qs("#logs-list-container")?.addEventListener("click", handleLogActionClick);
  qs("#logs-calendar-view")?.addEventListener("click", handleLogActionClick);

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
