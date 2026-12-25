import { isAdminUser, requireAuth, signOut } from "../services/auth-service.js";
import {
  loadActiveVehicleLogs,
  listVehicleComponentRules,
  listVehicles
} from "../services/vehicle-service.js";
import {
  BADGE_LABELS_ID,
  filterRulesByVehicleType
} from "../utils/component-rules.js";
import { getLocalTodayIso } from "../utils/date.js";
import { createVehiclePageState } from "../utils/page-state.js";
import { initLanguageToggle } from "../utils/i18n.js";
import { initThemeToggle } from "../utils/theme.js";
import {
  escapeHtml,
  populateVehicleSelect,
  qs,
  renderUserRoleBadge,
  resolveInitialVehicleId,
  saveActiveVehicleId,
  setHtml,
  setText,
  showToast
} from "../utils/dom.js";
import { formatNumber, summarizeVehicleTelemetry } from "../utils/metrics.js";
import {
  countReminderStatuses,
  resolveRuleTypeLabel,
  summarizeRuleServiceReminders
} from "../utils/service-reminders.js";
import {
  buildRuleGroupCards,
  computeHealthScore,
  renderHealthRing,
  renderOilReminderCard,
  renderReminderCard
} from "./components/rules-view.js";

const state = {
  ...createVehiclePageState(),
  selectedBadgeFilter: "ALL"
};

function getActiveVehicle() {
  return state.vehicles.find((v) => v.id === state.activeVehicleId) || null;
}

/**
 * Computes every derived value once per render so the DOM writers stay dumb.
 *
 * @returns {{
 *   vehicle: import("../types.js").Vehicle | null,
 *   profileRules: import("../types.js").VehicleComponentRule[],
 *   rows: import("../types.js").RuleServiceReminder[],
 *   filteredRows: import("../types.js").RuleServiceReminder[],
 *   filteredRules: import("../types.js").VehicleComponentRule[],
 *   counts: ReturnType<typeof countReminderStatuses>,
 *   healthScore: number,
 *   currentOdometer: number,
 *   typeLabel: string
 * }}
 */
function buildViewModel() {
  const vehicle = getActiveVehicle();
  const todayIso = getLocalTodayIso();
  const profileRules = filterRulesByVehicleType(state.componentRules, vehicle, "AUTO");

  const telemetry = summarizeVehicleTelemetry(
    vehicle,
    state.fuelLogs,
    state.maintenanceLogs,
    todayIso
  );

  const rows = summarizeRuleServiceReminders({
    rules: profileRules,
    maintenanceLogs: state.maintenanceLogs,
    fuelLogs: state.fuelLogs,
    vehicle,
    runningOdo: telemetry.currentOdometer,
    initialOdo: Number(vehicle?.initial_odometer_km ?? 0),
    todayIso,
    filterMode: "AUTO"
  });

  const badge = state.selectedBadgeFilter;
  const filteredRows = badge === "ALL" ? rows : rows.filter((row) => row.badgeLabel === badge);
  const filteredRules =
    badge === "ALL" ? profileRules : profileRules.filter((rule) => rule.badge_label === badge);

  return {
    vehicle,
    profileRules,
    rows,
    filteredRows,
    filteredRules,
    counts: countReminderStatuses(rows),
    healthScore: computeHealthScore(rows),
    currentOdometer: telemetry.currentOdometer,
    typeLabel: resolveRuleTypeLabel(vehicle, "AUTO")
  };
}

/**
 * @param {import("../types.js").VehicleComponentRule[]} profileRules
 */
function renderBadgeFilterOptions(profileRules) {
  const select = /** @type {HTMLSelectElement | null} */ (qs("#components-badge-filter"));
  if (!select) return;

  const badges = [...new Set(profileRules.map((rule) => rule.badge_label))];
  if (state.selectedBadgeFilter !== "ALL" && !badges.includes(state.selectedBadgeFilter)) {
    state.selectedBadgeFilter = "ALL";
  }

  select.innerHTML = [
    `<option value="ALL">Semua Grup (${profileRules.length})</option>`,
    ...badges.map((badge) => {
      const label = BADGE_LABELS_ID[badge] || badge;
      const selected = state.selectedBadgeFilter === badge ? "selected" : "";
      return `<option value="${escapeHtml(badge)}" ${selected}>${escapeHtml(label)}</option>`;
    })
  ].join("");
}

/**
 * @param {ReturnType<typeof buildViewModel>} model
 */
