import {
  addMonthsToIsoDate,
  diffCalendarDaysIso,
  extractIsoDate,
  getLocalTodayIso
} from "./date.js";
import { statusTone } from "./ui-tokens.js";

export const BADGE_LABELS_ID = {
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

export const VEHICLE_TYPE_BADGE = {
  matic: { label: "MATIC", cls: "bg-sky-100 text-sky-800" },
  bebek: { label: "BEBEK", cls: statusTone("warning").badge },
  all: { label: "UMUM", cls: statusTone("neutral").badge }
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

const BADGE_TO_CATEGORY = {
  CVT: "cvt_belt",
  DRIVETRAIN: "cvt_belt",
  CLUTCH: "cvt_belt",
  TIRES: "tires",
  BRAKES: "brakes",
  ELECTRICAL: "battery",
  IGNITION: "battery",
  ENGINE: "tune_up",
  FUEL_SYSTEM: "tune_up",
  COOLING: "tune_up"
};

/**
 * Resolves vehicle type ('matic' | 'bebek') from explicit profile field first,
 * falling back to keyword inference from name/brand_model.
 *
 * @param {string} [name]
 * @param {string | null} [brandModel]
 * @param {string | null} [explicitType]
 * @returns {"matic" | "bebek"}
 */
export function inferMotorType(name, brandModel, explicitType) {
  const normalized = String(explicitType || "").trim().toLowerCase();
  if (normalized === "matic" || normalized === "bebek") {
    return normalized;
  }

  const text = `${name || ""} ${brandModel || ""}`.toLowerCase();
  if (BEBEK_KEYWORDS.some((kw) => text.includes(kw))) {
    return "bebek";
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
export function getVehicleMotorType(vehicle) {
  if (!vehicle) return "matic";
  return inferMotorType(vehicle.name, vehicle.brand_model, vehicle.vehicle_type);
}

/**
 * Filters component rules according to either an explicit admin filter mode
 * or the active vehicle's profile type.
 *
 * @param {import("../types.js").VehicleComponentRule[]} rules
 * @param {import("../types.js").Vehicle | null} activeVehicle
 * @param {string} [filterMode="AUTO"]
 * @returns {import("../types.js").VehicleComponentRule[]}
 */
export function filterRulesByVehicleType(rules, activeVehicle, filterMode = "AUTO") {
  if (filterMode === "ALL") return rules;

  const targetType =
    filterMode === "AUTO" ? getVehicleMotorType(activeVehicle) : filterMode;

  if (targetType !== "matic" && targetType !== "bebek") {
    return rules;
  }

  return rules.filter((r) => {
    const ruleType = String(r.vehicle_type || "all").trim().toLowerCase();
    return (
      ruleType === "all" ||
      ruleType === "umum" ||
      ruleType === "" ||
      ruleType === targetType
    );
  });
}

/**
 * Maps badge_label from vehicle_component_rules to standard maintenance category keys.
 *
 * @param {string} badgeLabel
 * @param {string} categoryName
 * @returns {string}
 */
export function mapRuleToCategoryKey(badgeLabel, categoryName) {
  const badge = String(badgeLabel || "").toUpperCase();
  const name = String(categoryName || "").toLowerCase();

  if (name.includes("oli mesin") || name.includes("oli gardan")) return "oil_change";
  return BADGE_TO_CATEGORY[badge] || "other";
}

/**
 * Resolves the fallback baseline date (YYYY-MM-DD) for components without prior service logs,
 * using the earliest recorded log date or vehicle creation timestamp.
 *
 * @param {import("../types.js").Vehicle | null} vehicle
 * @param {import("../types.js").FuelLog[]} [fuelLogs=[]]
 * @param {import("../types.js").MaintenanceLog[]} [maintenanceLogs=[]]
 * @param {string} [todayIso]
 * @returns {string}
 */
export function getFallbackBaselineDate(
  vehicle,
  fuelLogs = [],
  maintenanceLogs = [],
  todayIso = getLocalTodayIso()
) {
  /** @type {string[]} */
  const candidates = [];

  const createdIso = extractIsoDate(vehicle?.created_at);
  if (createdIso) candidates.push(createdIso);

  for (const log of fuelLogs) {
    const d = extractIsoDate(log.logged_at);
    if (d) candidates.push(d);
  }

  for (const log of maintenanceLogs) {
    const d = extractIsoDate(log.logged_at);
    if (d) candidates.push(d);
  }

  if (!candidates.length) return extractIsoDate(todayIso) || getLocalTodayIso();
  candidates.sort((a, b) => a.localeCompare(b));
  return candidates[0];
}

/**
 * Evaluates distance and time wear percentages for each component rule,
 * sorting from highest peak wear to lowest.
 *
 * @param {{
 *   rules: import("../types.js").VehicleComponentRule[],
 *   maintenanceLogs: import("../types.js").MaintenanceLog[],
 *   runningOdo: number,
 *   initialOdo: number,
 *   fallbackBaseDate: string,
 *   todayIso?: string
 * }} params
 * @returns {import("../types.js").ComponentRuleEvaluation[]}
 */
export function evaluateComponentRules({
  rules,
  maintenanceLogs,
  runningOdo,
  initialOdo,
  fallbackBaseDate,
  todayIso = getLocalTodayIso()
}) {
  const todayStr = extractIsoDate(todayIso) || getLocalTodayIso();

  const sortedLogsDesc = [...maintenanceLogs].sort((a, b) => {
    const odoDiff = Number(b.odometer_km) - Number(a.odometer_km);
    if (odoDiff !== 0) return odoDiff;
    return String(b.logged_at || "").localeCompare(String(a.logged_at || ""));
  });

  const evaluated = rules.map((rule) => {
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
    const baseDate = extractIsoDate(matchedLog?.logged_at) || fallbackBaseDate;

    // 1. Distance (KM) Calculation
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

    // 2. Time (default_max_months) Calculation
    const hasTimeIndicator = maxMonths > 0 && Boolean(extractIsoDate(baseDate));
    let timeWearPct = -1;
    let targetDate = "";
    let elapsedDays = 0;
    let remainingDays = 0;

    if (hasTimeIndicator) {
      targetDate = addMonthsToIsoDate(baseDate, maxMonths);
      const totalSpanDays = Math.max(1, diffCalendarDaysIso(baseDate, targetDate));
      elapsedDays = Math.max(0, diffCalendarDaysIso(baseDate, todayStr));
      remainingDays = diffCalendarDaysIso(todayStr, targetDate);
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

  evaluated.sort((a, b) => {
    const peakDiff = b.peakWearPct - a.peakWearPct;
    if (Math.abs(peakDiff) > 0.001) return peakDiff;

    const secondaryDiff = b.secondaryWearPct - a.secondaryWearPct;
    if (Math.abs(secondaryDiff) > 0.001) return secondaryDiff;

    return a.rule.category_name.localeCompare(b.rule.category_name, "id");
  });

  return evaluated;
}
