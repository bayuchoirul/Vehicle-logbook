import { isAdminUser, requireAuth, signOut } from "../services/auth-service.js";
import { findNearbyStations } from "../services/nearby-station-service.js";
import {
  createFuelLog,
  createMaintenanceLog,
  createVehicle,
  listFuelLogs,
  listFuelPrices,
  listMaintenanceLogs,
  listVehicleComponentRules,
  listVehicles,
  updateVehicle
} from "../services/vehicle-service.js";
import {
  DEFAULT_SERVICE_INTERVALS_KM,
  MAINTENANCE_CATEGORIES,
  calculateLitersFromCost,
  calculateNextTaxDueDate,
  formatDateID,
  formatIDR,
  formatLiters,
  formatMonthlyReportText,
  formatNumber,
  summarizeFuelBrandBreakdown,
  summarizeMonthlyReport,
  summarizeMonthlySpend,
  summarizeServiceReminders,
  summarizeTaxReminders,
  summarizeVehicleTelemetry
} from "../utils/metrics.js";
import {
  buildGoogleMapsDirectionsUrl,
  summarizeFallbackStations
} from "../utils/station-finder.js";
import {
  bindModalDismissHandlers,
  closeModal,
  escapeHtml,
  openModal,
  qs,
  setButtonLoading,
  setModalError,
  showToast
} from "../utils/dom.js";

/**
 * @typedef {import("../types.js").VehicleComponentRule & {
 *   default_max_km?: number | null,
 *   default_max_months?: number | null,
 *   interval_months?: number | null,
 *   warn_threshold_pct?: number | null,
 *   crit_threshold_pct?: number | null
 * }} ComponentRuleRecord
 */

const STORAGE_VEHICLE_KEY = "vehicle_logbook_active_vehicle_id";
const IDLE_DAYS_NOTICE_THRESHOLD = 14;

const BADGE_LABELS_ID = {
  ENGINE: "Mesin (Engine)",
  CVT: "Transmisi CVT",
  DRIVETRAIN: "Penggerak & Rantai",
  CLUTCH: "Kopling",
  BRAKES: "Sistem Rem",
  TIRES: "Ban & Roda",
  SUSPENSION: "Suspensi",
  ELECTRICAL: "Kelistrikan",
  FUEL_SYSTEM: "Sistem Bahan Bakar",
  COOLING: "Pendingin / Radiator",
  BODY_CABLE: "Kabel & Bodi",
  IGNITION: "Pengapian",
  STEERING: "Kemudi / Komstir"
};

const VEHICLE_TYPE_BADGE = {
  matic: { label: "MATIC", cls: "bg-sky-100 text-sky-800" },
  bebek: { label: "BEBEK", cls: "bg-amber-100 text-amber-800" },
  all: { label: "UMUM", cls: "bg-slate-200/80 text-slate-700" }
};

const STATION_BRAND_BADGE = {
  Pertamina: "bg-rose-100 text-rose-800",
  Shell: "bg-amber-100 text-amber-800",
  BP: "bg-emerald-100 text-emerald-800",
  Vivo: "bg-sky-100 text-sky-800",
  Lainnya: "bg-slate-200/80 text-slate-700"
};

const MATIC_KEYWORDS = [
  "vario",
  "beat",
  "scoopy",
  "genio",
  "pcx",
  "adv",
  "stylo",
  "forza",
  "spacy",
  "mio",
  "nmax",
  "aerox",
  "lexi",
  "fazzio",
  "filano",
  "freego",
  "gear",
  "fino",
  "soul",
  "xeon",
  "xride",
  "nex",
  "address",
  "burgman",
  "avenis",
  "vespa",
  "matic",
  "skutik"
];

const BEBEK_KEYWORDS = [
  "supra",
  "revo",
  "blade",
  "kharisma",
  "karisma",
  "kirana",
  "astrea",
  "grand",
  "legenda",
  "sonic",
  "gtr",
  "jupiter",
  "vega",
  "mx",
  "force",
  "f1zr",
  "fiz",
  "crypton",
  "smash",
  "shogun",
  "satria",
  "arashi",
  "axelo",
  "bebek",
  "cub"
];

const state = {
  isAdmin: false,
  /** @type {import("../types.js").Vehicle[]} */
  vehicles: [],
  activeVehicleId: "",
  /** @type {import("../types.js").FuelPriceOption[]} */
  fuelPrices: [],
  /** @type {ComponentRuleRecord[]} */
  componentRules: [],
  selectedVehicleTypeFilter: "AUTO",
  selectedBadgeFilter: "ALL",
  selectedReportMonth: "",
  /** @type {import("../types.js").FuelLog[]} */
  fuelLogs: [],
  /** @type {import("../types.js").MaintenanceLog[]} */
  maintenanceLogs: [],
  nearbyStations: {
    loading: false,
    /** @type {"idle" | "live" | "fallback"} */
    mode: "idle",
    warningMessage: "",
    /** @type {import("../utils/station-finder.js").NearbyStation[]} */
    items: []
  }
};

function getActiveVehicle() {
  return state.vehicles.find((v) => v.id === state.activeVehicleId) || null;
}

/**
 * @param {string} [name]
 * @param {string | null} [brandModel]
 * @param {string | null} [explicitType]
 * @returns {"matic" | "bebek"}
 */
function inferMotorType(name, brandModel, explicitType) {
  const normalized = String(explicitType || "").trim().toLowerCase();
  if (normalized === "matic" || normalized === "bebek") {
    return normalized;
  }
  const text = `${name || ""} ${brandModel || ""}`.toLowerCase();
  if (BEBEK_KEYWORDS.some((kw) => new RegExp(`\\b${kw}\\b`, "i").test(text) || text.includes(kw))) {
    const hasExactBebek = BEBEK_KEYWORDS.some((kw) => text.includes(kw));
    if (hasExactBebek) return "bebek";
  }
  if (MATIC_KEYWORDS.some((kw) => text.includes(kw))) {
    return "matic";
  }
  return "matic";
}

/**
 * @param {import("../types.js").Vehicle | null} vehicle
 * @returns {"matic" | "bebek"}
 */
function getVehicleMotorType(vehicle) {
  if (!vehicle) return "matic";
  return inferMotorType(vehicle.name, vehicle.brand_model, vehicle.vehicle_type);
}

/**
 * @returns {ComponentRuleRecord[]}
 */
function getRulesForActiveVehicleType() {
  const mode = state.isAdmin ? state.selectedVehicleTypeFilter : "AUTO";
  if (mode === "ALL") return state.componentRules;

  const targetType = mode === "AUTO" ? getVehicleMotorType(getActiveVehicle()) : mode;
  if (targetType === "matic" || targetType === "bebek") {
    return state.componentRules.filter((r) => {
      const ruleType = String(r.vehicle_type || "all").trim().toLowerCase();
      return (
        ruleType === "all" ||
        ruleType === "umum" ||
        ruleType === "" ||
        ruleType === targetType
      );
    });
  }
  return state.componentRules;
}

function getTodayIsoDate() {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}

/**
 * @returns {string}
 */
function resolveDefaultReportMonth() {
  const currentMonth = getTodayIsoDate().slice(0, 7);
  const allMonths = [
    ...state.fuelLogs.map((f) => String(f.logged_at || "").slice(0, 7)),
    ...state.maintenanceLogs.map((m) => String(m.logged_at || "").slice(0, 7))
  ]
    .filter((m) => /^\d{4}-\d{2}$/.test(m))
    .sort((a, b) => b.localeCompare(a));

  if (allMonths.includes(currentMonth) || !allMonths.length) {
    return currentMonth;
  }
  return allMonths[0];
}

/**
 * @param {string} isoDate
 * @param {number} months
 * @returns {string}
 */
function addMonthsToIsoDate(isoDate, months) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || ""));
  if (!match) return getTodayIsoDate();

  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);

  const totalMonths = monthIndex + Math.round(months);
  const targetYear = year + Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const maxDaysInMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, maxDaysInMonth);

  const mm = String(targetMonth + 1).padStart(2, "0");
  const dd = String(clampedDay).padStart(2, "0");
  return `${targetYear}-${mm}-${dd}`;
}

/**
 * @param {string} fromIso
 * @param {string} toIso
 * @returns {number}
 */
function diffCalendarDays(fromIso, toIso) {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(fromIso || ""));
  const m2 = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(toIso || ""));
  if (!m1 || !m2) return 0;

  const utc1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const utc2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.round((utc2 - utc1) / 86400000);
}

/**
 * @param {number} totalDays
 * @returns {string}
 */
function formatDurationDaysID(totalDays) {
  const absDays = Math.max(0, Math.round(totalDays));
  if (absDays === 0) return "0 hari";

  const months = Math.floor(absDays / 30);
  const days = absDays % 30;

  if (months > 0 && days > 0) return `${months} bln ${days} hr`;
  if (months > 0) return `${months} bln`;
  return `${days} hari`;
}

/**
 * @param {import("../types.js").Vehicle | null} vehicle
 * @returns {string}
 */
function getFallbackBaselineDate(vehicle) {
  /** @type {string[]} */
  const candidates = [];

  if (vehicle?.created_at) {
    const createdIso = String(vehicle.created_at).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(createdIso)) {
      candidates.push(createdIso);
    }
  }

  for (const f of state.fuelLogs) {
    const d = String(f.logged_at || "").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) candidates.push(d);
  }

  for (const m of state.maintenanceLogs) {
    const d = String(m.logged_at || "").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) candidates.push(d);
  }

  if (!candidates.length) return getTodayIsoDate();
  candidates.sort((a, b) => a.localeCompare(b));
  return candidates[0];
}

/**
 * @param {number} wearPct
 * @param {number} warnPct
 * @param {number} critPct
 * @param {boolean} hasServiceHistory
 * @returns {{ barColor: string, textColor: string, level: "ok" | "warn" | "crit" }}
 */
function resolveWearSeverityStyles(wearPct, warnPct, critPct, hasServiceHistory) {
  if (wearPct >= 100 || wearPct >= critPct) {
    return {
      barColor: "bg-rose-500",
      textColor: "text-rose-700 font-semibold",
      level: "crit"
    };
  }
  if (wearPct >= warnPct) {
    return {
      barColor: "bg-amber-500",
      textColor: "text-amber-700 font-semibold",
      level: "warn"
    };
  }
  return {
    barColor: hasServiceHistory ? "bg-emerald-500" : "bg-sky-500",
    textColor: hasServiceHistory
      ? "text-emerald-700 font-semibold"
      : "text-sky-700 font-semibold",
    level: "ok"
  };
}

/**
 * @param {string} badgeLabel
 * @param {string} categoryName
 * @returns {string}
 */
function mapRuleToCategoryKey(badgeLabel, categoryName) {
  const badge = String(badgeLabel || "").toUpperCase();
  const name = String(categoryName || "").toLowerCase();

  if (name.includes("oli mesin") || name.includes("oli gardan")) return "oil_change";
  if (badge === "CVT" || badge === "DRIVETRAIN" || badge === "CLUTCH") return "cvt_belt";
  if (badge === "TIRES") return "tires";
  if (badge === "BRAKES") return "brakes";
  if (badge === "ELECTRICAL" || badge === "IGNITION") return "battery";
  if (badge === "ENGINE" || badge === "FUEL_SYSTEM" || badge === "COOLING") return "tune_up";
  return "other";
}

/**
 * @param {string} email
 */