function renderHero(model) {
  const { vehicle, healthScore, currentOdometer, typeLabel, counts } = model;

  setText("#hero-vehicle-name", vehicle?.name || "—");
  setText("#hero-plate", vehicle?.plate_number || "Tanpa nomor polisi");
  setText("#hero-type", typeLabel);
  setText("#hero-odometer", `${formatNumber(currentOdometer, 0)} km`);

  setHtml("#hero-health-ring", renderHealthRing(healthScore));

  const label =
    healthScore >= 90
      ? "Sangat Baik"
      : healthScore >= 70
        ? "Cukup Baik"
        : healthScore >= 40
          ? "Perlu Perhatian"
          : "Kritis";
  setText("#hero-health-label", label);

  const attention = counts.overdue + counts.dueSoon;
  setText(
    "#hero-health-sub",
    attention === 0 ? "Semua komponen aman" : `${attention} komponen perlu perhatian`
  );
}

/**
 * @param {ReturnType<typeof buildViewModel>} model
 */
function renderSummary(model) {
  const { counts } = model;
  setText("#summary-overdue", String(counts.overdue));
  setText("#summary-due-soon", String(counts.dueSoon));
  setText("#summary-scheduled", String(counts.scheduled));
  setText("#summary-no-history", String(counts.noHistory));
}

/**
 * @param {ReturnType<typeof buildViewModel>} model
 */
function renderReminders(model) {
  const { vehicle, filteredRows, currentOdometer, typeLabel } = model;

  setText("#reminders-count", `${filteredRows.length} komponen`);
  setHtml(
    "#reminders-subtitle",
    `Odometer: <strong class="text-slate-700 tabular-nums dark:text-slate-200">${formatNumber(
      currentOdometer,
      0
    )} km</strong> • ${escapeHtml(typeLabel)} • Diurutkan dari yang paling mendesak`
  );

  const oilHtml = renderOilReminderCard(vehicle, state.maintenanceLogs);
  const rowsHtml = filteredRows.map(renderReminderCard).join("");

  setHtml(
    "#service-reminders-list",
    oilHtml + rowsHtml ||
      `<p class="text-sm text-slate-500 dark:text-slate-400">Belum ada komponen untuk kendaraan ini.</p>`
  );
}

/**
 * @param {ReturnType<typeof buildViewModel>} model
 */
function renderRules(model) {
  const { filteredRules, typeLabel } = model;

  setText("#rules-count", `${filteredRules.length} aturan`);
  setHtml(
    "#rules-subtitle",
    `Jenis: <strong class="text-slate-700 dark:text-slate-200">${escapeHtml(
      typeLabel
    )}</strong> • Sumber: tabel <code>vehicle_component_rules</code>`
  );
  setHtml("#rules-group-grid", buildRuleGroupCards(filteredRules, BADGE_LABELS_ID));
}

function renderPage() {
  const select = /** @type {HTMLSelectElement | null} */ (qs("#components-vehicle-selector"));
  const emptyBanner = qs("#components-empty-banner");
  const main = qs("#components-main");

  if (!state.vehicles.length) {
    populateVehicleSelect(select, [], "");
    emptyBanner?.classList.remove("hidden");
    main?.classList.add("hidden");
    return;
  }

  emptyBanner?.classList.add("hidden");
  main?.classList.remove("hidden");
  populateVehicleSelect(select, state.vehicles, state.activeVehicleId);

  const model = buildViewModel();
  renderBadgeFilterOptions(model.profileRules);
  renderHero(model);
  renderSummary(model);
  renderReminders(model);
  renderRules(model);
}

async function loadActiveVehicleData() {
  if (!state.activeVehicleId) {
    state.fuelLogs = [];
    state.maintenanceLogs = [];
    renderPage();
    return;
  }

  saveActiveVehicleId(state.activeVehicleId);
  const { fuelLogs, maintenanceLogs, fuelError, maintenanceError } =
    await loadActiveVehicleLogs(state.activeVehicleId);

  state.fuelLogs = fuelLogs;
  state.maintenanceLogs = maintenanceLogs;

  if (fuelError) {
    showToast("Gagal memuat log BBM. Pengingat berbasis KM mungkin tidak lengkap.", "info");
  }
  if (maintenanceError) {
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
    renderPage();
  });

  qs("#service-reminders-list")?.addEventListener("click", (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (!target.closest("[data-log-oil-change]")) return;
    window.location.href = "./index.html";
  });
}

async function initComponentsPage() {
  try {
    const user = await requireAuth("./login.html");
    state.isAdmin = isAdminUser(user);
    renderUserRoleBadge(user.email || "", state.isAdmin);
    bindEvents();
    initThemeToggle({
      button: /** @type {HTMLElement | null} */ (qs("[data-theme-toggle]")),
      metaThemeColor: qs('meta[name="theme-color"]')
    });
    initLanguageToggle({
      button: /** @type {HTMLElement | null} */ (qs("[data-lang-toggle]")),
      label: /** @type {HTMLElement | null} */ (qs("[data-lang-label]"))
    });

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
