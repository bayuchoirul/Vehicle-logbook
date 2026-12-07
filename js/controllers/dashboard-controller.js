import { isAdminUser, requireAuth, signOut } from "../services/auth-service.js";
import {
  createFuelLog,
  createMaintenanceLog,
  listFuelLogs,
  listFuelPrices,
  listMaintenanceLogs,
  listVehicleComponentRules,
  listVehicles,
  updateVehicle
} from "../services/vehicle-service.js";
import {
  flushQueue,
  isOffline,
  queueSize,
  subscribeQueue
} from "../services/offline-queue.js";
import { getVehicleMotorType, inferMotorType } from "../utils/component-rules.js";
import { getLocalTodayIso } from "../utils/date.js";
import {
  bindModalDismissHandlers,
  consumeUrlAuthError,
  populateVehicleSelect,
  qs,
  renderUserRoleBadge,
  resolveInitialVehicleId,
  saveActiveVehicleId,
  showToast
} from "../utils/dom.js";
import {
  formatLiters,
  resolveDefaultReportMonth,
  summarizeTaxReminders,
  summarizeVehicleTelemetry
} from "../utils/metrics.js";
import { registerDashboardModals, updateFuelLitersPreview } from "./dashboard/modals.js";
import { renderFuelConsumptionSection } from "./dashboard/fuel-consumption.js";
import { resolveOilRuleId, resolveOilChangeReminder } from "../utils/oil-reminder.js";
import { summarizeRuleServiceReminders } from "../utils/service-reminders.js";
import {
  buildReminderNotifications,
  getNotificationPermission,
  notifyDueReminders,
  requestNotificationPermission
} from "../services/notification-service.js";
import {
  registerMonthlyReportControls,
  renderMonthlyReport
} from "./dashboard/monthly-report.js";
import { createNearbyStationsController } from "./dashboard/nearby-stations.js";
import { bindReceiptScanner } from "./dashboard/receipt-scan.js";
import { renderDashboardView, updateMaintIntervalHint } from "./dashboard/renderers.js";

const state = {
  isAdmin: false,
  /** @type {import("../types.js").Vehicle[]} */
  vehicles: [],
  activeVehicleId: "",
  /** @type {import("../types.js").FuelPriceOption[]} */
  fuelPrices: [],
  /** @type {import("../types.js").VehicleComponentRule[]} */
  componentRules: [],
  selectedReportMonth: "",
  /** @type {import("../types.js").FuelLog[]} */
  fuelLogs: [],
  /** @type {import("../types.js").MaintenanceLog[]} */
  maintenanceLogs: []
};

/** @type {ReturnType<typeof createNearbyStationsController> | null} */
let nearbyStations = null;

function getActiveVehicle() {
  return state.vehicles.find((v) => v.id === state.activeVehicleId) || null;
}

function ensureAdminOrToast() {
  if (state.isAdmin) return true;
  showToast("Akses ditolak: hanya user Admin yang dapat mengubah data.", "error");
  return false;
}

function applyAdminAccessUI() {
  const adminControlSelectors = [
    "#btn-open-edit-vehicle-modal",
    "#btn-open-vehicle-modal",
    "#btn-empty-add-vehicle",
    "#btn-open-fuel-modal",
    "#btn-open-maint-modal"
  ];

  for (const selector of adminControlSelectors) {
    const el = qs(selector);
    if (el) el.classList.toggle("hidden", !state.isAdmin);
  }
}

function renderVehicleSelector() {
  const select = /** @type {HTMLSelectElement | null} */ (qs("#vehicle-selector"));
  const emptyBanner = qs("#empty-vehicle-banner");
  const dashboardMain = qs("#dashboard-main");
  const metaBadge = qs("#vehicle-meta-badge");

  if (!select) return;

  if (!state.vehicles.length) {
    populateVehicleSelect(select, [], "");
    emptyBanner?.classList.remove("hidden");
    dashboardMain?.classList.add("hidden");
    if (metaBadge) metaBadge.textContent = "0 Kendaraan";
    applyAdminAccessUI();
    return;
  }

  emptyBanner?.classList.add("hidden");
  dashboardMain?.classList.remove("hidden");

  populateVehicleSelect(select, state.vehicles, state.activeVehicleId);

  const active = getActiveVehicle();
  if (metaBadge && active) {
    const motorType = getVehicleMotorType(active);
    const typeLabel = motorType === "bebek" ? "Bebek" : "Matic";
    metaBadge.textContent = `${typeLabel} • ${active.fuel_type || "Pertamax"} • Tangki ${formatLiters(
      active.tank_capacity_liters ?? 3.7
    )}`;
  }

  applyAdminAccessUI();
}

