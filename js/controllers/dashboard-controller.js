import { isAdminUser, requireAuth, signOut } from "../services/auth-service.js";
import {
  listFuelLogs,
  listFuelPrices,
  listMaintenanceLogs,
  listVehicleComponentRules,
  listVehicles,
  updateVehicle
} from "../services/vehicle-service.js";
import {
  filterRulesByVehicleType,
  getVehicleMotorType,
  inferMotorType
} from "../utils/component-rules.js";
import { getLocalTodayIso } from "../utils/date.js";
import {
  bindModalDismissHandlers,
  consumeUrlAuthError,
  populateVehicleSelect,
  qs,
  renderUserRoleBadge,
  resolveInitialVehicleId,
  saveActiveVehicleId,
  setInputValue,
  showToast
} from "../utils/dom.js";
import {
  formatLiters,
  resolveDefaultReportMonth,
  summarizeTaxReminders,
  summarizeVehicleTelemetry
} from "../utils/metrics.js";
import {
  renderComponentBadgeFilter,
  renderComponentRulesSection
} from "./dashboard/component-rules-view.js";
import { registerDashboardModals, updateFuelLitersPreview } from "./dashboard/modals.js";
import {
  registerMonthlyReportControls,
  renderMonthlyReport
} from "./dashboard/monthly-report.js";
import { createNearbyStationsController } from "./dashboard/nearby-stations.js";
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
  selectedVehicleTypeFilter: "AUTO",
  selectedBadgeFilter: "ALL",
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
    "#btn-open-maint-modal",
    "#component-vehicle-type-filter"
  ];

  for (const selector of adminControlSelectors) {
    const el = qs(selector);
    if (el) el.classList.toggle("hidden", !state.isAdmin);
  }

  const typeFilterEl = /** @type {HTMLSelectElement | null} */ (
    qs("#component-vehicle-type-filter")
  );
  if (typeFilterEl) {
    typeFilterEl.disabled = !state.isAdmin;
    if (!state.isAdmin) {
      typeFilterEl.value = "AUTO";
      state.selectedVehicleTypeFilter = "AUTO";
    }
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
  const { selectedBadgeFilter } = renderDashboardView({
    vehicle: getActiveVehicle(),
    fuelLogs: state.fuelLogs,
    maintenanceLogs: state.maintenanceLogs,
    componentRules: state.componentRules,
    isAdmin: state.isAdmin,
    selectedVehicleTypeFilter: state.selectedVehicleTypeFilter,
    selectedBadgeFilter: state.selectedBadgeFilter
  });

  state.selectedBadgeFilter = selectedBadgeFilter;
}

function renderComponentRules() {
  const vehicle = getActiveVehicle();
  const telemetry = summarizeVehicleTelemetry(
    vehicle,
    state.fuelLogs,
    state.maintenanceLogs,
    getLocalTodayIso()
  );
  const filterMode = state.isAdmin ? state.selectedVehicleTypeFilter : "AUTO";
  const profileRules = filterRulesByVehicleType(state.componentRules, vehicle, filterMode);

  state.selectedBadgeFilter = renderComponentBadgeFilter(profileRules, state.selectedBadgeFilter);

  renderComponentRulesSection({
    vehicle,
    fuelLogs: state.fuelLogs,
    maintenanceLogs: state.maintenanceLogs,
    componentRules: state.componentRules,
    currentOdometer: telemetry.currentOdometer,
    isAdmin: state.isAdmin,
    selectedVehicleTypeFilter: state.selectedVehicleTypeFilter,
    selectedBadgeFilter: state.selectedBadgeFilter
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

function bindDashboardEvents() {
  bindModalDismissHandlers();

  const { openFuelModal, openMaintModalWithRule, openPayTaxModal } = registerDashboardModals({
    state,
    getActiveVehicle,
    ensureAdminOrToast,
    onVehicleCreated: async (created) => {
      state.vehicles.push(created);
      state.activeVehicleId = created.id;
      state.selectedVehicleTypeFilter = "AUTO";
      state.selectedBadgeFilter = "ALL";
      setInputValue("#component-vehicle-type-filter", "AUTO");
      renderVehicleSelector();
      await loadActiveVehicleData();
    },
    onVehicleUpdated: () => {
      state.selectedVehicleTypeFilter = "AUTO";
      setInputValue("#component-vehicle-type-filter", "AUTO");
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
    state.selectedVehicleTypeFilter = "AUTO";
    state.selectedBadgeFilter = "ALL";
    state.selectedReportMonth = "";
    setInputValue("#component-vehicle-type-filter", "AUTO");
    renderVehicleSelector();
    await loadActiveVehicleData();
  });

  qs("#component-vehicle-type-filter")?.addEventListener("change", (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    if (!state.isAdmin) {
      select.value = "AUTO";
      state.selectedVehicleTypeFilter = "AUTO";
      return;
    }
    state.selectedVehicleTypeFilter = select.value || "AUTO";
    state.selectedBadgeFilter = "ALL";
    renderComponentRules();
  });

  qs("#component-badge-filter")?.addEventListener("change", (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    state.selectedBadgeFilter = select.value || "ALL";
    renderComponentRules();
  });

  qs("#component-rules-grid")?.addEventListener("click", (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    const btn = target.closest("[data-log-rule-id]");
    if (!btn) return;
    const ruleId = btn.getAttribute("data-log-rule-id") || "";
    openMaintModalWithRule(ruleId);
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
        showToast("Katalog komponen gagal dimuat. Matriks keausan dinonaktifkan.", "info");
        return [];
      })
    ]);
    state.vehicles = vehicles;
    state.fuelPrices = fuelPrices;
    state.componentRules = componentRules;

    state.activeVehicleId = resolveInitialVehicleId(state.vehicles);

    renderVehicleSelector();
    await loadActiveVehicleData();
  } catch (err) {
    if (err instanceof Error && err.message === "AUTH_REDIRECT") return;
    showToast(err instanceof Error ? err.message : "Gagal memuat dashboard.", "error");
  }
}

document.addEventListener("DOMContentLoaded", initDashboard);
