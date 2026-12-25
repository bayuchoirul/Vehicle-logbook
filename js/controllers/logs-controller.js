import {
  deleteFuelLog,
  deleteMaintenanceLog,
  listTrips,
  loadActiveVehicleLogs,
  listVehicleComponentRules,
  listVehicles,
  updateFuelLog,
  updateMaintenanceLog
} from "../services/vehicle-service.js";
import { shiftMonthKey } from "../components/log-calendar.js";
import { getLocalTodayIso } from "../utils/date.js";
import { bindSignOut, bootstrapPage } from "../utils/page-bootstrap.js";
import {
  bindModalDismissHandlers,
  bindVehicleSelector,
  closeModal,
  createModalSubmitHandler,
  populateVehicleSelect,
  qs,
  resolveInitialVehicleId,
  saveActiveVehicleId,
  setInputValue,
  showToast,
  swapView
} from "../utils/dom.js";
import { validateNumericFields } from "./dashboard/dialogs/shared.js";
import { handleBackupExport, handleBackupRestore } from "./logs/backup-panel.js";
import { renderCalendar, renderViewModeToggle } from "./logs/calendar-view.js";
import {
  confirmAndDeleteLog,
  goToAddLog,
  openAddLogModal,
  openEditFuelModal,
  openEditMaintModal
} from "./logs/modals.js";
import { renderDateRangeReset, renderLogsList, renderSummary } from "./logs/rows.js";
import { renderTripsList } from "./logs/trips-view.js";
import { ensureAdminOrToast, state } from "./logs/state.js";

function renderLogs() {
  renderSummary();
  renderViewModeToggle();
  renderDateRangeReset();

  const isCalendar = state.viewMode === "calendar";
  const isTrips = state.viewMode === "trips";

  swapView(
    [qs("#logs-list-view"), qs("#logs-calendar-view"), qs("#logs-trips-view")],
    isCalendar ? qs("#logs-calendar-view") : isTrips ? qs("#logs-trips-view") : qs("#logs-list-view")
  );

  if (isCalendar) {
    renderCalendar();
    return;
  }

  if (isTrips) {
    renderTripsList();
    return;
  }

  renderLogsList();
}

async function loadLogsForActiveVehicle() {
  if (!state.activeVehicleId) {
    state.fuelLogs = [];
    state.maintenanceLogs = [];
    state.trips = [];
    renderLogs();
    return;
  }

  saveActiveVehicleId(state.activeVehicleId);
  const [{ fuelLogs, maintenanceLogs, fuelError, maintenanceError }, trips] = await Promise.all([
    loadActiveVehicleLogs(state.activeVehicleId),
    listTrips(state.activeVehicleId).catch(() => [])
  ]);

  state.fuelLogs = fuelLogs;
  state.maintenanceLogs = maintenanceLogs;
  state.trips = trips || [];

  if (fuelError) showToast(fuelError.message || "Gagal memuat log BBM.", "error");
  if (maintenanceError) showToast(maintenanceError.message || "Gagal memuat log servis.", "error");

  renderLogs();
}

/**
 * @param {Event} event
 */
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
      removeFn: () => deleteFuelLog(id),
      reloadLogs: loadLogsForActiveVehicle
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
      removeFn: () => deleteMaintenanceLog(id),
      reloadLogs: loadLogsForActiveVehicle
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

  qs("#view-mode-trips")?.addEventListener("click", () => {
    state.viewMode = "trips";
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

function bindLogsEvents() {
  bindModalDismissHandlers();

  bindSignOut("./login.html");

  bindVehicleSelector("#logs-vehicle-selector", {
    state,
    onSwitch: async () => {
      state.selectedDate = null;
      await loadLogsForActiveVehicle();
    }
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
    await handleBackupRestore(file, loadLogsForActiveVehicle);
    input.value = "";
  });

  bindCalendarEvents();

  qs("#form-edit-fuel")?.addEventListener(
    "submit",
    createModalSubmitHandler({
      modalId: "modal-edit-fuel",
      buttonSelector: "#btn-submit-edit-fuel",
      fallbackError: "Gagal memperbarui catatan BBM.",
      guard: () => ensureAdminOrToast("mengedit"),
      onSubmit: async (formData) => {
        const id = String(formData.get("id") || "");

        const check = validateNumericFields([
          { id: "edit-fuel-odometer", label: "Odometer", allowZero: true, max: 2_000_000 },
          { id: "edit-fuel-total", label: "Total biaya", max: 100_000_000 },
          { id: "edit-fuel-price", label: "Harga per liter", max: 1_000_000 }
        ]);
        if (!check.ok) throw new Error(check.firstError);

        await updateFuelLog(id, {
          logged_at: String(formData.get("logged_at") || ""),
          odometer_km: check.values["edit-fuel-odometer"],
          fuel_brand: String(formData.get("fuel_brand") || "Pertamax"),
          price_per_liter: check.values["edit-fuel-price"],
          total_cost: check.values["edit-fuel-total"],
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

        const check = validateNumericFields([
          { id: "edit-maint-odometer", label: "Odometer", allowZero: true, max: 2_000_000 },
          { id: "edit-maint-next-due", label: "Jatuh tempo km", allowZero: true, max: 2_000_000 },
          { id: "edit-maint-cost", label: "Biaya servis", max: 100_000_000 }
        ]);
        if (!check.ok) throw new Error(check.firstError);

        const nextDueKm = check.values["edit-maint-next-due"];

        await updateMaintenanceLog(id, {
          logged_at: String(formData.get("logged_at") || ""),
          odometer_km: check.values["edit-maint-odometer"],
          category: String(formData.get("category") || "other"),
          title: String(formData.get("title") || ""),
          workshop_name: String(formData.get("workshop_name") || ""),
          total_cost: check.values["edit-maint-cost"],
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
  await bootstrapPage({
    state,
    errorMessage: "Gagal memuat riwayat log.",
    onBind: () => bindLogsEvents(),
    onReady: async () => {
      state.vehicles = await listVehicles();
      state.activeVehicleId = resolveInitialVehicleId(state.vehicles);
      state.componentRules = await listVehicleComponentRules().catch(() => []);

      populateVehicleSelect(
        /** @type {HTMLSelectElement | null} */ (qs("#logs-vehicle-selector")),
        state.vehicles,
        state.activeVehicleId
      );
      await loadLogsForActiveVehicle();
    }
  });
}

document.addEventListener("DOMContentLoaded", initLogsPage);