function renderDashboard() {
  const vehicle = getActiveVehicle();
  const todayIso = getLocalTodayIso();

  renderDashboardView({
    vehicle,
    fuelLogs: state.fuelLogs,
    maintenanceLogs: state.maintenanceLogs,
    isAdmin: state.isAdmin,
    componentRules: state.componentRules
  });

  if (vehicle) {
    const telemetry = summarizeVehicleTelemetry(
      vehicle,
      state.fuelLogs,
      state.maintenanceLogs,
      todayIso
    );

    const serviceRows = summarizeRuleServiceReminders({
      rules: state.componentRules,
      maintenanceLogs: state.maintenanceLogs,
      fuelLogs: state.fuelLogs,
      vehicle,
      runningOdo: telemetry.currentOdometer,
      initialOdo: Number(vehicle.initial_odometer_km ?? 0),
      todayIso
    });

    notifyDueReminders(
      buildReminderNotifications({
        oilReminder: resolveOilChangeReminder({
          vehicle,
          maintenanceLogs: state.maintenanceLogs,
          todayIso,
          intervalMonths: vehicle.oil_change_interval_months
        }),
        serviceRows,
        taxItems: summarizeTaxReminders(vehicle, todayIso, state.maintenanceLogs),
        vehicleName: vehicle.name
      }),
      { todayIso }
    );
  }

  void renderFuelConsumptionSection({
    vehicle,
    fuelLogs: state.fuelLogs
  });
}

async function syncVehicleTaxDatesFromLogs() {
  if (!state.isAdmin) return;
  const vehicle = getActiveVehicle();
  if (!vehicle) return;

  const taxItems = summarizeTaxReminders(vehicle, getLocalTodayIso(), state.maintenanceLogs);
  /** @type {Partial<import("../types.js").Vehicle>} */
  const updates = {};

  for (const item of taxItems) {
    if (!item.needsProfileSync) continue;
    if (item.kind === "tax" && vehicle.tax_due_date !== item.dueDate) {
      updates.tax_due_date = item.dueDate;
    }
    if (item.kind === "plate" && vehicle.plate_due_date !== item.dueDate) {
      updates.plate_due_date = item.dueDate;
    }
  }

  if (Object.keys(updates).length > 0) {
    try {
      const updated = await updateVehicle(vehicle.id, updates);
      state.vehicles = state.vehicles.map((v) => (v.id === vehicle.id ? { ...v, ...updated } : v));
    } catch {
      // Tetap lanjutkan render jika update latar belakang gagal
    }
  }
}

/**
 * @param {{ loggedAt?: string }} [meta]
 */
async function loadActiveVehicleData({ loggedAt } = {}) {
  if (!state.activeVehicleId) {
    state.fuelLogs = [];
    state.maintenanceLogs = [];
    state.selectedReportMonth = resolveDefaultReportMonth();
    nearbyStations?.reset();
    renderDashboard();
    renderMonthlyReport({
      vehicle: null,
      fuelLogs: state.fuelLogs,
      maintenanceLogs: state.maintenanceLogs,
      selectedMonth: state.selectedReportMonth
    });
    return;
  }

  saveActiveVehicleId(state.activeVehicleId);
  const [fuelLogs, maintenanceLogs] = await Promise.all([
    listFuelLogs(state.activeVehicleId),
    listMaintenanceLogs(state.activeVehicleId)
  ]);

  state.fuelLogs = fuelLogs;
  state.maintenanceLogs = maintenanceLogs;
  state.selectedReportMonth =
    loggedAt && /^\d{4}-\d{2}/.test(loggedAt)
      ? loggedAt.slice(0, 7)
      : resolveDefaultReportMonth(state.fuelLogs, state.maintenanceLogs);

  await syncVehicleTaxDatesFromLogs();
  renderDashboard();
  renderMonthlyReport({
    vehicle: getActiveVehicle(),
    fuelLogs: state.fuelLogs,
    maintenanceLogs: state.maintenanceLogs,
    selectedMonth: state.selectedReportMonth
  });
  nearbyStations?.render();
}

function renderOfflineBanner() {
  const banner = qs("#offline-banner");
  const text = qs("#offline-banner-text");
  if (!banner) return;

  const pending = queueSize();
  const offline = isOffline();

  if (!offline && pending === 0) {
    banner.classList.add("hidden");
    banner.classList.remove("flex");
    return;
  }

  banner.classList.remove("hidden");
  banner.classList.add("flex");

  if (text) {
    text.textContent = offline
      ? pending > 0
        ? `Mode offline: ${pending} catatan menunggu sinkronisasi.`
        : "Mode offline: catatan baru disimpan di perangkat."
      : `${pending} catatan offline menunggu sinkronisasi.`;
  }
}