function renderUserRoleHeader(email) {
  const emailEl = qs("#user-email");
  if (!emailEl) return;

  const badge = state.isAdmin
    ? `<span class="ml-1.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">Admin</span>`
    : `<span class="ml-1.5 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">Read-Only</span>`;

  emailEl.innerHTML = `${escapeHtml(email || "")}${badge}`;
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

/**
 * @param {string} [preferredName]
 * @returns {import("../types.js").FuelPriceOption | null}
 */
function resolveDefaultFuelOption(preferredName) {
  if (!state.fuelPrices.length) return null;
  const target = String(preferredName || "").trim().toLowerCase();
  if (target) {
    const exact = state.fuelPrices.find((p) => p.product_name.toLowerCase() === target);
    if (exact) return exact;
    const partial = state.fuelPrices.find((p) => p.product_name.toLowerCase().includes(target));
    if (partial) return partial;
    const byBrand = state.fuelPrices.find((p) => p.brand.toLowerCase().includes(target));
    if (byBrand) return byBrand;
  }
  return (
    state.fuelPrices.find((p) => p.product_name.toLowerCase() === "pertamax") ||
    state.fuelPrices[0]
  );
}

/**
 * @param {HTMLSelectElement | null} selectEl
 * @param {string} [selectedProductName]
 */
function renderFuelSelectOptions(selectEl, selectedProductName) {
  if (!selectEl) return;

  if (!state.fuelPrices.length) {
    selectEl.innerHTML = `<option value="Pertamax">Pertamax</option>`;
    return;
  }

  /** @type {Map<string, import("../types.js").FuelPriceOption[]>} */
  const grouped = new Map();
  for (const item of state.fuelPrices) {
    const list = grouped.get(item.brand) || [];
    list.push(item);
    grouped.set(item.brand, list);
  }

  const targetLower = String(selectedProductName || "").trim().toLowerCase();
  let hasSelection = false;

  const html = [...grouped.entries()]
    .map(([brand, items]) => {
      const optionsHtml = items
        .map((item) => {
          const isSelected = !hasSelection && item.product_name.toLowerCase() === targetLower;
          if (isSelected) hasSelection = true;
          const specTag = item.spec_label ? ` (${item.spec_label})` : "";
          return `<option value="${escapeHtml(item.product_name)}" data-price="${
            item.price_per_liter
          }" ${isSelected ? "selected" : ""}>${escapeHtml(item.product_name)}${specTag}</option>`;
        })
        .join("");
      return `<optgroup label="${escapeHtml(brand)}">${optionsHtml}</optgroup>`;
    })
    .join("");

  selectEl.innerHTML = html;
}

/**
 * @param {string} [preselectedRuleId]
 */
function renderMaintCategoryOptions(preselectedRuleId) {
  const select = /** @type {HTMLSelectElement | null} */ (qs("#maint-category"));
  if (!select) return;

  const applicableRules = getRulesForActiveVehicleType();

  if (!applicableRules.length) {
    select.innerHTML = Object.entries(MAINTENANCE_CATEGORIES)
      .map(([val, label]) => `<option value="${escapeHtml(val)}">${escapeHtml(label)}</option>`)
      .join("");
    return;
  }

  /** @type {Map<string, ComponentRuleRecord[]>} */
  const byBadge = new Map();
  for (const rule of applicableRules) {
    const list = byBadge.get(rule.badge_label) || [];
    list.push(rule);
    byBadge.set(rule.badge_label, list);
  }

  const groupsHtml = [...byBadge.entries()]
    .map(([badge, rules]) => {
      const groupLabel = BADGE_LABELS_ID[badge] || badge;
      const optionsHtml = rules
        .map((r) => {
          const catKey = mapRuleToCategoryKey(r.badge_label, r.category_name);
          const maxKm = Number(r.default_max_km ?? r.interval_km ?? 0);
          const interval = maxKm > 0 ? maxKm : DEFAULT_SERVICE_INTERVALS_KM[catKey] ?? "";
          const months = Number(r.default_max_months ?? r.interval_months ?? 0);
          const isSelected = preselectedRuleId && r.id === preselectedRuleId ? "selected" : "";
          return `<option value="${escapeHtml(catKey)}" data-rule-id="${escapeHtml(
            r.id
          )}" data-rule-name="${escapeHtml(r.category_name)}" data-interval="${escapeHtml(
            String(interval)
          )}" data-months="${escapeHtml(String(months || ""))}" ${isSelected}>${escapeHtml(
            r.category_name
          )}</option>`;
        })
        .join("");
      return `<optgroup label="${escapeHtml(groupLabel)}">${optionsHtml}</optgroup>`;
    })
    .join("");

  select.innerHTML = groupsHtml;
}

function updateFuelLitersPreview() {
  const totalInput = /** @type {HTMLInputElement | null} */ (qs("#fuel-total"));
  const priceInput = /** @type {HTMLInputElement | null} */ (qs("#fuel-price"));
  const previewEl = qs("#fuel-liters-preview");
  if (!previewEl) return;

  const totalCost = Number(String(totalInput?.value || "").replace(",", "."));
  const pricePerLiter = Number(String(priceInput?.value || "").replace(",", "."));
  const liters = calculateLitersFromCost(totalCost, pricePerLiter);

  if (liters > 0) {
    previewEl.textContent = formatLiters(liters);
    previewEl.classList.remove("text-slate-400");
    previewEl.classList.add("text-sky-700");
  } else {
    previewEl.textContent = "0,00 L";
    previewEl.classList.remove("text-sky-700");
    previewEl.classList.add("text-slate-400");
  }
}

function updateMaintIntervalHint() {
  const categorySelect = /** @type {HTMLSelectElement | null} */ (qs("#maint-category"));
  const odoInput = /** @type {HTMLInputElement | null} */ (qs("#maint-odometer"));
  const dateInput = /** @type {HTMLInputElement | null} */ (qs("#maint-date"));
  const hintBox = /** @type {HTMLElement | null} */ (qs("#maint-interval-hint"));
  const labelEl = qs("#maint-interval-label");
  if (!categorySelect || !hintBox || !labelEl) return;

  const chosenOption = categorySelect.options[categorySelect.selectedIndex];
  const ruleInterval = Number(chosenOption?.dataset?.interval || 0);
  const ruleMonths = Number(chosenOption?.dataset?.months || 0);
  const interval =
    ruleInterval > 0 ? ruleInterval : DEFAULT_SERVICE_INTERVALS_KM[categorySelect.value];
  const baseOdo = Number(String(odoInput?.value || "0").replace(",", "."));
  const baseDate = String(dateInput?.value || getTodayIsoDate());

  if ((!interval && !ruleMonths) || !Number.isFinite(baseOdo) || baseOdo < 0) {
    hintBox.classList.add("hidden");
    hintBox.classList.remove("flex");
    return;
  }

  /** @type {string[]} */
  const parts = [];
  if (interval > 0) {
    const targetKm = Math.round(baseOdo + interval);
    parts.push(`+${formatNumber(interval, 0)} km (Target: ${formatNumber(targetKm, 0)} km)`);
    hintBox.dataset.suggestedKm = String(targetKm);
  } else {
    delete hintBox.dataset.suggestedKm;
  }

  if (ruleMonths > 0) {
    const nextDate = addMonthsToIsoDate(baseDate, ruleMonths);
    parts.push(`${ruleMonths} bln (${formatDateID(nextDate)})`);
  }

  labelEl.textContent = `Saran: ${parts.join(" atau ")}`;
  hintBox.classList.remove("hidden");
  hintBox.classList.add("flex");
}

function renderVehicleSelector() {
  const select = /** @type {HTMLSelectElement | null} */ (qs("#vehicle-selector"));
  const emptyBanner = qs("#empty-vehicle-banner");
  const dashboardMain = qs("#dashboard-main");
  const metaBadge = qs("#vehicle-meta-badge");

  if (!select) return;

  if (!state.vehicles.length) {
    select.innerHTML = `<option value="">Belum ada kendaraan</option>`;
    emptyBanner?.classList.remove("hidden");
    dashboardMain?.classList.add("hidden");
    if (metaBadge) metaBadge.textContent = "0 Kendaraan";
    applyAdminAccessUI();
    return;
  }

  emptyBanner?.classList.add("hidden");
  dashboardMain?.classList.remove("hidden");

  select.innerHTML = state.vehicles
    .map((v) => {
      const label = v.plate_number ? `${v.name} (${v.plate_number})` : v.name;
      const selected = v.id === state.activeVehicleId ? "selected" : "";
      return `<option value="${escapeHtml(v.id)}" ${selected}>${escapeHtml(label)}</option>`;
    })
    .join("");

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
  const telemetry = summarizeVehicleTelemetry(
    vehicle,
    state.fuelLogs,
    state.maintenanceLogs,
    getTodayIsoDate()
  );

  const elOdo = qs("#kpi-odometer");
  const elDist = qs("#kpi-distance");
  const elAvgKmpl = qs("#kpi-avg-kmpl");
  const elLastKmpl = qs("#kpi-last-kmpl");
  const elTotalCost = qs("#kpi-total-cost");
  const elCostPerKm = qs("#kpi-cost-per-km");
  const elFuelCost = qs("#kpi-fuel-cost");
  const elMaintCost = qs("#kpi-maint-cost");

  if (elOdo) elOdo.textContent = `${formatNumber(telemetry.currentOdometer, 0)} km`;
  if (elDist) {
    /** @type {string[]} */
    const rhythmParts = [`Jarak tercatat: ${formatNumber(telemetry.trackedDistance, 0)} km`];
    if (telemetry.avgKmPerMonth !== null) {
      rhythmParts.push(`~${formatNumber(telemetry.avgKmPerMonth, 0)} km/bln`);
    }
    if (telemetry.avgKmPerFill !== null) {
      rhythmParts.push(`~${formatNumber(telemetry.avgKmPerFill, 0)} km/isi`);
    }

    const idleBadgeHtml =
      telemetry.daysSinceLastLog !== null && telemetry.daysSinceLastLog >= IDLE_DAYS_NOTICE_THRESHOLD
        ? ` <span class="mt-1 inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Diam ${formatNumber(
            telemetry.daysSinceLastLog,
            0
          )} hari</span>`
        : "";

    elDist.innerHTML = `<span class="tabular-nums">${escapeHtml(
      rhythmParts.join(" • ")
    )}</span>${idleBadgeHtml}`;
  }

  if (elAvgKmpl) {
    elAvgKmpl.textContent =
      telemetry.avgKmPerLiter !== null ? `${formatNumber(telemetry.avgKmPerLiter, 2)} km/L` : "— km/L";
  }
  if (elLastKmpl) {
    elLastKmpl.textContent =
      telemetry.lastKmPerLiter !== null
        ? `Terakhir: ${formatNumber(telemetry.lastKmPerLiter, 2)} km/L`
        : "Butuh min. 2x full tank";
  }

  if (elTotalCost) {
    const titleEl = elTotalCost.previousElementSibling;
    if (titleEl) titleEl.textContent = "Pengeluaran BBM";
    elTotalCost.textContent = formatIDR(telemetry.totalFuelCost);
  }
  if (elCostPerKm) {
    const fuelPerKmText =
      telemetry.fuelCostPerKm !== null ? `${formatIDR(telemetry.fuelCostPerKm)} / km` : "Rp — / km";
    elCostPerKm.textContent = `${formatLiters(telemetry.totalFuelLiters)} • ${fuelPerKmText}`;
  }

  if (elFuelCost) {
    const cardContainer = elFuelCost.closest(".rounded-2xl");
    const cardTitle = cardContainer?.querySelector("p:first-child");
    if (cardTitle) cardTitle.textContent = "Pengeluaran Servis";

    const row1 = elFuelCost.parentElement;
    if (row1) {
      row1.innerHTML = `<strong id="kpi-fuel-cost" class="text-xl font-bold text-amber-600 tabular-nums break-words sm:text-2xl">${escapeHtml(
        formatIDR(telemetry.totalMaintenanceCost)
      )}</strong>`;
    }
  }
  if (elMaintCost) {
    const row2 = elMaintCost.parentElement;
    if (row2) {
      const maintPerKmText =
        telemetry.maintCostPerKm !== null
          ? `${formatIDR(telemetry.maintCostPerKm)} / km`
          : "Rp — / km";
      const totalPerKmText =
        telemetry.totalCostPerKm !== null
          ? ` (${formatIDR(telemetry.totalCostPerKm)} / km)`
          : "";
      row2.innerHTML = `<span class="tabular-nums">${escapeHtml(
        maintPerKmText
      )} • Total: <strong id="kpi-maint-cost" class="text-slate-900 tabular-nums">${escapeHtml(
        formatIDR(telemetry.totalSpend)
      )}</strong>${escapeHtml(totalPerKmText)}</span>`;
    }
  }

  renderServiceReminders(
    summarizeServiceReminders(state.maintenanceLogs, telemetry.currentOdometer)
  );
  renderMonthlyChart(summarizeMonthlySpend(state.fuelLogs, state.maintenanceLogs, 6));
  renderMonthlyReport();
  renderEfficiencyTrend(vehicle, telemetry);
  renderOperationalCostBreakdown(telemetry);
  renderNearbyStationsCard();
  renderFuelBrandBreakdown();
  renderRecentActivity();
  renderComponentBadgeFilter();
  renderComponentRulesSection(telemetry.currentOdometer);
}

/**
 * Ensures the 1-Month Fuel & Service Report card exists and binds its controls once.
 *
 * @returns {HTMLElement | null}
 */
function ensureMonthlyReportBody() {
  let bodyEl = /** @type {HTMLElement | null} */ (qs("#monthly-report-body"));
  if (bodyEl) return bodyEl;

  const chartList = qs("#monthly-spend-chart");
  const anchorCard = chartList?.closest(".rounded-2xl");
  if (!anchorCard || !anchorCard.parentElement) return null;

  const section = document.createElement("section");
  section.id = "monthly-report-card";
  section.className = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
  section.innerHTML = `
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 class="text-base font-bold text-slate-900">Laporan BBM &amp; Servis (1 Bulan)</h2>
        <p class="text-xs text-slate-500">Ringkasan pemakaian bensin, perawatan, dan jarak tempuh per bulan</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <input
          id="report-month-picker"
          type="month"
          aria-label="Pilih bulan laporan"
          class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 focus:border-sky-500 focus:bg-white focus:outline-none"
        />
        <button
          id="btn-copy-monthly-report"
          type="button"
          class="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
        >
          Salin Laporan
        </button>
        <button
          id="btn-export-monthly-csv"
          type="button"
          class="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 transition"
        >
          Unduh CSV
        </button>
      </div>
    </div>
    <div id="monthly-report-body" class="mt-4 space-y-4"></div>
  `;

  anchorCard.parentElement.insertBefore(section, anchorCard.nextSibling);

  const picker = /** @type {HTMLInputElement | null} */ (qs("#report-month-picker"));
  picker?.addEventListener("change", () => {
    if (picker.value) {
      state.selectedReportMonth = picker.value;
      renderMonthlyReport();
    }
  });

  qs("#btn-copy-monthly-report")?.addEventListener("click", async () => {
    const vehicle = getActiveVehicle();
    const report = summarizeMonthlyReport(
      vehicle,
      state.fuelLogs,
      state.maintenanceLogs,
      state.selectedReportMonth || resolveDefaultReportMonth()
    );
    const text = formatMonthlyReportText(vehicle, report);
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Laporan ${report.monthLabel} disalin ke clipboard.`, "success");
    } catch {
      showToast("Gagal menyalin otomatis. Izinkan akses clipboard browser.", "error");
    }
  });

  qs("#btn-export-monthly-csv")?.addEventListener("click", () => {
    const vehicle = getActiveVehicle();
    const report = summarizeMonthlyReport(
      vehicle,
      state.fuelLogs,
      state.maintenanceLogs,
      state.selectedReportMonth || resolveDefaultReportMonth()
    );
    exportMonthlyReportCsv(vehicle, report);
  });

  bodyEl = /** @type {HTMLElement | null} */ (qs("#monthly-report-body"));
  return bodyEl;
}

/**
 * @param {import("../types.js").Vehicle | null} vehicle
 * @param {import("../types.js").MonthlyReportSummary} report
 */
function exportMonthlyReportCsv(vehicle, report) {
  const escCsv = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;

  const rows = [
    ["Tanggal", "Jenis", "Odometer (km)", "Deskripsi / Produk", "Volume (L)", "Lokasi / Bengkel", "Biaya (Rp)"],
    ...report.fuel.logs.map((f) => [
      f.logged_at,
      "BBM",
      f.odometer_km,
      f.fuel_brand || "BBM",
      Number(f.liters || 0).toFixed(2),
      f.station_name || "",
      Math.round(Number(f.total_cost) || 0)
    ]),
    ...report.maintenance.logs.map((m) => [
      m.logged_at,
      "Servis",
      m.odometer_km,
      m.title,
      "",
      m.workshop_name || "",
      Math.round(Number(m.total_cost) || 0)
    ]),
    [],
    ["Ringkasan Bulan", report.monthLabel, `Jarak: ${report.distanceKm} km`, `BBM: ${report.fuel.totalCost}`, `Servis: ${report.maintenance.totalCost}`, "Total", Math.round(report.totalCost)]
  ];

  const csvContent = "\uFEFF" + rows.map((r) => r.map(escCsv).join(",")).join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const slug = String(vehicle?.name || "kendaraan")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");

  const link = document.createElement("a");
  link.href = url;
  link.download = `laporan-${slug}-${report.monthKey}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast(`CSV laporan ${report.monthLabel} diunduh.`, "success");
}

function renderMonthlyReport() {
  const bodyEl = ensureMonthlyReportBody();
  if (!bodyEl) return;

  if (!state.selectedReportMonth) {
    state.selectedReportMonth = resolveDefaultReportMonth();
  }

  const picker = /** @type {HTMLInputElement | null} */ (qs("#report-month-picker"));
  if (picker && picker.value !== state.selectedReportMonth) {
    picker.value = state.selectedReportMonth;
  }

  const vehicle = getActiveVehicle();
  const report = summarizeMonthlyReport(
    vehicle,
    state.fuelLogs,
    state.maintenanceLogs,
    state.selectedReportMonth
  );

  const odoText =
    report.startOdometer !== null && report.endOdometer !== null
      ? `${formatNumber(report.startOdometer, 0)} → ${formatNumber(report.endOdometer, 0)} km`
      : "Belum ada log bulan ini";

  const fuelAvgKmplText =
    report.fuel.avgKmPerLiter !== null
      ? `${formatNumber(report.fuel.avgKmPerLiter, 2)} km/L`
      : "— km/L";
  const fuelPerKmText =
    report.fuel.costPerKm !== null ? `${formatIDR(report.fuel.costPerKm)}/km` : "—/km";
  const maintPerKmText =
    report.maintenance.costPerKm !== null
      ? `${formatIDR(report.maintenance.costPerKm)}/km`
      : "—/km";
  const totalPerKmText =
    report.totalCostPerKm !== null ? `${formatIDR(report.totalCostPerKm)}/km` : "—/km";

  const fuelListHtml = report.fuel.logs.length
    ? report.fuel.logs
        .map(
          (f) => `
          <div class="flex items-center justify-between gap-2 py-2 text-xs">
            <div class="min-w-0 flex-1">
              <p class="font-semibold text-slate-800 truncate">${escapeHtml(
                f.fuel_brand || "BBM"
              )} • ${formatLiters(f.liters)}</p>
              <p class="text-slate-500 tabular-nums">${escapeHtml(
                formatDateID(f.logged_at)
              )} • ${formatNumber(f.odometer_km, 0)} km${
                f.station_name ? ` • ${escapeHtml(f.station_name)}` : ""
              }</p>
            </div>
            <span class="shrink-0 font-bold text-slate-900 tabular-nums">${escapeHtml(
              formatIDR(f.total_cost)
            )}</span>
          </div>
        `
        )
        .join("")
    : `<p class="py-2 text-xs text-slate-500">Tidak ada pengisian BBM pada ${escapeHtml(
        report.monthLabel
      )}.</p>`;

  const maintListHtml = report.maintenance.logs.length
    ? report.maintenance.logs
        .map(
          (m) => `
          <div class="flex items-center justify-between gap-2 py-2 text-xs">
            <div class="min-w-0 flex-1">
              <p class="font-semibold text-slate-800 truncate">${escapeHtml(m.title)}</p>
              <p class="text-slate-500 tabular-nums">${escapeHtml(
                formatDateID(m.logged_at)
              )} • ${formatNumber(m.odometer_km, 0)} km${
                m.workshop_name ? ` • ${escapeHtml(m.workshop_name)}` : ""
              }</p>
            </div>
            <span class="shrink-0 font-bold text-slate-900 tabular-nums">${escapeHtml(
              formatIDR(m.total_cost)
            )}</span>
          </div>
        `
        )
        .join("")
    : `<p class="py-2 text-xs text-slate-500">Tidak ada catatan servis pada ${escapeHtml(
        report.monthLabel
      )}.</p>`;

  bodyEl.innerHTML = `
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <p class="text-xs font-medium text-slate-500">Jarak Tempuh (${escapeHtml(report.monthLabel)})</p>
        <p class="mt-1 text-base font-bold text-slate-900 tabular-nums">${formatNumber(
          report.distanceKm,
          0
        )} km</p>
        <p class="mt-0.5 text-[11px] text-slate-500 tabular-nums">${escapeHtml(odoText)}</p>
      </div>
      <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <p class="text-xs font-medium text-slate-500">Penggunaan BBM (${report.fuel.fillCount}x)</p>
        <p class="mt-1 text-base font-bold text-sky-700 tabular-nums">${escapeHtml(
          formatIDR(report.fuel.totalCost)
        )}</p>
        <p class="mt-0.5 text-[11px] text-slate-500 tabular-nums">${formatLiters(
          report.fuel.totalLiters
        )} • ${escapeHtml(fuelAvgKmplText)} • ${escapeHtml(fuelPerKmText)}</p>
      </div>
      <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <p class="text-xs font-medium text-slate-500">Biaya Servis (${report.maintenance.serviceCount}x)</p>
        <p class="mt-1 text-base font-bold text-amber-700 tabular-nums">${escapeHtml(
          formatIDR(report.maintenance.totalCost)
        )}</p>
        <p class="mt-0.5 text-[11px] text-slate-500 tabular-nums">${escapeHtml(maintPerKmText)}</p>
      </div>
      <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <p class="text-xs font-medium text-slate-500">Total Biaya Bulan Ini</p>
        <p class="mt-1 text-base font-bold text-slate-900 tabular-nums">${escapeHtml(
          formatIDR(report.totalCost)
        )}</p>
        <p class="mt-0.5 text-[11px] text-slate-500 tabular-nums">Biaya jalan: ${escapeHtml(
          totalPerKmText
        )}</p>
      </div>
    </div>

    <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div class="rounded-xl border border-slate-200 p-3.5">
        <div class="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 class="text-xs font-bold uppercase tracking-wide text-sky-700">Rincian Pengisian BBM</h3>
          <span class="text-xs font-semibold text-slate-600 tabular-nums">${formatLiters(
            report.fuel.totalLiters
          )}</span>
        </div>
        <div class="divide-y divide-slate-100">${fuelListHtml}</div>
      </div>

      <div class="rounded-xl border border-slate-200 p-3.5">
        <div class="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 class="text-xs font-bold uppercase tracking-wide text-amber-700">Rincian Servis &amp; Perawatan</h3>
          <span class="text-xs font-semibold text-slate-600 tabular-nums">${
            report.maintenance.serviceCount
          } item</span>
        </div>
        <div class="divide-y divide-slate-100">${maintListHtml}</div>
      </div>
    </div>
  `;
}

/**
 * Ensures the Nearby SPBU card exists and binds GPS search + quick fill handlers once.
 *
 * @returns {HTMLElement | null}
 */
function ensureNearbyStationsBody() {
  let bodyEl = /** @type {HTMLElement | null} */ (qs("#nearby-stations-body"));
  if (bodyEl) return bodyEl;

  const fuelBrandList = qs("#fuel-brand-breakdown");
  const anchorCard = fuelBrandList?.closest(".rounded-2xl");
  if (!anchorCard || !anchorCard.parentElement) return null;

  const section = document.createElement("section");
  section.id = "nearby-stations-card";
  section.className = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
  section.innerHTML = `
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 class="text-base font-bold text-slate-900">SPBU Terdekat dari Lokasi Anda</h2>
        <p id="nearby-stations-subtitle" class="text-xs text-slate-500">Deteksi SPBU dalam radius 3 km via GPS atau pilih dari riwayat</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <a
          href="${escapeHtml(buildGoogleMapsDirectionsUrl({ name: "" }))}"
          target="_blank"
          rel="noopener noreferrer"
          class="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
        >
          Buka Google Maps
        </a>
        <button
          id="btn-find-nearby-stations"
          type="button"
          class="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 transition"
        >
          Cari SPBU Terdekat
        </button>
      </div>
    </div>
    <div id="nearby-stations-body" class="mt-4 space-y-2.5"></div>
  `;

  anchorCard.parentElement.insertBefore(section, anchorCard);

  qs("#btn-find-nearby-stations")?.addEventListener("click", async () => {
    await triggerNearbyStationsLookup();
  });

  qs("#nearby-stations-body")?.addEventListener("click", (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    const btn = target.closest("[data-quick-fill-station]");
    if (!btn) return;
    const stationName = btn.getAttribute("data-quick-fill-station") || "";
    const brandHint = btn.getAttribute("data-quick-fill-brand") || "";
    openFuelModalWithPrefill(stationName, brandHint);
  });

  bodyEl = /** @type {HTMLElement | null} */ (qs("#nearby-stations-body"));
  return bodyEl;
}

async function triggerNearbyStationsLookup() {
  if (state.nearbyStations.loading) return;

  const btn = /** @type {HTMLButtonElement | null} */ (qs("#btn-find-nearby-stations"));
  state.nearbyStations.loading = true;
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Mencari GPS...";
  }
  renderNearbyStationsCard();

  try {
    const result = await findNearbyStations({
      fuelLogs: state.fuelLogs,
      radiusMeters: 3000,
      limit: 5
    });

    state.nearbyStations.mode = result.source;
    state.nearbyStations.items = result.stations;
    state.nearbyStations.warningMessage = result.warningMessage;

    if (result.source === "live") {
      showToast(`Ditemukan ${result.stations.length} SPBU terdekat.`, "success");
    } else if (result.warningMessage) {
      showToast(result.warningMessage, "info");
    }
  } finally {
    state.nearbyStations.loading = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Perbarui Lokasi";
    }
    renderNearbyStationsCard();
  }
}

function renderNearbyStationsCard() {
  const bodyEl = ensureNearbyStationsBody();
  if (!bodyEl) return;

  const subtitleEl = qs("#nearby-stations-subtitle");
  const { loading, mode, warningMessage } = state.nearbyStations;

  const stations =
    mode === "idle"
      ? summarizeFallbackStations(state.fuelLogs, 5)
      : state.nearbyStations.items;

  if (subtitleEl) {
    if (loading) {
      subtitleEl.textContent = "Mengambil koordinat GPS & mencari SPBU radius 3 km...";
    } else if (mode === "live") {
      subtitleEl.textContent = `Menampilkan ${stations.length} SPBU terdekat dalam radius 3 km dari posisi GPS Anda`;
    } else if (mode === "fallback") {
      subtitleEl.textContent = "Menampilkan riwayat SPBU lokal dari catatan pengisian Anda";
    } else {
      subtitleEl.textContent = "Klik 'Cari SPBU Terdekat' untuk deteksi GPS radius 3 km";
    }
  }

  if (loading) {
    bodyEl.innerHTML = `
      <div class="rounded-xl border border-sky-100 bg-sky-50/70 px-4 py-3 text-xs font-medium text-sky-800">
        Sedang mendeteksi lokasi GPS dan mencari SPBU di sekitar Anda...
      </div>
    `;
    return;
  }

  const warningHtml = warningMessage
    ? `<div class="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-800">${escapeHtml(
        warningMessage
      )}</div>`
    : "";

  if (!stations.length) {
    bodyEl.innerHTML = `${warningHtml}<p class="text-sm text-slate-500">Belum ada daftar SPBU. Klik <strong>Cari SPBU Terdekat</strong> untuk mencari menggunakan GPS perangkat Anda.</p>`;
    return;
  }

  const listHtml = stations
    .map((station) => {
      const badgeCls = STATION_BRAND_BADGE[station.brand] || STATION_BRAND_BADGE.Lainnya;
      const distBadgeCls =
        station.source === "live"
          ? "bg-emerald-100 text-emerald-800"
          : "bg-slate-200/80 text-slate-700";

      const metaSub =
        station.source === "live"
          ? "OpenStreetMap • Klik Rute untuk navigasi"
          : station.lastFuelProduct
            ? `Produk terakhir: ${station.lastFuelProduct}`
            : "Riwayat pengisian kendaraan ini";

      const quickFillBtn = state.isAdmin
        ? `<button
            type="button"
            data-quick-fill-station="${escapeHtml(station.name)}"
            data-quick-fill-brand="${escapeHtml(
              station.lastFuelProduct || (station.brand !== "Lainnya" ? station.brand : "")
            )}"
            class="shrink-0 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-700 transition"
          >
            + Isi di Sini
          </button>`
        : "";

      return `
        <div class="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="rounded-md px-2 py-0.5 text-[10px] font-bold ${badgeCls}">${escapeHtml(
        station.brand
      )}</span>
              <p class="text-sm font-semibold text-slate-900 break-words">${escapeHtml(
                station.name
              )}</p>
              ${
                station.distanceLabel
                  ? `<span class="rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${distBadgeCls}">${escapeHtml(
                      station.distanceLabel
                    )}</span>`
                  : ""
              }
            </div>
            <p class="mt-0.5 text-xs text-slate-500">${escapeHtml(metaSub)}</p>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            <a
              href="${escapeHtml(station.mapsUrl)}"
              target="_blank"
              rel="noopener noreferrer"
              class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
            >
              Rute
            </a>
            ${quickFillBtn}
          </div>
        </div>
      `;
    })
    .join("");

  bodyEl.innerHTML = warningHtml + listHtml;
}

/**
 * @param {import("../types.js").VehicleTelemetrySummary} telemetry
 */
function renderOperationalCostBreakdown(telemetry) {
  let container = qs("#operational-cost-breakdown");

  if (!container) {
    const fuelBrandList = qs("#fuel-brand-breakdown");
    const anchorCard = fuelBrandList?.closest(".rounded-2xl");
    if (!anchorCard || !anchorCard.parentElement) return;

    const section = document.createElement("section");
    section.id = "operational-cost-card";
    section.className = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
    section.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-base font-bold text-slate-900">Rincian Biaya Operasional (Rp/km)</h2>
          <p class="text-xs text-slate-500">Perbandingan biaya jalan BBM vs perawatan per kilometer</p>
        </div>
        <span id="operational-cost-rhythm-badge" class="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 tabular-nums"></span>
      </div>
      <div id="operational-cost-breakdown" class="mt-4 space-y-4"></div>
    `;
    anchorCard.parentElement.insertBefore(section, anchorCard);
    container = qs("#operational-cost-breakdown");
  }

  if (!container) return;

  const rhythmBadge = qs("#operational-cost-rhythm-badge");
  if (rhythmBadge) {
    /** @type {string[]} */
    const badges = [];
    if (telemetry.avgKmPerMonth !== null) {
      badges.push(`~${formatNumber(telemetry.avgKmPerMonth, 0)} km/bln`);
    }
    if (telemetry.avgKmPerFill !== null) {
      badges.push(`~${formatNumber(telemetry.avgKmPerFill, 0)} km/isi`);
    }
    rhythmBadge.textContent = badges.length ? badges.join(" • ") : "Menunggu data jarak";
  }

  const hasSpend = telemetry.totalSpend > 0;
  const fuelPctRounded = Math.round(telemetry.fuelSharePct);
  const maintPctRounded = hasSpend ? Math.max(0, 100 - fuelPctRounded) : 0;

  const fuelPerKmDisplay =
    telemetry.fuelCostPerKm !== null ? `${formatIDR(telemetry.fuelCostPerKm)} / km` : "—";
  const maintPerKmDisplay =
    telemetry.maintCostPerKm !== null ? `${formatIDR(telemetry.maintCostPerKm)} / km` : "—";
  const totalPerKmDisplay =
    telemetry.totalCostPerKm !== null ? `${formatIDR(telemetry.totalCostPerKm)} / km` : "—";

  const barHtml = hasSpend
    ? `
      <div class="space-y-1.5">
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
          <span class="text-sky-700 tabular-nums">BBM ${fuelPctRounded}% (${escapeHtml(
            formatIDR(telemetry.totalFuelCost)
          )})</span>
          <span class="text-amber-700 tabular-nums">Servis ${maintPctRounded}% (${escapeHtml(
            formatIDR(telemetry.totalMaintenanceCost)
          )})</span>
        </div>
        <div class="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div class="bg-sky-500 transition-all" style="width: ${fuelPctRounded}%" title="Proporsi BBM: ${fuelPctRounded}%"></div>
          <div class="bg-amber-500 transition-all" style="width: ${maintPctRounded}%" title="Proporsi Servis: ${maintPctRounded}%"></div>
        </div>
      </div>
    `
    : `<p class="text-xs text-slate-500">Belum ada pengeluaran BBM atau servis yang tercatat.</p>`;

  container.innerHTML = `
    ${barHtml}
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <p class="text-xs font-medium text-slate-500">BBM per km</p>
        <p class="mt-1 text-base font-bold text-sky-700 tabular-nums">${escapeHtml(
          fuelPerKmDisplay
        )}</p>
        <p class="mt-0.5 text-[11px] text-slate-500 tabular-nums">${fuelPctRounded}% dari total biaya</p>
      </div>
      <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <p class="text-xs font-medium text-slate-500">Servis per km</p>
        <p class="mt-1 text-base font-bold text-amber-700 tabular-nums">${escapeHtml(
          maintPerKmDisplay
        )}</p>
        <p class="mt-0.5 text-[11px] text-slate-500 tabular-nums">${maintPctRounded}% dari total biaya</p>
      </div>
      <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <p class="text-xs font-medium text-slate-500">Total Biaya Jalan</p>
        <p class="mt-1 text-base font-bold text-slate-900 tabular-nums">${escapeHtml(
          totalPerKmDisplay
        )}</p>
        <p class="mt-0.5 text-[11px] text-slate-500 tabular-nums">Jarak ${formatNumber(
          telemetry.trackedDistance,
          0
        )} km</p>
      </div>
    </div>
  `;
}

function renderComponentBadgeFilter() {
  const select = /** @type {HTMLSelectElement | null} */ (qs("#component-badge-filter"));
  if (!select) return;

  const profileRules = getRulesForActiveVehicleType();
  const badges = [...new Set(profileRules.map((r) => r.badge_label))];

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
 * @param {number} currentOdometer
 */
function renderComponentRulesSection(currentOdometer) {
  const grid = qs("#component-rules-grid");
  const countBadge = qs("#component-rules-count");
  const subtitleEl = qs("#component-rules-subtitle");
  if (!grid) return;

  const vehicle = getActiveVehicle();
  const initialOdo = Number(vehicle?.initial_odometer_km ?? 0);
  const runningOdo = Math.max(Number(currentOdometer) || 0, initialOdo);
  const todayStr = getTodayIsoDate();
  const fallbackBaseDate = getFallbackBaselineDate(vehicle);

  const effectiveType =
    !state.isAdmin || state.selectedVehicleTypeFilter === "AUTO"
      ? getVehicleMotorType(vehicle)
      : state.selectedVehicleTypeFilter;
  const typeLabelText =
    effectiveType === "matic"
      ? "Motor Matic"
      : effectiveType === "bebek"
        ? "Motor Bebek"
        : "Semua Jenis Motor";

  if (subtitleEl) {
    subtitleEl.innerHTML = `Jenis: <strong class="text-slate-700">${escapeHtml(
      typeLabelText
    )}</strong> • Odometer: <strong class="text-slate-700 tabular-nums">${formatNumber(
      runningOdo,
      0
    )} km</strong> • <span class="text-slate-500">Urutan keausan tertinggi (KM / Bulan)</span>`;
  }

  const profileRules = getRulesForActiveVehicleType();

  if (!profileRules.length) {
    if (countBadge) countBadge.textContent = "0 item";
    grid.innerHTML = `<p class="col-span-full text-sm text-slate-500">Belum ada komponen untuk ${escapeHtml(
      typeLabelText
    )} di tabel <code>vehicle_component_rules</code>.</p>`;
    return;
  }

  const filtered =
    state.selectedBadgeFilter === "ALL"
      ? profileRules
      : profileRules.filter((r) => r.badge_label === state.selectedBadgeFilter);

  if (countBadge) {
    countBadge.textContent = `${filtered.length} komponen`;
  }

  const sortedLogsDesc = [...state.maintenanceLogs].sort((a, b) => {
    const odoDiff = Number(b.odometer_km) - Number(a.odometer_km);
    if (odoDiff !== 0) return odoDiff;
    return String(b.logged_at || "").localeCompare(String(a.logged_at || ""));
  });

  const evaluatedRules = filtered.map((rule) => {
    const nameLower = rule.category_name.toLowerCase();
    const shortName = nameLower.split("(")[0].trim();

    const matchedLog = sortedLogsDesc.find((m) => {
      const titleLower = String(m.title || "").toLowerCase();
      return (
        titleLower.includes(nameLower) ||
        (shortName.length >= 5 && titleLower.includes(shortName))
      );
    });

    const hasServiceHistory = Boolean(matchedLog);
    const maxKm = Number(rule.default_max_km ?? rule.interval_km ?? 0);
    const maxMonths = Number(rule.default_max_months ?? rule.interval_months ?? 0);
    const warnPct = Number(rule.warn_threshold_pct ?? 75);
    const critPct = Number(rule.crit_threshold_pct ?? 90);

    const baseOdo = matchedLog ? Number(matchedLog.odometer_km) || initialOdo : initialOdo;
    const baseDate = matchedLog?.logged_at
      ? String(matchedLog.logged_at).slice(0, 10)
      : fallbackBaseDate;

    const usedKm = Math.max(0, runningOdo - baseOdo);
    const targetOdo =
      matchedLog && Number(matchedLog.next_due_km) > 0
        ? Number(matchedLog.next_due_km)
        : maxKm > 0
          ? baseOdo + maxKm
          : null;
    const hasKmIndicator = Boolean(targetOdo && targetOdo > baseOdo);
    let kmWearPct = -1;
    let remainingKm = 0;
    let spanKm = 0;

    if (hasKmIndicator && targetOdo !== null) {
      spanKm = targetOdo - baseOdo;
      remainingKm = Math.round(targetOdo - runningOdo);
      kmWearPct = (usedKm / spanKm) * 100;
    }

    const hasTimeIndicator = maxMonths > 0 && /^\d{4}-\d{2}-\d{2}$/.test(baseDate);
    let timeWearPct = -1;
    let targetDate = "";
    let elapsedDays = 0;
    let remainingDays = 0;

    if (hasTimeIndicator) {
      targetDate = addMonthsToIsoDate(baseDate, maxMonths);
      const totalSpanDays = Math.max(1, diffCalendarDays(baseDate, targetDate));
      elapsedDays = Math.max(0, diffCalendarDays(baseDate, todayStr));
      remainingDays = diffCalendarDays(todayStr, targetDate);
      timeWearPct = (elapsedDays / totalSpanDays) * 100;
    }

    const peakWearPct = Math.max(kmWearPct, timeWearPct);
    const secondaryWearPct = Math.min(kmWearPct, timeWearPct);

    return {
      rule,
      matchedLog,
      hasServiceHistory,
      maxKm,
      maxMonths,
      warnPct,
      critPct,
      baseOdo,
      baseDate,
      usedKm,
      targetOdo,
      hasKmIndicator,
      kmWearPct,
      remainingKm,
      spanKm,
      hasTimeIndicator,
      timeWearPct,
      targetDate,
      elapsedDays,
      remainingDays,
      peakWearPct,
      secondaryWearPct
    };
  });

  evaluatedRules.sort((a, b) => {
    const peakDiff = b.peakWearPct - a.peakWearPct;
    if (Math.abs(peakDiff) > 0.001) return peakDiff;

    const secondaryDiff = b.secondaryWearPct - a.secondaryWearPct;
    if (Math.abs(secondaryDiff) > 0.001) return secondaryDiff;

    return a.rule.category_name.localeCompare(b.rule.category_name, "id");
  });

  grid.innerHTML = evaluatedRules
    .map((item) => {
      const {
        rule,
        matchedLog,
        hasServiceHistory,
        maxKm,
        maxMonths,
        warnPct,
        critPct,
        baseOdo,
        baseDate,
        usedKm,
        targetOdo,
        hasKmIndicator,
        kmWearPct,
        remainingKm,
        spanKm,
        hasTimeIndicator,
        timeWearPct,
        targetDate,
        elapsedDays,
        remainingDays,
        peakWearPct
      } = item;

      let kmSectionHtml = "";
      if (hasKmIndicator && targetOdo !== null) {
        const barWidthPct = Math.min(100, Math.max(4, Math.round(kmWearPct)));
        const kmStyle = resolveWearSeverityStyles(
          kmWearPct,
          warnPct,
          critPct,
          hasServiceHistory
        );

        const kmStatusText =
          remainingKm < 0
            ? `Lewat ${formatNumber(Math.abs(remainingKm), 0)} km`
            : `Sisa ${formatNumber(remainingKm, 0)} km`;

        const kmSubLine = matchedLog
          ? `Servis ${formatNumber(baseOdo, 0)} km • Target ${formatNumber(targetOdo, 0)} km`
          : `Target ${formatNumber(targetOdo, 0)} km`;

        kmSectionHtml = `
          <div class="space-y-1">
            <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span class="${kmStyle.textColor} tabular-nums">Jarak: ${escapeHtml(kmStatusText)}</span>
              <span class="text-[11px] text-slate-500 tabular-nums">${formatNumber(
                usedKm,
                0
              )} / ${formatNumber(spanKm, 0)} km</span>
            </div>
            <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70">
              <div class="${kmStyle.barColor} h-full rounded-full transition-all" style="width: ${barWidthPct}%"></div>
            </div>
            <p class="text-[11px] text-slate-400 tabular-nums break-words">${escapeHtml(kmSubLine)}</p>
          </div>
        `;
      }

      let timeSectionHtml = "";
      if (hasTimeIndicator) {
        const barWidthPct = Math.min(100, Math.max(4, Math.round(timeWearPct)));
        const timeStyle = resolveWearSeverityStyles(
          timeWearPct,
          warnPct,
          critPct,
          hasServiceHistory
        );

        const timeStatusText =
          remainingDays < 0
            ? `Lewat ${formatDurationDaysID(Math.abs(remainingDays))}`
            : remainingDays === 0
              ? "Jatuh tempo hari ini"
              : `Sisa ${formatDurationDaysID(remainingDays)}`;

        const timeSubLine = matchedLog
          ? `Servis ${formatDateID(baseDate)} • Target ${formatDateID(targetDate)}`
          : `Mulai ${formatDateID(baseDate)} • Target ${formatDateID(targetDate)}`;

        timeSectionHtml = `
          <div class="space-y-1">
            <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span class="${timeStyle.textColor} tabular-nums">Waktu: ${escapeHtml(
                timeStatusText
              )}</span>
              <span class="text-[11px] text-slate-500 tabular-nums">${escapeHtml(
                formatDurationDaysID(elapsedDays)
              )} / ${maxMonths} bln</span>
            </div>
            <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70">
              <div class="${timeStyle.barColor} h-full rounded-full transition-all" style="width: ${barWidthPct}%"></div>
            </div>
            <p class="text-[11px] text-slate-400 tabular-nums break-words">${escapeHtml(
              timeSubLine
            )}</p>
          </div>
        `;
      }

      let fallbackHtml = "";
      if (!hasKmIndicator && !hasTimeIndicator) {
        fallbackHtml = matchedLog
          ? `<div class="flex flex-wrap items-center justify-between gap-2 text-slate-600 tabular-nums">
              <span class="font-medium">Terakhir: ${formatNumber(baseOdo, 0)} km</span>
              <span class="text-[11px] text-slate-400">${escapeHtml(
                formatDateID(matchedLog.logged_at)
              )}</span>
            </div>`
          : `<div class="flex flex-wrap items-center justify-between gap-2 text-slate-500 tabular-nums">
              <span>Odo berjalan: ${formatNumber(runningOdo, 0)} km</span>
              <span class="text-[11px] text-slate-400">Tanpa batas baku</span>
            </div>`;
      }

      let wearBadgeHtml = "";
      if (peakWearPct >= 0) {
        const roundedPeak = Math.round(peakWearPct);
        const isCrit = peakWearPct >= critPct || peakWearPct >= 100;
        const isWarn = peakWearPct >= warnPct;
        const isTimeLimiting = timeWearPct > kmWearPct;

        const badgeCls = isCrit
          ? "bg-rose-100 text-rose-700"
          : isWarn
            ? "bg-amber-100 text-amber-800"
            : "bg-slate-200/80 text-slate-700";

        const badgeText = isWarn
          ? `${roundedPeak}% • ${isTimeLimiting ? "Batas Waktu" : "Batas KM"}`
          : `${roundedPeak}%`;

        wearBadgeHtml = `<span class="rounded-md px-2 py-0.5 text-[10px] font-bold tabular-nums ${badgeCls}">${badgeText}</span>`;
      }

      /** @type {string[]} */
      const intervalBadges = [];
      if (maxKm > 0) intervalBadges.push(`${formatNumber(maxKm, 0)} km`);
      if (maxMonths > 0) intervalBadges.push(`${maxMonths} bln`);
      const intervalSummaryHtml = intervalBadges.length
        ? `<p class="mt-1.5 text-[11px] font-medium text-slate-500 tabular-nums">Interval: Tiap ${escapeHtml(
            intervalBadges.join(" • ")
          )}</p>`
        : "";

      const normalizedRuleType = String(rule.vehicle_type || "all").trim().toLowerCase();
      const typeInfo = VEHICLE_TYPE_BADGE[normalizedRuleType] || VEHICLE_TYPE_BADGE.all;

      const quickActionHtml = state.isAdmin
        ? `<button
            type="button"
            data-log-rule-id="${escapeHtml(rule.id)}"
            class="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-800 transition"
          >
            + Servis
          </button>`
        : "";

      const cardBorderCls =
        peakWearPct >= 100 || peakWearPct >= critPct
          ? "border-rose-200 bg-rose-50/30"
          : peakWearPct >= warnPct
            ? "border-amber-200 bg-amber-50/30"
            : "border-slate-200 bg-slate-50/70";

      return `
        <div class="flex min-w-0 flex-col justify-between rounded-xl border p-3.5 ${cardBorderCls}">
          <div class="min-w-0">
            <div class="flex items-start justify-between gap-2">
              <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                <span class="rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide ${typeInfo.cls}">
                  ${escapeHtml(typeInfo.label)}
                </span>
                <span class="rounded-md bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold tracking-wide text-slate-700 break-all">
                  ${escapeHtml(rule.badge_label)}
                </span>
                ${wearBadgeHtml}
              </div>
              ${quickActionHtml}
            </div>
            <p class="mt-2 text-sm font-bold text-slate-900 break-words">${escapeHtml(rule.category_name)}</p>
            ${
              rule.description
                ? `<p class="mt-0.5 line-clamp-2 text-xs text-slate-500 break-words">${escapeHtml(
                    rule.description
                  )}</p>`
                : ""
            }
            ${intervalSummaryHtml}
          </div>
          <div class="mt-3 space-y-2.5 border-t border-slate-200/70 pt-2.5 text-xs">
            ${kmSectionHtml}
            ${timeSectionHtml}
            ${fallbackHtml}
          </div>
        </div>
      `;
    })
    .join("");
}

function renderServiceReminders(reminders) {
  const container = qs("#service-reminders-list");
  if (!container) return;

  const vehicle = getActiveVehicle();
  const taxItems = summarizeTaxReminders(vehicle, getTodayIsoDate(), state.maintenanceLogs);

  if (!taxItems.length && !reminders.length) {
    container.innerHTML = `<p class="text-sm text-slate-500">Semua jadwal servis &amp; pajak berada dalam batas aman.</p>`;
    return;
  }

  const taxHtml = taxItems
    .map((item) => {
      const badgeClass = item.overdue
        ? "bg-rose-100 text-rose-700"
        : item.urgent
          ? "bg-amber-100 text-amber-800"
          : item.paid
            ? "bg-emerald-100 text-emerald-700"
            : "bg-sky-100 text-sky-700";

      const statusText = item.overdue
        ? `Terlambat ${Math.abs(item.daysRemaining)} hari`
        : item.daysRemaining === 0
          ? "Jatuh tempo hari ini"
          : item.paid
            ? "Sudah Dibayar"
            : `${item.daysRemaining} hari lagi`;

      const actionBtnHtml =
        state.isAdmin && item.canPay
          ? `<button
              type="button"
              data-pay-tax="${escapeHtml(item.kind)}"
              class="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 transition"
            >
              Sudah Bayar
            </button>`
          : "";

      return `
        <div class="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-slate-800 break-words">${escapeHtml(item.label)}</p>
            <p class="text-xs text-slate-500">Jatuh tempo: ${escapeHtml(formatDateID(item.dueDate))}</p>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 sm:shrink-0 sm:justify-end">
            <span class="rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${badgeClass}">
              ${escapeHtml(statusText)}
            </span>
            ${actionBtnHtml}
          </div>
        </div>
      `;
    })
    .join("");

  const serviceHtml = reminders
    .map((item) => {
      const badgeClass = item.overdue
        ? "bg-rose-100 text-rose-700"
        : "bg-amber-100 text-amber-800";
      const statusText = item.overdue
        ? `Lewat ${formatNumber(Math.abs(item.remainingKm), 0)} km`
        : `Sisa ${formatNumber(item.remainingKm, 0)} km`;
      return `
        <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 sm:flex-nowrap sm:gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-slate-800 break-words">${escapeHtml(item.title)}</p>
            <p class="text-xs text-slate-500 tabular-nums">Target servis: ${formatNumber(item.nextDueKm, 0)} km</p>
          </div>
          <span class="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${badgeClass}">
            ${escapeHtml(statusText)}
          </span>
        </div>
      `;
    })
    .join("");

  container.innerHTML = taxHtml + serviceHtml;
}

function renderMonthlyChart(buckets) {
  const container = qs("#monthly-spend-chart");
  if (!container) return;

  const maxTotal = Math.max(...buckets.map((b) => b.total), 1);

  container.innerHTML = buckets
    .map((b) => {
      const fuelPct = Math.round((b.fuel / maxTotal) * 100);
      const maintPct = Math.round((b.maintenance / maxTotal) * 100);
      return `
        <div class="min-w-0 space-y-1">
          <div class="flex flex-col gap-0.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-2">
            <span class="shrink-0 font-semibold text-slate-700">${escapeHtml(b.label)}</span>
            <span class="font-semibold text-slate-800 tabular-nums break-words">
              <span class="text-sky-700">BBM ${escapeHtml(formatIDR(b.fuel))}</span> •
              <span class="text-amber-700">Servis ${escapeHtml(formatIDR(b.maintenance))}</span>
            </span>
          </div>
          <div class="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div class="bg-sky-500 transition-all" style="width: ${fuelPct}%" title="BBM: ${escapeHtml(formatIDR(b.fuel))}"></div>
            <div class="bg-amber-500 transition-all" style="width: ${maintPct}%" title="Servis: ${escapeHtml(formatIDR(b.maintenance))}"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderEfficiencyTrend(vehicle, telemetry) {
  const container = qs("#efficiency-trend-chart");
  const rangeBadge = qs("#kpi-tank-range");
  const tankCap = Number(vehicle?.tank_capacity_liters ?? 3.7);

  if (rangeBadge) {
    if (telemetry.avgKmPerLiter !== null && tankCap > 0) {
      const estRange = Math.round(telemetry.avgKmPerLiter * tankCap);
      rangeBadge.textContent = `1 Tangki (${formatLiters(tankCap)}): ~${formatNumber(estRange, 0)} km`;
    } else {
      rangeBadge.textContent = "Estimasi tangki: — km";
    }
  }

  if (!container) return;

  const recentPoints = telemetry.efficiencySeries.slice(-8);
  if (!recentPoints.length) {
    container.innerHTML = `<p class="text-sm text-slate-500">Catat minimal 2 kali pengisian <strong>Full Tank</strong> untuk melihat grafik tren km/L.</p>`;
    return;
  }

  const maxKmpl = Math.max(...recentPoints.map((p) => p.km_per_liter), 1);
  const bestKmpl = Math.max(...recentPoints.map((p) => p.km_per_liter));

  container.innerHTML = recentPoints
    .map((pt) => {
      const pct = Math.max(8, Math.round((pt.km_per_liter / maxKmpl) * 100));
      const isBest = pt.km_per_liter === bestKmpl && recentPoints.length > 1;
      const barColor = isBest ? "bg-emerald-500" : "bg-sky-500";
      return `
        <div class="min-w-0 space-y-1">
          <div class="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
            <span class="min-w-0 text-slate-600 tabular-nums">
              ${escapeHtml(formatDateID(pt.logged_at))}
              <span class="text-slate-400">(${formatNumber(pt.distance_km, 0)} km / ${formatLiters(pt.liters_used)})</span>
            </span>
            <span class="shrink-0 font-bold tabular-nums ${isBest ? "text-emerald-700" : "text-slate-900"}">
              ${formatNumber(pt.km_per_liter, 2)} km/L
            </span>
          </div>
          <div class="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div class="${barColor} h-full rounded-full transition-all" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderFuelBrandBreakdown() {
  const container = qs("#fuel-brand-breakdown");
  if (!container) return;

  const rows = summarizeFuelBrandBreakdown(state.fuelLogs);
  if (!rows.length) {
    container.innerHTML = `<p class="text-sm text-slate-500">Belum ada data pengisian BBM.</p>`;
    return;
  }

  container.innerHTML = rows
    .map(
      (row) => `
      <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 sm:flex-nowrap sm:gap-3">
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold text-slate-900 break-words">${escapeHtml(row.brand)}</p>
          <p class="text-xs text-slate-500 tabular-nums break-words">
            ${row.fillCount}x isi • ${formatLiters(row.totalLiters)} • Rata-rata ${escapeHtml(formatIDR(row.avgPricePerLiter))}/L
          </p>
        </div>
        <p class="shrink-0 text-sm font-bold text-slate-900 tabular-nums">${escapeHtml(formatIDR(row.totalCost))}</p>
      </div>
    `
    )
    .join("");
}

function renderRecentActivity() {
  const container = qs("#recent-activity-list");
  if (!container) return;

  const combined = [
    ...state.fuelLogs.map((f) => ({
      kind: "BBM",
      badgeClass: "bg-sky-100 text-sky-700",
      logged_at: f.logged_at,
      odometer_km: Number(f.odometer_km),
      title: `${f.fuel_brand || "BBM"} • ${formatLiters(f.liters)}`,
      subtitle: f.station_name || (f.is_full_tank ? "Full tank" : "Isi parsial"),
      cost: Number(f.total_cost)
    })),
    ...state.maintenanceLogs.map((m) => ({
      kind: "Servis",
      badgeClass: "bg-amber-100 text-amber-700",
      logged_at: m.logged_at,
      odometer_km: Number(m.odometer_km),
      title: m.title,
      subtitle: MAINTENANCE_CATEGORIES[m.category] || m.category,
      cost: Number(m.total_cost)
    }))
  ]
    .sort((a, b) => {
      const d = String(b.logged_at).localeCompare(String(a.logged_at));
      if (d !== 0) return d;
      return b.odometer_km - a.odometer_km;
    })
    .slice(0, 6);

  if (!combined.length) {
    container.innerHTML = `<p class="py-4 text-sm text-slate-500">Belum ada catatan BBM atau servis untuk kendaraan ini.</p>`;
    return;
  }

  container.innerHTML = combined
    .map(
      (item) => `
      <div class="flex items-start justify-between gap-2.5 py-3 sm:items-center sm:gap-3">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span class="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${item.badgeClass}">${item.kind}</span>
            <p class="truncate text-sm font-semibold text-slate-800">${escapeHtml(item.title)}</p>
          </div>
          <p class="mt-0.5 text-xs text-slate-500 tabular-nums break-words">${escapeHtml(formatDateID(item.logged_at))} • ${formatNumber(item.odometer_km, 0)} km • ${escapeHtml(item.subtitle)}</p>
        </div>
        <p class="shrink-0 text-sm font-semibold text-slate-900 tabular-nums">${escapeHtml(formatIDR(item.cost))}</p>
      </div>
    `
    )
    .join("");
}

async function syncVehicleTaxDatesFromLogs() {
  if (!state.isAdmin) return;
  const vehicle = getActiveVehicle();
  if (!vehicle) return;

  const taxItems = summarizeTaxReminders(vehicle, getTodayIsoDate(), state.maintenanceLogs);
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
    } catch {
      // Tetap lanjutkan render jika update latar belakang gagal
    }
  }
}

async function loadActiveVehicleData() {
  if (!state.activeVehicleId) {
    state.fuelLogs = [];
    state.maintenanceLogs = [];
    state.selectedReportMonth = resolveDefaultReportMonth();
    state.nearbyStations = { loading: false, mode: "idle", warningMessage: "", items: [] };
    renderDashboard();
    return;
  }

  localStorage.setItem(STORAGE_VEHICLE_KEY, state.activeVehicleId);
  const [fuelLogs, maintenanceLogs] = await Promise.all([
    listFuelLogs(state.activeVehicleId),
    listMaintenanceLogs(state.activeVehicleId)
  ]);

  state.fuelLogs = fuelLogs;
  state.maintenanceLogs = maintenanceLogs;
  state.selectedReportMonth = resolveDefaultReportMonth();
  await syncVehicleTaxDatesFromLogs();
  renderDashboard();
}

function ensureAdminOrToast() {
  if (state.isAdmin) return true;
  showToast("Akses ditolak: hanya user Admin yang dapat mengubah data.", "error");
  return false;
}

/**
 * Opens the fuel log modal with optional prefilled station name and fuel brand/product hint.
 *
 * @param {string} [stationName]
 * @param {string} [fuelHint]
 */
function openFuelModalWithPrefill(stationName = "", fuelHint = "") {
  if (!ensureAdminOrToast()) return;
  const active = getActiveVehicle();
  if (!active) {
    showToast("Tambahkan kendaraan terlebih dahulu.", "info");
    return;
  }

  setModalError("modal-add-fuel", "");
  const telemetry = summarizeVehicleTelemetry(
    active,
    state.fuelLogs,
    state.maintenanceLogs,
    getTodayIsoDate()
  );

  const dateInput = /** @type {HTMLInputElement | null} */ (qs("#fuel-date"));
  const odoInput = /** @type {HTMLInputElement | null} */ (qs("#fuel-odometer"));
  const brandSelect = /** @type {HTMLSelectElement | null} */ (qs("#fuel-brand"));
  const priceInput = /** @type {HTMLInputElement | null} */ (qs("#fuel-price"));
  const totalInput = /** @type {HTMLInputElement | null} */ (qs("#fuel-total"));
  const stationInput = /** @type {HTMLInputElement | null} */ (qs("#fuel-station"));

  const lastFuel = state.fuelLogs[0];
  const defaultFuel = resolveDefaultFuelOption(
    fuelHint || lastFuel?.fuel_brand || active.fuel_type
  );
  const selectedProduct =
    defaultFuel?.product_name || lastFuel?.fuel_brand || active.fuel_type || "Pertamax";

  if (dateInput) dateInput.value = getTodayIsoDate();
  if (odoInput) odoInput.value = String(telemetry.currentOdometer || "");
  renderFuelSelectOptions(brandSelect, selectedProduct);
  if (priceInput) {
    const refPrice =
      lastFuel &&
      lastFuel.fuel_brand === selectedProduct &&
      Number(lastFuel.price_per_liter) > 0
        ? lastFuel.price_per_liter
        : defaultFuel?.price_per_liter || 0;
    priceInput.value = refPrice > 0 ? String(refPrice) : "";
  }
  if (totalInput) totalInput.value = "";
  if (stationInput) {
    if (stationName) {
      stationInput.value = stationName;
    } else if (!stationInput.value && lastFuel?.station_name) {
      stationInput.value = lastFuel.station_name;
    }
  }
  updateFuelLitersPreview();
  openModal("modal-add-fuel");
}

/**
 * @param {string} [preselectedRuleId]
 */
function openMaintModalWithRule(preselectedRuleId) {
  if (!ensureAdminOrToast()) return;
  const active = getActiveVehicle();
  if (!active) {
    showToast("Tambahkan kendaraan terlebih dahulu.", "info");
    return;
  }

  setModalError("modal-add-maint", "");
  const telemetry = summarizeVehicleTelemetry(
    active,
    state.fuelLogs,
    state.maintenanceLogs,
    getTodayIsoDate()
  );

  renderMaintCategoryOptions(preselectedRuleId);

  const dateInput = /** @type {HTMLInputElement | null} */ (qs("#maint-date"));
  const odoInput = /** @type {HTMLInputElement | null} */ (qs("#maint-odometer"));
  const titleInput = /** @type {HTMLInputElement | null} */ (
    qs('#form-add-maint input[name="title"]')
  );
  const workshopInput = /** @type {HTMLInputElement | null} */ (qs("#maint-workshop"));
  const nextDueInput = /** @type {HTMLInputElement | null} */ (qs("#maint-next-due"));
  const lastMaint = state.maintenanceLogs[0];

  if (dateInput) dateInput.value = getTodayIsoDate();
  if (odoInput) odoInput.value = String(telemetry.currentOdometer || "");
  if (nextDueInput) nextDueInput.value = "";
  if (workshopInput && !workshopInput.value && lastMaint?.workshop_name) {
    workshopInput.value = lastMaint.workshop_name;
  }

  if (titleInput) {
    if (preselectedRuleId) {
      const rule = state.componentRules.find((r) => r.id === preselectedRuleId);
      titleInput.value = rule ? rule.category_name : "";
    } else {
      titleInput.value = "";
    }
  }

  updateMaintIntervalHint();
  openModal("modal-add-maint");
}

function bindDashboardEvents() {
  bindModalDismissHandlers();

  qs("#btn-signout")?.addEventListener("click", async () => {
    await signOut("./login.html");
  });

  qs("#vehicle-selector")?.addEventListener("change", async (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    state.activeVehicleId = select.value;
    state.selectedVehicleTypeFilter = "AUTO";
    state.selectedBadgeFilter = "ALL";
    state.selectedReportMonth = "";
    const typeFilterEl = /** @type {HTMLSelectElement | null} */ (
      qs("#component-vehicle-type-filter")
    );
    if (typeFilterEl) typeFilterEl.value = "AUTO";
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
    renderComponentBadgeFilter();
    const vehicle = getActiveVehicle();
    const telemetry = summarizeVehicleTelemetry(
      vehicle,
      state.fuelLogs,
      state.maintenanceLogs,
      getTodayIsoDate()
    );
    renderComponentRulesSection(telemetry.currentOdometer);
  });

  qs("#component-badge-filter")?.addEventListener("change", (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    state.selectedBadgeFilter = select.value || "ALL";
    const vehicle = getActiveVehicle();
    const telemetry = summarizeVehicleTelemetry(
      vehicle,
      state.fuelLogs,
      state.maintenanceLogs,
      getTodayIsoDate()
    );
    renderComponentRulesSection(telemetry.currentOdometer);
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

  const openVehicleModal = () => {
    if (!ensureAdminOrToast()) return;
    setModalError("modal-add-vehicle", "");
    const typeSelect = /** @type {HTMLSelectElement | null} */ (qs("#add-vehicle-type"));
    if (typeSelect) typeSelect.value = "matic";
    renderFuelSelectOptions(
      /** @type {HTMLSelectElement | null} */ (qs("#vehicle-fuel-type")),
      "Pertamax"
    );
    openModal("modal-add-vehicle");
  };
  qs("#btn-open-vehicle-modal")?.addEventListener("click", openVehicleModal);
  qs("#btn-empty-add-vehicle")?.addEventListener("click", openVehicleModal);

  qs("#btn-open-edit-vehicle-modal")?.addEventListener("click", () => {
    if (!ensureAdminOrToast()) return;
    const vehicle = getActiveVehicle();
    if (!vehicle) {
      showToast("Tambahkan kendaraan terlebih dahulu.", "info");
      openVehicleModal();
      return;
    }

    setModalError("modal-edit-vehicle", "");
    const telemetry = summarizeVehicleTelemetry(
      vehicle,
      state.fuelLogs,
      state.maintenanceLogs,
      getTodayIsoDate()
    );

    /** @type {HTMLInputElement | null} */ (qs("#edit-vehicle-name")).value = vehicle.name || "";
    const typeSelect = /** @type {HTMLSelectElement | null} */ (qs("#edit-vehicle-type"));
    if (typeSelect) {
      typeSelect.value = getVehicleMotorType(vehicle);
    }
    /** @type {HTMLInputElement | null} */ (qs("#edit-vehicle-plate")).value =
      vehicle.plate_number || "";
    /** @type {HTMLInputElement | null} */ (qs("#edit-vehicle-tank")).value = String(
      vehicle.tank_capacity_liters ?? 3.7
    );
    /** @type {HTMLInputElement | null} */ (qs("#edit-vehicle-brand-model")).value =
      vehicle.brand_model || "";

    const initialOdoInput = /** @type {HTMLInputElement | null} */ (
      qs("#edit-vehicle-initial-odo")
    );
    const currentOdoInput = /** @type {HTMLInputElement | null} */ (
      qs("#edit-vehicle-current-odo")
    );
    if (initialOdoInput) {
      initialOdoInput.value = String(vehicle.initial_odometer_km ?? 0);
    }
    if (currentOdoInput) {
      currentOdoInput.value = String(telemetry.currentOdometer ?? vehicle.initial_odometer_km ?? 0);
    }

    /** @type {HTMLInputElement | null} */ (qs("#edit-vehicle-tax-due")).value =
      vehicle.tax_due_date ? String(vehicle.tax_due_date).slice(0, 10) : "";
    /** @type {HTMLInputElement | null} */ (qs("#edit-vehicle-plate-due")).value =
      vehicle.plate_due_date ? String(vehicle.plate_due_date).slice(0, 10) : "";

    renderFuelSelectOptions(
      /** @type {HTMLSelectElement | null} */ (qs("#edit-vehicle-fuel-type")),
      vehicle.fuel_type || "Pertamax"
    );
    openModal("modal-edit-vehicle");
  });

  qs("#btn-open-fuel-modal")?.addEventListener("click", () => {
    if (!getActiveVehicle()) {
      openVehicleModal();
      return;
    }
    openFuelModalWithPrefill();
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

  qs("#btn-open-maint-modal")?.addEventListener("click", () => {
    openMaintModalWithRule();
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
    if (!ensureAdminOrToast()) return;

    const kind = btn.getAttribute("data-pay-tax") === "plate" ? "plate" : "tax";
    const vehicle = getActiveVehicle();
    if (!vehicle) return;

    setModalError("modal-pay-tax", "");
    const todayStr = getTodayIsoDate();
    const currentDue = kind === "plate" ? vehicle.plate_due_date : vehicle.tax_due_date;
    const nextDue = calculateNextTaxDueDate(currentDue, kind, todayStr);

    const titleEl = qs("#pay-tax-modal-title");
    const summaryEl = qs("#pay-tax-summary");
    const prevDueEl = qs("#pay-tax-prev-due");
    const kindInput = /** @type {HTMLInputElement | null} */ (qs("#pay-tax-kind"));
    const paidDateInput = /** @type {HTMLInputElement | null} */ (qs("#pay-tax-date"));
    const nextDueInput = /** @type {HTMLInputElement | null} */ (qs("#pay-tax-next-due"));
    const costInput = /** @type {HTMLInputElement | null} */ (qs("#pay-tax-cost"));
    const recordCheckbox = /** @type {HTMLInputElement | null} */ (qs("#pay-tax-record-expense"));
    const expenseFields = qs("#pay-tax-expense-fields");

    if (titleEl) {
      titleEl.textContent =
        kind === "plate"
          ? "Konfirmasi Perpanjangan Plat 5 Tahunan"
          : "Konfirmasi Pembayaran Pajak STNK";
    }
    if (summaryEl) {
      summaryEl.textContent = `${vehicle.name}${
        vehicle.plate_number ? ` (${vehicle.plate_number})` : ""
      }`;
    }
    if (prevDueEl) {
      prevDueEl.textContent = currentDue
        ? `Jatuh tempo sebelumnya: ${formatDateID(currentDue)} → Diperpanjang ke ${formatDateID(
            nextDue
          )}`
        : `Jatuh tempo berikutnya ditetapkan ke ${formatDateID(nextDue)}`;
    }
    if (kindInput) kindInput.value = kind;
    if (paidDateInput) paidDateInput.value = todayStr;
    if (nextDueInput) nextDueInput.value = nextDue;
    if (costInput) costInput.value = "";
    if (recordCheckbox) recordCheckbox.checked = true;
    expenseFields?.classList.remove("hidden");

    openModal("modal-pay-tax");
  });

  qs("#pay-tax-record-expense")?.addEventListener("change", (event) => {
    const checkbox = /** @type {HTMLInputElement} */ (event.target);
    qs("#pay-tax-expense-fields")?.classList.toggle("hidden", !checkbox.checked);
  });

  qs("#form-pay-tax")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!ensureAdminOrToast()) return;

    setModalError("modal-pay-tax", "");
    const vehicle = getActiveVehicle();
    if (!vehicle) return;

    const form = /** @type {HTMLFormElement} */ (event.target);
    const submitBtn = /** @type {HTMLButtonElement | null} */ (qs("#btn-submit-pay-tax"));
    setButtonLoading(submitBtn, true);

    try {
      const formData = new FormData(form);
      const kind = String(formData.get("kind") || "tax") === "plate" ? "plate" : "tax";
      const paidAt = String(formData.get("paid_at") || getTodayIsoDate());
      const nextDueDate = String(formData.get("next_due_date") || "").trim();
      const recordExpense = formData.get("record_expense") === "on";
      const totalCost = Number(String(formData.get("total_cost") || "0").replace(",", "."));
      const channel = String(formData.get("channel") || "").trim();

      if (!nextDueDate) {
        throw new Error("Tanggal jatuh tempo baru wajib diisi.");
      }

      const vehicleUpdates =
        kind === "plate"
          ? { plate_due_date: nextDueDate }
          : { tax_due_date: nextDueDate };

      const updatedVehicle = await updateVehicle(vehicle.id, vehicleUpdates);
      state.vehicles = state.vehicles.map((item) =>
        item.id === vehicle.id ? { ...item, ...updatedVehicle } : item
      );

      if (recordExpense && totalCost > 0) {
        const telemetry = summarizeVehicleTelemetry(
          updatedVehicle,
          state.fuelLogs,
          state.maintenanceLogs,
          getTodayIsoDate()
        );
        const label =
          kind === "plate"
            ? "Perpanjangan STNK & Ganti Plat 5 Tahunan"
            : "Pembayaran Pajak Tahunan (STNK)";

        await createMaintenanceLog({
          vehicle_id: vehicle.id,
          logged_at: paidAt,
          odometer_km: telemetry.currentOdometer,
          category: "other",
          title: label,
          workshop_name: channel || "Samsat / SIGNAL",
          total_cost: totalCost,
          next_due_km: null,
          notes: `Jatuh tempo diperpanjang s.d. ${formatDateID(nextDueDate)}`
        });
      }

      closeModal("modal-pay-tax");
      await loadActiveVehicleData();
      showToast(
        kind === "plate"
          ? `Perpanjangan plat 5 tahunan dicatat s.d. ${formatDateID(nextDueDate)}.`
          : `Pajak STNK lunas! Jatuh tempo baru: ${formatDateID(nextDueDate)}.`,
        "success"
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan pembayaran pajak.";
      setModalError("modal-pay-tax", msg);
      showToast(msg, "error");
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });

  qs("#form-add-vehicle")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!ensureAdminOrToast()) return;

    setModalError("modal-add-vehicle", "");
    const form = /** @type {HTMLFormElement} */ (event.target);
    const submitBtn = /** @type {HTMLButtonElement | null} */ (qs("#btn-submit-vehicle"));
    setButtonLoading(submitBtn, true);

    try {
      const formData = new FormData(form);
      const vehicleType = String(formData.get("vehicle_type") || "matic") === "bebek" ? "bebek" : "matic";
      const created = await createVehicle({
        name: String(formData.get("name") || ""),
        vehicle_type: vehicleType,
        plate_number: String(formData.get("plate_number") || ""),
        fuel_type: String(formData.get("fuel_type") || "Pertamax"),
        tank_capacity_liters: Number(formData.get("tank_capacity_liters") || 3.7),
        initial_odometer_km: Number(formData.get("initial_odometer_km") || 0),
        tax_due_date: String(formData.get("tax_due_date") || "") || null,
        plate_due_date: String(formData.get("plate_due_date") || "") || null
      });

      state.vehicles.push({ ...created, vehicle_type: created.vehicle_type || vehicleType });
      state.activeVehicleId = created.id;
      state.selectedVehicleTypeFilter = "AUTO";
      state.selectedBadgeFilter = "ALL";
      const typeFilterEl = /** @type {HTMLSelectElement | null} */ (
        qs("#component-vehicle-type-filter")
      );
      if (typeFilterEl) typeFilterEl.value = "AUTO";

      form.reset();
      closeModal("modal-add-vehicle");
      renderVehicleSelector();
      await loadActiveVehicleData();
      showToast(`Kendaraan "${created.name}" berhasil ditambahkan.`, "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menambahkan kendaraan.";
      setModalError("modal-add-vehicle", msg);
      showToast(msg, "error");
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });

  qs("#form-edit-vehicle")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!ensureAdminOrToast()) return;

    setModalError("modal-edit-vehicle", "");
    const vehicle = getActiveVehicle();
    if (!vehicle) return;

    const form = /** @type {HTMLFormElement} */ (event.target);
    const submitBtn = /** @type {HTMLButtonElement | null} */ (qs("#btn-submit-edit-vehicle"));
    setButtonLoading(submitBtn, true);

    try {
      const formData = new FormData(form);
      const vehicleType = String(formData.get("vehicle_type") || "matic") === "bebek" ? "bebek" : "matic";
      const telemetryBefore = summarizeVehicleTelemetry(
        vehicle,
        state.fuelLogs,
        state.maintenanceLogs,
        getTodayIsoDate()
      );

      const initialOdoRaw = String(formData.get("initial_odometer_km") || "").trim();
      const currentOdoRaw = String(formData.get("current_odometer_km") || "").trim();

      const parsedInitialOdo = initialOdoRaw
        ? Number(initialOdoRaw.replace(",", "."))
        : Number(vehicle.initial_odometer_km ?? 0);
      const parsedCurrentOdo = currentOdoRaw
        ? Number(currentOdoRaw.replace(",", "."))
        : telemetryBefore.currentOdometer;

      if (
        !Number.isFinite(parsedInitialOdo) ||
        parsedInitialOdo < 0 ||
        !Number.isFinite(parsedCurrentOdo) ||
        parsedCurrentOdo < 0
      ) {
        throw new Error("Nilai odometer harus berupa angka valid (>= 0).");
      }

      if (parsedCurrentOdo < parsedInitialOdo) {
        throw new Error("Odometer Terkini tidak boleh lebih kecil dari Odometer Awal.");
      }

      const effectiveInitialOdo =
        parsedCurrentOdo > telemetryBefore.currentOdometer
          ? Math.max(parsedInitialOdo, parsedCurrentOdo)
          : parsedInitialOdo;

      const updated = await updateVehicle(vehicle.id, {
        name: String(formData.get("name") || "").trim(),
        vehicle_type: vehicleType,
        plate_number: String(formData.get("plate_number") || "").trim(),
        brand_model: String(formData.get("brand_model") || "").trim(),
        fuel_type: String(formData.get("fuel_type") || "Pertamax"),
        tank_capacity_liters: Number(
          String(formData.get("tank_capacity_liters") || "3.7").replace(",", ".")
        ),
        initial_odometer_km: effectiveInitialOdo,
        tax_due_date: String(formData.get("tax_due_date") || "") || null,
        plate_due_date: String(formData.get("plate_due_date") || "") || null
      });

      state.vehicles = await listVehicles();
      state.vehicles = state.vehicles.map((item) =>
        item.id === vehicle.id
          ? { ...item, ...updated, vehicle_type: updated.vehicle_type || vehicleType }
          : item
      );

      state.selectedVehicleTypeFilter = "AUTO";
      const typeFilterEl = /** @type {HTMLSelectElement | null} */ (
        qs("#component-vehicle-type-filter")
      );
      if (typeFilterEl) typeFilterEl.value = "AUTO";

      renderVehicleSelector();
      renderDashboard();
      closeModal("modal-edit-vehicle");
      showToast(`Profil "${updated.name || vehicle.name}" berhasil diperbarui.`, "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal memperbarui kendaraan.";
      setModalError("modal-edit-vehicle", msg);
      showToast(msg, "error");
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });

  qs("#form-add-fuel")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!ensureAdminOrToast()) return;

    setModalError("modal-add-fuel", "");
    const form = /** @type {HTMLFormElement} */ (event.target);
    const submitBtn = /** @type {HTMLButtonElement | null} */ (qs("#btn-submit-fuel"));
    setButtonLoading(submitBtn, true);

    try {
      const formData = new FormData(form);
      const totalCost = Number(String(formData.get("total_cost") || "").replace(",", "."));
      const pricePerLiter = Number(
        String(formData.get("price_per_liter") || "").replace(",", ".")
      );
      const loggedAt = String(formData.get("logged_at") || "");

      await createFuelLog({
        vehicle_id: state.activeVehicleId,
        logged_at: loggedAt,
        odometer_km: Number(String(formData.get("odometer_km") || "").replace(",", ".")),
        total_cost: totalCost,
        price_per_liter: pricePerLiter,
        fuel_brand: String(formData.get("fuel_brand") || "Pertamax"),
        station_name: String(formData.get("station_name") || ""),
        is_full_tank: formData.get("is_full_tank") === "on",
        notes: String(formData.get("notes") || "")
      });

      form.reset();
      closeModal("modal-add-fuel");
      await loadActiveVehicleData();
      if (/^\d{4}-\d{2}/.test(loggedAt)) {
        state.selectedReportMonth = loggedAt.slice(0, 7);
        renderMonthlyReport();
      }
      showToast("Catatan pengisian BBM berhasil disimpan.", "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan catatan BBM.";
      setModalError("modal-add-fuel", msg);
      showToast(msg, "error");
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });

  qs("#form-add-maint")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!ensureAdminOrToast()) return;

    setModalError("modal-add-maint", "");
    const form = /** @type {HTMLFormElement} */ (event.target);
    const submitBtn = /** @type {HTMLButtonElement | null} */ (qs("#btn-submit-maint"));
    setButtonLoading(submitBtn, true);

    try {
      const formData = new FormData(form);
      const nextDueRaw = String(formData.get("next_due_km") || "").trim();
      const loggedAt = String(formData.get("logged_at") || "");

      await createMaintenanceLog({
        vehicle_id: state.activeVehicleId,
        logged_at: loggedAt,
        odometer_km: Number(String(formData.get("odometer_km") || "").replace(",", ".")),
        category: String(formData.get("category") || "other"),
        title: String(formData.get("title") || ""),
        workshop_name: String(formData.get("workshop_name") || ""),
        total_cost: Number(String(formData.get("total_cost") || "0").replace(",", ".")),
        next_due_km: nextDueRaw ? Number(nextDueRaw.replace(",", ".")) : null,
        notes: String(formData.get("notes") || "")
      });

      form.reset();
      closeModal("modal-add-maint");
      await loadActiveVehicleData();
      if (/^\d{4}-\d{2}/.test(loggedAt)) {
        state.selectedReportMonth = loggedAt.slice(0, 7);
        renderMonthlyReport();
      }
      showToast("Catatan servis berhasil disimpan.", "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan catatan servis.";
      setModalError("modal-add-maint", msg);
      showToast(msg, "error");
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });
}

function handleUrlAuthErrors() {
  const hash = window.location.hash || "";
  if (!hash.includes("error=")) return;

  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const errorCode = params.get("error_code") || "";
  const errorDesc = params.get("error_description") || "";

  window.history.replaceState(null, "", window.location.pathname + window.location.search);

  if (errorCode === "otp_expired" || errorDesc.toLowerCase().includes("expired")) {
    showToast(
      "Tautan verifikasi/reset email sudah kedaluwarsa atau telah digunakan.",
      "error"
    );
  } else if (errorDesc) {
    showToast(decodeURIComponent(errorDesc.replace(/\+/g, " ")), "error");
  }
}

async function initDashboard() {
  handleUrlAuthErrors();
  try {
    const user = await requireAuth("./login.html");
    state.isAdmin = isAdminUser(user);

    renderUserRoleHeader(user.email || "");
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

    const savedId = localStorage.getItem(STORAGE_VEHICLE_KEY) || "";
    if (savedId && state.vehicles.some((v) => v.id === savedId)) {
      state.activeVehicleId = savedId;
    } else if (state.vehicles.length > 0) {
      state.activeVehicleId = state.vehicles[0].id;
    }

    renderVehicleSelector();
    await loadActiveVehicleData();
  } catch (err) {
    if (err instanceof Error && err.message === "AUTH_REDIRECT") return;
    showToast(err instanceof Error ? err.message : "Gagal memuat dashboard.", "error");
  }
}

document.addEventListener("DOMContentLoaded", initDashboard);