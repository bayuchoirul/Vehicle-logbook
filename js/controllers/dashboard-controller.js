import { isAdminUser, requireAuth, signOut } from "../services/auth-service.js";
import {
  deleteTrip,
  listFuelLogs,
  listFuelPrices,
  listMaintenanceLogs,
  listTrips,
  listVehicleComponentRules,
  listVehicles,
  updateVehicle
} from "../services/vehicle-service.js";
import { getVehicleMotorType, inferMotorType } from "../utils/component-rules.js";
import { ensureAdmin } from "../utils/admin-guard.js";
import { bindCollapsibleActionGuards, initCollapsibleSections } from "../utils/collapsible.js";
import { createVehiclePageState } from "../utils/page-state.js";
import { initThemeToggle } from "../utils/theme.js";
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
  summarizeTaxReminders
} from "../utils/metrics.js";
import { resolveOilRuleId } from "../utils/oil-reminder.js";
import { registerDashboardModals, updateFuelLitersPreview } from "./dashboard/modals.js";
import { renderFuelConsumptionSection } from "./dashboard/fuel-consumption.js";
import {
  registerMonthlyReportControls,
  renderMonthlyReport
} from "./dashboard/monthly-report.js";
import { createNearbyStationsController } from "./dashboard/nearby-stations.js";
import { bindNotificationButton } from "./dashboard/notifications.js";
import { createOfflineSyncController } from "./dashboard/offline-sync.js";
import { bindReceiptScanner } from "./dashboard/receipt-scan.js";
import { notifyDashboardReminders } from "./dashboard/reminder-notifications.js";
import {
  bindTripTabs,
  renderDashboardView,
  updateMaintIntervalHint
} from "./dashboard/renderers.js";

/**
 * Dashboard composition root: owns shared state, loads vehicle data and wires
 * the feature controllers that live in `./dashboard/`.
 *
 * @module controllers/dashboard-controller
 */

const state = {
  ...createVehiclePageState(),
  /** @type {import("../types.js").FuelPriceOption[]} */
  fuelPrices: [],
  /** @type {import("../types.js").Trip[]} */
  trips: [],
  selectedReportMonth: ""
};

/** @type {ReturnType<typeof createNearbyStationsController> | null} */
let nearbyStations = null;

/** @type {ReturnType<typeof registerDashboardModals> | null} */
let dashboardDialogs = null;

const offlineSync = createOfflineSyncController({
  onSynced: () => loadActiveVehicleData()
});

function getActiveVehicle() {
  return state.vehicles.find((v) => v.id === state.activeVehicleId) || null;
}

function ensureAdminOrToast() {
  return ensureAdmin(state.isAdmin, "Akses ditolak: hanya user Admin yang dapat mengubah data.");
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
    componentRules: state.componentRules,
    trips: state.trips
  });

  notifyDashboardReminders({
    vehicle,
    componentRules: state.componentRules,
    fuelLogs: state.fuelLogs,
    maintenanceLogs: state.maintenanceLogs,
    todayIso
  });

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
    state.trips = [];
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
  const [fuelLogs, maintenanceLogs, trips] = await Promise.all([
    listFuelLogs(state.activeVehicleId),
    listMaintenanceLogs(state.activeVehicleId),
    listTrips(state.activeVehicleId).catch(() => [])
  ]);

  state.fuelLogs = fuelLogs;
  state.maintenanceLogs = maintenanceLogs;
  state.trips = trips;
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

function bindDashboardEvents() {
  bindModalDismissHandlers();
  offlineSync.bind();

  const { openFuelModal, openMaintModalWithRule, openPayTaxModal, openTripModal } =
    registerDashboardModals({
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

  dashboardDialogs = { openFuelModal, openMaintModalWithRule, openPayTaxModal, openTripModal };

  qs("#btn-refresh-fuel-consumption")?.addEventListener("click", () => {
    void renderFuelConsumptionSection({
      vehicle: getActiveVehicle(),
      fuelLogs: state.fuelLogs,
      force: true
    });
  });

  qs("#service-reminders-list")?.addEventListener("click", (event) => {
    const target = /** @type {HTMLElement} */ (event.target);

    if (target.closest("[data-log-oil-change]")) {
      openMaintModalWithRule(resolveOilRuleId(state.componentRules));
      return;
    }

    const payButton = target.closest("[data-pay-tax]");
    if (payButton) {
      const kind = payButton.getAttribute("data-pay-tax") === "plate" ? "plate" : "tax";
      openPayTaxModal(kind);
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

  // Trip history: delete a recorded journey straight from the Riwayat tab.
  bindTripTabs();
  qs("#trip-history")?.addEventListener("click", (event) => {
    const target = /** @type {HTMLElement | null} */ (event.target);
    const button = target?.closest?.("[data-trip-delete]");
    if (!button) return;

    const tripId = button.getAttribute("data-trip-delete");
    if (!tripId) return;
    if (!ensureAdminOrToast()) return;
    if (!window.confirm("Hapus perjalanan ini? Tindakan tidak bisa dibatalkan.")) return;

    void (async () => {
      try {
        await deleteTrip(tripId);
        showToast("Perjalanan dihapus.", "success");
        await loadActiveVehicleData();
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Gagal menghapus perjalanan.", "error");
      }
    })();
  });

  qs("#btn-apply-maint-interval")?.addEventListener("click", () => {
    const hintBox = /** @type {HTMLElement | null} */ (qs("#maint-interval-hint"));
    const nextDueInput = /** @type {HTMLInputElement | null} */ (qs("#maint-next-due"));
    const suggested = hintBox?.dataset?.suggestedKm;
    if (nextDueInput && suggested) {
      nextDueInput.value = suggested;
    }
  });

  qs("#pay-tax-record-expense")?.addEventListener("change", (event) => {
    const checkbox = /** @type {HTMLInputElement} */ (event.target);
    qs("#pay-tax-expense-fields")?.classList.toggle("hidden", !checkbox.checked);
  });

  nearbyStations.bind();
  bindReceiptScanner({ isAdmin: () => state.isAdmin });
  bindNotificationButton({ onEnabled: renderDashboard });
}

/**
 * Opens a dialog requested by a deep link from the log calendar
 * (`?add=fuel|maint&date=YYYY-MM-DD&rule=<id>` or `?pay=tax|plate`).
 */
function applyUrlIntent() {
  const params = new URLSearchParams(window.location.search);
  const add = params.get("add");
  const pay = params.get("pay");
  if (!add && !pay) return;

  const date = params.get("date") || "";
  const rule = params.get("rule") || "";
  window.history.replaceState(null, "", window.location.pathname);

  if (!dashboardDialogs) return;

  if (add === "fuel") {
    dashboardDialogs.openFuelModal({ date });
    return;
  }

  if (add === "maint") {
    dashboardDialogs.openMaintModalWithRule(rule || undefined, { date });
    return;
  }

  if (pay === "tax" || pay === "plate") {
    dashboardDialogs.openPayTaxModal(pay);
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
    bindCollapsibleActionGuards();
    initCollapsibleSections();
    initThemeToggle({
      button: /** @type {HTMLElement | null} */ (qs("[data-theme-toggle]")),
      metaThemeColor: qs('meta[name="theme-color"]')
    });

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
    await offlineSync.sync({ silent: true });
    applyUrlIntent();
  } catch (err) {
    if (err instanceof Error && err.message === "AUTH_REDIRECT") return;
    showToast(err instanceof Error ? err.message : "Gagal memuat dashboard.", "error");
  }
}

document.addEventListener("DOMContentLoaded", initDashboard);