/**
 * @param {{ silent?: boolean }} [options]
 */
async function syncOfflineQueue({ silent = false } = {}) {
  if (!queueSize()) {
    renderOfflineBanner();
    return;
  }

  if (isOffline()) {
    renderOfflineBanner();
    if (!silent) showToast("Masih offline. Catatan tetap tersimpan di perangkat.", "info");
    return;
  }

  const result = await flushQueue({ createFuelLog, createMaintenanceLog });
  renderOfflineBanner();

  if (result.synced > 0) {
    await loadActiveVehicleData();
    showToast(`${result.synced} catatan offline berhasil disinkronkan.`, "success");
  } else if (result.failed > 0 && !silent) {
    showToast(`Sinkronisasi gagal untuk ${result.failed} catatan. Coba lagi nanti.`, "error");
  }
}

function bindDashboardEvents() {
  bindModalDismissHandlers();

  renderOfflineBanner();
  subscribeQueue(() => renderOfflineBanner());
  qs("#btn-sync-offline")?.addEventListener("click", () => {
    void syncOfflineQueue();
  });
  window.addEventListener("online", () => {
    void syncOfflineQueue({ silent: true });
  });
  window.addEventListener("offline", () => renderOfflineBanner());

  qs("#btn-refresh-fuel-consumption")?.addEventListener("click", () => {
    void renderFuelConsumptionSection({
      vehicle: getActiveVehicle(),
      fuelLogs: state.fuelLogs,
      force: true
    });
  });

  qs("#service-reminders-list")?.addEventListener("click", (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (!target.closest("[data-log-oil-change]")) return;
    openMaintModalWithRule(resolveOilRuleId(state.componentRules));
  });

  const { openFuelModal, openMaintModalWithRule, openPayTaxModal } = registerDashboardModals({
    state,
    getActiveVehicle,
    ensureAdminOrToast,
    onVehicleCreated: async (created) => {
      state.vehicles.push(created);
      state.activeVehicleId = created.id;
      renderVehicleSelector();
      await loadActiveVehicleData();
    },
    onVehicleUpdated: () => {
      renderVehicleSelector();
      renderDashboard();
    },
    onDataChanged: async (meta) => {
      await loadActiveVehicleData({ loggedAt: meta?.loggedAt });
    }
  });

  registerMonthlyReportControls({
    getVehicle: getActiveVehicle,
    getFuelLogs: () => state.fuelLogs,
    getMaintenanceLogs: () => state.maintenanceLogs,
    getSelectedMonth: () => state.selectedReportMonth,
    onMonthChange: (monthKey) => {
      state.selectedReportMonth = monthKey;
      renderMonthlyReport({
        vehicle: getActiveVehicle(),
        fuelLogs: state.fuelLogs,
        maintenanceLogs: state.maintenanceLogs,
        selectedMonth: state.selectedReportMonth
      });
    }
  });

  nearbyStations = createNearbyStationsController({
    getFuelLogs: () => state.fuelLogs,
    isAdmin: () => state.isAdmin,
    onQuickFill: ({ stationName, fuelHint }) => openFuelModal({ stationName, fuelHint })
  });

  qs("#btn-signout")?.addEventListener("click", async () => {
    await signOut("./login.html");
  });

  qs("#vehicle-selector")?.addEventListener("change", async (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    state.activeVehicleId = select.value;
    state.selectedReportMonth = "";
    renderVehicleSelector();
    await loadActiveVehicleData();
  });

  qs("#add-vehicle-name")?.addEventListener("input", (event) => {
    const nameInput = /** @type {HTMLInputElement} */ (event.target);
    const typeSelect = /** @type {HTMLSelectElement | null} */ (qs("#add-vehicle-type"));
    if (typeSelect && nameInput.value.trim()) {
      typeSelect.value = inferMotorType(nameInput.value, "", "");
    }
  });

  qs("#fuel-brand")?.addEventListener("change", (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    const chosen = select.options[select.selectedIndex];
    const refPrice = Number(chosen?.dataset?.price || 0);
    const priceInput = /** @type {HTMLInputElement | null} */ (qs("#fuel-price"));
    if (priceInput && refPrice > 0) {
      priceInput.value = String(refPrice);
      updateFuelLitersPreview();
    }
  });

  qs("#fuel-total")?.addEventListener("input", updateFuelLitersPreview);
  qs("#fuel-price")?.addEventListener("input", updateFuelLitersPreview);

  document.querySelectorAll("[data-fuel-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const amount = btn.getAttribute("data-fuel-preset") || "";
      const totalInput = /** @type {HTMLInputElement | null} */ (qs("#fuel-total"));
      if (totalInput && amount) {
        totalInput.value = amount;
        updateFuelLitersPreview();
      }
    });
  });

  qs("#maint-category")?.addEventListener("change", (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    const chosen = select.options[select.selectedIndex];
    const ruleName = chosen?.dataset?.ruleName;
    const titleInput = /** @type {HTMLInputElement | null} */ (
      qs('#form-add-maint input[name="title"]')
    );
    if (titleInput && ruleName && !titleInput.value.trim()) {
      titleInput.value = ruleName;
    }
    updateMaintIntervalHint();
  });

  qs("#maint-odometer")?.addEventListener("input", updateMaintIntervalHint);
  qs("#maint-date")?.addEventListener("change", updateMaintIntervalHint);

  qs("#btn-apply-maint-interval")?.addEventListener("click", () => {
    const hintBox = /** @type {HTMLElement | null} */ (qs("#maint-interval-hint"));
    const nextDueInput = /** @type {HTMLInputElement | null} */ (qs("#maint-next-due"));
    const suggested = hintBox?.dataset?.suggestedKm;
    if (nextDueInput && suggested) {
      nextDueInput.value = suggested;
    }
  });

  qs("#service-reminders-list")?.addEventListener("click", (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    const btn = target.closest("[data-pay-tax]");
    if (!btn) return;
    const kind = btn.getAttribute("data-pay-tax") === "plate" ? "plate" : "tax";
    openPayTaxModal(kind);
  });

  qs("#pay-tax-record-expense")?.addEventListener("change", (event) => {
    const checkbox = /** @type {HTMLInputElement} */ (event.target);
    qs("#pay-tax-expense-fields")?.classList.toggle("hidden", !checkbox.checked);
  });

  nearbyStations.bind();
  bindReceiptScanner({ isAdmin: () => state.isAdmin });

  const notifyButton = qs("#btn-enable-notifications");
  if (notifyButton) {
    const syncNotifyLabel = () => {
      const permission = getNotificationPermission();
      notifyButton.textContent =
        permission === "granted"
          ? "Notifikasi Aktif"
          : permission === "denied"
            ? "Notifikasi Diblokir"
            : "Aktifkan Notifikasi";
    };

    syncNotifyLabel();
    notifyButton.addEventListener("click", async () => {
      const permission = await requestNotificationPermission();
      syncNotifyLabel();

      if (permission === "granted") {
        showToast("Notifikasi pengingat diaktifkan.", "success");
        renderDashboard();
      } else if (permission === "denied") {
        showToast("Notifikasi diblokir browser. Ubah izin situs untuk mengaktifkan.", "error");
      } else if (permission === "unsupported") {
        showToast("Browser ini tidak mendukung notifikasi.", "info");
      }
    });
  }
}

