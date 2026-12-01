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
  summarizeTaxReminders,
  summarizeVehicleTelemetry
} from "../utils/metrics.js";
import { registerDashboardModals, updateFuelLitersPreview } from "./dashboard/modals.js";
import {
  renderComponentBadgeFilter,
  renderComponentRulesSection,
  renderDashboardView,
  updateMaintIntervalHint
} from "./dashboard/renderers.js";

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
  /** @type {import("../types.js").FuelLog[]} */
  fuelLogs: [],
  /** @type {import("../types.js").MaintenanceLog[]} */
  maintenanceLogs: []
};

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
    qs(selector)?.classList.toggle("hidden", !state.isAdmin);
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

  populateVehicleSelect(select, state.vehicles, state.activeVehicleId);

  if (!state.vehicles.length) {
    emptyBanner?.classList.remove("hidden");
    dashboardMain?.classList.add("hidden");
    if (metaBadge) metaBadge.textContent = "0 Kendaraan";
    applyAdminAccessUI();
    return;
  }

  emptyBanner?.classList.add("hidden");
  dashboardMain?.classList.remove("hidden");

  const active = getActiveVehicle();
  if (metaBadge && active) {
    const typeLabel = getVehicleMotorType(active) === "bebek" ? "Bebek" : "Matic";
    metaBadge.textContent = `${typeLabel} • ${active.fuel_type || "Pertamax"} • Tangki ${formatLiters(
      active.tank_capacity_liters ?? 3.7
    )}`;
  }

  applyAdminAccessUI();
}

function renderDashboard() {
  const result = renderDashboardView({
    vehicle: getActiveVehicle(),
    fuelLogs: state.fuelLogs,
    maintenanceLogs: state.maintenanceLogs,
    componentRules: state.componentRules,
    isAdmin: state.isAdmin,
    selectedVehicleTypeFilter: state.selectedVehicleTypeFilter,
    selectedBadgeFilter: state.selectedBadgeFilter
  });
  state.selectedBadgeFilter = result.selectedBadgeFilter;
}

function refreshComponentRulesGrid() {
  const vehicle = getActiveVehicle();
  const telemetry = summarizeVehicleTelemetry(
    vehicle,
    state.fuelLogs,
    state.maintenanceLogs,
    getLocalTodayIso()
  );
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

/**
 * Persists reconciled tax_due_date / plate_due_date to the vehicle row
 * if a payment log was already recorded in maintenance_logs (Admin only).
 */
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
      state.vehicles = state.vehicles.map((v) =>
        v.id === vehicle.id ? { ...v, ...updated } : v
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? `Sinkronisasi tanggal pajak gagal: ${err.message}`
          : "Sinkronisasi tanggal pajak gagal.",
        "error"
      );
    }
  }
}

async function loadActiveVehicleData() {
  if (!state.activeVehicleId) {
    state.fuelLogs = [];
    state.maintenanceLogs = [];
    renderDashboard();
    return;
  }

  saveActiveVehicleId(state.activeVehicleId);
  const [fuelLogs, maintenanceLogs] = await Promise.all([
    listFuelLogs(state.activeVehicleId),
    listMaintenanceLogs(state.activeVehicleId)
  ]);

  state.fuelLogs = fuelLogs;
  state.maintenanceLogs = maintenanceLogs;
  await syncVehicleTaxDatesFromLogs();
  renderDashboard();
}

function resetComponentFilters() {
  state.selectedVehicleTypeFilter = "AUTO";
  state.selectedBadgeFilter = "ALL";
  setInputValue("#component-vehicle-type-filter", "AUTO");
}

