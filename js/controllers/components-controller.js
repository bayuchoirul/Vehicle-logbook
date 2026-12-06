import { isAdminUser, requireAuth, signOut } from "../services/auth-service.js";
import {
  listFuelLogs,
  listMaintenanceLogs,
  listVehicleComponentRules,
  listVehicles
} from "../services/vehicle-service.js";
import {
  BADGE_LABELS_ID,
  filterRulesByVehicleType,
  getVehicleMotorType
} from "../utils/component-rules.js";
import { getLocalTodayIso } from "../utils/date.js";
import {
  escapeHtml,
  populateVehicleSelect,
  qs,
  renderUserRoleBadge,
  resolveInitialVehicleId,
  saveActiveVehicleId,
  showToast
} from "../utils/dom.js";
import { formatNumber, summarizeVehicleTelemetry } from "../utils/metrics.js";
import {
  countReminderStatuses,
  resolveRuleTypeLabel,
  summarizeRuleServiceReminders
} from "../utils/service-reminders.js";
import {
  buildRulesTableRows,
  renderOilReminderRow,
  renderReminderRow
} from "./components/rules-view.js";

const state = {
  isAdmin: false,
  /** @type {import("../types.js").Vehicle[]} */
  vehicles: [],
  activeVehicleId: "",
  /** @type {import("../types.js").VehicleComponentRule[]} */
  componentRules: [],
  /** @type {import("../types.js").FuelLog[]} */
  fuelLogs: [],
  /** @type {import("../types.js").MaintenanceLog[]} */
  maintenanceLogs: [],
  selectedBadgeFilter: "ALL"
};

function getActiveVehicle() {
  return state.vehicles.find((v) => v.id === state.activeVehicleId) || null;
}

function renderBadgeFilterOptions() {
  const select = /** @type {HTMLSelectElement | null} */ (qs("#components-badge-filter"));
  if (!select) return;

  const vehicle = getActiveVehicle();
  const profileRules = filterRulesByVehicleType(state.componentRules, vehicle, "AUTO");
  const badges = [...new Set(profileRules.map((rule) => rule.badge_label))];
  const nextFilter =
    state.selectedBadgeFilter !== "ALL" && !badges.includes(state.selectedBadgeFilter)
      ? "ALL"
      : state.selectedBadgeFilter;
  state.selectedBadgeFilter = nextFilter;

  select.innerHTML = [
    `<option value="ALL">Semua Grup (${profileRules.length})</option>`,
    ...badges.map((badge) => {
      const label = BADGE_LABELS_ID[badge] || badge;
      const selected = nextFilter === badge ? "selected" : "";
      return `<option value="${escapeHtml(badge)}" ${selected}>${escapeHtml(label)}</option>`;
    })
  ].join("");
}

function renderRulesTable() {
  const body = qs("#rules-table-body");
  const countBadge = qs("#rules-count");
  const subtitleEl = qs("#rules-subtitle");
  if (!body) return;

  const vehicle = getActiveVehicle();
  const profileRules = filterRulesByVehicleType(state.componentRules, vehicle, "AUTO");
  const filtered =
    state.selectedBadgeFilter === "ALL"
      ? profileRules
      : profileRules.filter((rule) => rule.badge_label === state.selectedBadgeFilter);

  if (countBadge) countBadge.textContent = `${filtered.length} aturan`;
  if (subtitleEl) {
    subtitleEl.innerHTML = `Jenis: <strong class="text-slate-700">${escapeHtml(
      resolveRuleTypeLabel(vehicle, "AUTO")
    )}</strong> • Sumber: tabel <code>vehicle_component_rules</code>`;
  }

  body.innerHTML = buildRulesTableRows(filtered);
}