async function initDashboard() {
  const authError = consumeUrlAuthError();
  if (authError) {
    showToast(authError, "error");
  }

  try {
    const user = await requireAuth("./login.html");
    state.isAdmin = isAdminUser(user);

    renderUserRoleBadge(user.email || "", state.isAdmin);
    applyAdminAccessUI();
    bindDashboardEvents();

    const [vehicles, fuelPrices, componentRules] = await Promise.all([
      listVehicles(),
      listFuelPrices().catch(() => {
        showToast("Daftar harga BBM gagal dimuat. Harga diisi manual.", "info");
        return [];
      }),
      listVehicleComponentRules().catch(() => {
        showToast("Katalog komponen gagal dimuat. Pilihan kategori servis dibatasi.", "info");
        return [];
      })
    ]);
    state.vehicles = vehicles;
    state.fuelPrices = fuelPrices;
    state.componentRules = componentRules;

    state.activeVehicleId = resolveInitialVehicleId(state.vehicles);

    renderVehicleSelector();
    await loadActiveVehicleData();
    await syncOfflineQueue({ silent: true });
  } catch (err) {
    if (err instanceof Error && err.message === "AUTH_REDIRECT") return;
    showToast(err instanceof Error ? err.message : "Gagal memuat dashboard.", "error");
  }
}

document.addEventListener("DOMContentLoaded", initDashboard);