function bindDashboardEvents() {
  bindModalDismissHandlers();

  const { openMaintModalWithRule, openPayTaxModal } = registerDashboardModals({
    state,
    getActiveVehicle,
    ensureAdminOrToast,
    onVehicleCreated: async (created) => {
      state.vehicles.push(created);
      state.activeVehicleId = created.id;
      resetComponentFilters();
      renderVehicleSelector();
      await loadActiveVehicleData();
    },
    onVehicleUpdated: () => {
      resetComponentFilters();
      renderVehicleSelector();
      renderDashboard();
    },
    onDataChanged: loadActiveVehicleData
  });

  qs("#btn-signout")?.addEventListener("click", async () => {
    await signOut("./login.html");
  });

  qs("#vehicle-selector")?.addEventListener("change", async (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    state.activeVehicleId = select.value;
    resetComponentFilters();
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
    const profileRules = filterRulesByVehicleType(
      state.componentRules,
      getActiveVehicle(),
      state.selectedVehicleTypeFilter
    );
    state.selectedBadgeFilter = renderComponentBadgeFilter(profileRules, "ALL");
    refreshComponentRulesGrid();
  });

  qs("#component-badge-filter")?.addEventListener("change", (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    state.selectedBadgeFilter = select.value || "ALL";
    refreshComponentRulesGrid();
  });

  qs("#component-rules-grid")?.addEventListener("click", (event) => {
    const btn = /** @type {HTMLElement} */ (event.target).closest("[data-log-rule-id]");
    if (!btn) return;
    openMaintModalWithRule(btn.getAttribute("data-log-rule-id") || "");
  });

  qs("#service-reminders-list")?.addEventListener("click", (event) => {
    const btn = /** @type {HTMLElement} */ (event.target).closest("[data-pay-tax]");
    if (!btn) return;
    openPayTaxModal(btn.getAttribute("data-pay-tax") === "plate" ? "plate" : "tax");
  });

  qs("#add-vehicle-name")?.addEventListener("input", (event) => {
    const nameInput = /** @type {HTMLInputElement} */ (event.target);
    if (nameInput.value.trim()) {
      setInputValue("#add-vehicle-type", inferMotorType(nameInput.value, "", ""));
    }
  });

  qs("#fuel-brand")?.addEventListener("change", (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    const chosen = select.options[select.selectedIndex];
    const refPrice = Number(chosen?.dataset?.price || 0);
    if (refPrice > 0) {
      setInputValue("#fuel-price", String(refPrice));
      updateFuelLitersPreview();
    }
  });

  qs("#fuel-total")?.addEventListener("input", updateFuelLitersPreview);
  qs("#fuel-price")?.addEventListener("input", updateFuelLitersPreview);

  document.querySelectorAll("[data-fuel-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const amount = btn.getAttribute("data-fuel-preset") || "";
      if (amount) {
        setInputValue("#fuel-total", amount);
        updateFuelLitersPreview();
      }
    });
  });

  qs("#maint-category")?.addEventListener("change", (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    const ruleName = select.options[select.selectedIndex]?.dataset?.ruleName;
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
    const suggested = /** @type {HTMLElement | null} */ (qs("#maint-interval-hint"))?.dataset
      ?.suggestedKm;
    if (suggested) {
      setInputValue("#maint-next-due", suggested);
    }
  });

  qs("#pay-tax-record-expense")?.addEventListener("change", (event) => {
    const checkbox = /** @type {HTMLInputElement} */ (event.target);
    qs("#pay-tax-expense-fields")?.classList.toggle("hidden", !checkbox.checked);
  });
}

async function initDashboard() {
  const authError = consumeUrlAuthError();
  if (authError) showToast(authError, "error");

  try {
    const user = await requireAuth("./login.html");
    state.isAdmin = isAdminUser(user);

    renderUserRoleBadge(user.email || "", state.isAdmin);
    applyAdminAccessUI();
    bindDashboardEvents();

    const [vehicles, fuelPrices, componentRules] = await Promise.all([
      listVehicles(),
      listFuelPrices().catch(() => []),
      listVehicleComponentRules().catch(() => [])
    ]);
    state.vehicles = vehicles;
    state.fuelPrices = fuelPrices;
    state.componentRules = componentRules;
    state.activeVehicleId = resolveInitialVehicleId(vehicles);

    renderVehicleSelector();
    await loadActiveVehicleData();
  } catch (err) {
    if (err instanceof Error && err.message === "AUTH_REDIRECT") return;
    showToast(err instanceof Error ? err.message : "Gagal memuat dashboard.", "error");
  }
}

document.addEventListener("DOMContentLoaded", initDashboard);