function renderReminders() {
  const container = qs("#service-reminders-list");
  const countBadge = qs("#reminders-count");
  const subtitleEl = qs("#reminders-subtitle");
  if (!container) return;

  const vehicle = getActiveVehicle();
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
    initialOdo: Number(vehicle?.initial_odometer_km ?? 0),
    todayIso,
    filterMode: "AUTO"
  });

  const filtered =
    state.selectedBadgeFilter === "ALL"
      ? rows
      : rows.filter((row) => row.badgeLabel === state.selectedBadgeFilter);

  const counts = countReminderStatuses(rows);
  const setText = (selector, value) => {
    const el = qs(selector);
    if (el) el.textContent = String(value);
  };
  setText("#summary-overdue", counts.overdue);
  setText("#summary-due-soon", counts.dueSoon);
  setText("#summary-scheduled", counts.scheduled);
  setText("#summary-no-history", counts.noHistory);

  if (countBadge) countBadge.textContent = `${filtered.length} komponen`;
  if (subtitleEl) {
    subtitleEl.innerHTML = `Odometer: <strong class="text-slate-700 tabular-nums">${formatNumber(
      telemetry.currentOdometer,
      0
    )} km</strong> • ${escapeHtml(resolveRuleTypeLabel(vehicle, "AUTO"))} • Diurutkan dari yang paling mendesak`;
  }

  const oilHtml = renderOilReminderRow(vehicle, state.maintenanceLogs, todayIso);
  const rowsHtml = filtered.map(renderReminderRow).join("");

  if (!oilHtml && !rowsHtml) {
    container.innerHTML = `<p class="text-sm text-slate-500">Belum ada komponen untuk kendaraan ini.</p>`;
    return;
  }

  container.innerHTML = oilHtml + rowsHtml;
}

function renderPage() {
  const vehicle = getActiveVehicle();
  const select = /** @type {HTMLSelectElement | null} */ (qs("#components-vehicle-selector"));
  const emptyBanner = qs("#components-empty-banner");
  const main = qs("#components-main");
  const metaBadge = qs("#components-meta-badge");

  if (!state.vehicles.length) {
    populateVehicleSelect(select, [], "");
    emptyBanner?.classList.remove("hidden");
    main?.classList.add("hidden");
    if (metaBadge) metaBadge.textContent = "0 Kendaraan";
    return;
  }

  emptyBanner?.classList.add("hidden");
  main?.classList.remove("hidden");
  populateVehicleSelect(select, state.vehicles, state.activeVehicleId);

  if (metaBadge && vehicle) {
    const motorType = getVehicleMotorType(vehicle);
    metaBadge.textContent = `${motorType === "bebek" ? "Bebek" : "Matic"} • ${
      vehicle.plate_number || "Tanpa nomor polisi"
    }`;
  }

  renderBadgeFilterOptions();
  renderReminders();
  renderRulesTable();
}

async function loadActiveVehicleData() {
  if (!state.activeVehicleId) {
    state.fuelLogs = [];
    state.maintenanceLogs = [];
    renderPage();
    return;
  }

  saveActiveVehicleId(state.activeVehicleId);
  const [fuelResult, maintResult] = await Promise.allSettled([
    listFuelLogs(state.activeVehicleId),
    listMaintenanceLogs(state.activeVehicleId)
  ]);

  state.fuelLogs = fuelResult.status === "fulfilled" ? fuelResult.value : [];
  state.maintenanceLogs = maintResult.status === "fulfilled" ? maintResult.value : [];

  if (fuelResult.status === "rejected") {
    showToast("Gagal memuat log BBM. Pengingat berbasis KM mungkin tidak lengkap.", "info");
  }
  if (maintResult.status === "rejected") {
    showToast("Gagal memuat log servis. Pengingat tidak dapat dihitung.", "error");
  }

  renderPage();
}

function bindEvents() {
  qs("#btn-signout")?.addEventListener("click", async () => {
    await signOut("./login.html");
  });

  qs("#components-vehicle-selector")?.addEventListener("change", async (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    state.activeVehicleId = select.value;
    state.selectedBadgeFilter = "ALL";
    await loadActiveVehicleData();
  });

  qs("#components-badge-filter")?.addEventListener("change", (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    state.selectedBadgeFilter = select.value || "ALL";
    renderReminders();
    renderRulesTable();
  });
}

async function initComponentsPage() {
  try {
    const user = await requireAuth("./login.html");
    state.isAdmin = isAdminUser(user);
    renderUserRoleBadge(user.email || "", state.isAdmin);
    bindEvents();

    const [vehicles, componentRules] = await Promise.all([
      listVehicles(),
      listVehicleComponentRules().catch(() => {
        showToast("Katalog aturan komponen gagal dimuat.", "error");
        return [];
      })
    ]);

    state.vehicles = vehicles;
    state.componentRules = componentRules;
    state.activeVehicleId = resolveInitialVehicleId(state.vehicles);

    renderPage();
    await loadActiveVehicleData();
  } catch (err) {
    if (err instanceof Error && err.message === "AUTH_REDIRECT") return;
    showToast(err instanceof Error ? err.message : "Gagal memuat halaman komponen.", "error");
  }
}

document.addEventListener("DOMContentLoaded", initComponentsPage);
