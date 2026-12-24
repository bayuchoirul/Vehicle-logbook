import { getLocalTodayIso } from "../../utils/date.js";
import { getVehicleMotorType } from "../../utils/component-rules.js";
import { escapeHtml, qs } from "../../utils/dom.js";
import {
  formatIDR,
  formatLiters,
  formatNumber,
  summarizeMonthlySpend,
  summarizeServiceReminders,
  summarizeVehicleTelemetry
} from "../../utils/metrics.js";
import { summarizeRuleServiceReminders } from "../../utils/service-reminders.js";
import { renderRecentActivity } from "./views/activity.js";
import {
  renderEfficiencyTrend,
  renderFuelBrandBreakdown,
  renderMonthlyChart
} from "./views/charts.js";
import { renderOperationalCostBreakdown } from "./views/operational-cost.js";
import { legacyServiceRows, renderMaintenanceForecast, renderServiceReminders } from "./views/reminders.js";
import { renderTrips } from "./views/trips.js";

/**
 * Dashboard composition root. Section renderers live in `./views/` and are
 * re-exported here so callers keep a single import path.
 *
 * @module controllers/dashboard/renderers
 */

export { renderFuelSelectOptions, renderMaintCategoryOptions, updateMaintIntervalHint } from "./views/form-options.js";
export { renderOperationalCostBreakdown } from "./views/operational-cost.js";
export {
  legacyServiceRows,
  renderMaintenanceForecast,
  renderServiceReminders
} from "./views/reminders.js";
export {
  renderEfficiencyTrend,
  renderFuelBrandBreakdown,
  renderMonthlyChart
} from "./views/charts.js";
export { renderRecentActivity } from "./views/activity.js";
export { renderTrips, bindTripTabs } from "./views/trips.js";

const IDLE_DAYS_NOTICE_THRESHOLD = 14;

/**
 * Renders the active-vehicle header that sits above the card grid.
 *
 * @param {import("../../types.js").Vehicle | null} vehicle
 * @param {import("../../types.js").VehicleTelemetrySummary} telemetry
 */
function renderVehicleSummaryHeader(vehicle, telemetry) {
  const nameEl = qs("#summary-vehicle-name");
  const metaEl = qs("#summary-vehicle-meta");
  const odoEl = qs("#summary-odometer");
  const avgEl = qs("#summary-avg-kmpl");

  if (nameEl) nameEl.textContent = vehicle?.name || "Belum ada kendaraan aktif";

  if (odoEl) odoEl.textContent = `${formatNumber(telemetry.currentOdometer, 0)} km`;

  if (avgEl) {
    avgEl.textContent =
      telemetry.avgKmPerLiter !== null
        ? `${formatNumber(telemetry.avgKmPerLiter, 2)} km/L`
        : "— km/L";
  }

  if (!metaEl) return;

  if (!vehicle) {
    metaEl.innerHTML = "";
    return;
  }

  const motorType = getVehicleMotorType(vehicle);
  const chips = [
    motorType === "bebek" ? "Bebek" : "Matic",
    vehicle.plate_number || "",
    vehicle.fuel_type || "",
    `Tangki ${formatLiters(vehicle.tank_capacity_liters ?? 3.7)}`
  ].filter(Boolean);

  metaEl.innerHTML = chips
    .map(
      (chip) =>
        `<span class="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">${escapeHtml(
          chip
        )}</span>`
    )
    .join("");
}

/**
 * Renders the top KPI cards and all analytics sections.
 *
 * @param {{
 *   vehicle: import("../../types.js").Vehicle | null,
 *   fuelLogs: import("../../types.js").FuelLog[],
 *   maintenanceLogs: import("../../types.js").MaintenanceLog[],
 *   isAdmin: boolean,
 *   componentRules?: import("../../types.js").VehicleComponentRule[],
 *   trips?: import("../../types.js").Trip[]
 * }} params
 * @returns {{ telemetry: import("../../types.js").VehicleTelemetrySummary }}
 */
export function renderDashboardView({
  vehicle,
  fuelLogs,
  maintenanceLogs,
  isAdmin,
  componentRules = [],
  trips = []
}) {
  const telemetry = summarizeVehicleTelemetry(
    vehicle,
    fuelLogs,
    maintenanceLogs,
    getLocalTodayIso()
  );

  renderVehicleSummaryHeader(vehicle, telemetry);

  const elOdo = qs("#kpi-odometer");
  const elDist = qs("#kpi-distance");
  const elAvgKmpl = qs("#kpi-avg-kmpl");
  const elLastKmpl = qs("#kpi-last-kmpl");
  const elFuelTotal = qs("#kpi-fuel-total");
  const elFuelMeta = qs("#kpi-fuel-meta");
  const elMaintTotal = qs("#kpi-maint-total");
  const elMaintMeta = qs("#kpi-maint-meta");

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

  if (elFuelTotal) elFuelTotal.textContent = formatIDR(telemetry.totalFuelCost);
  if (elFuelMeta) {
    const fuelPerKmText =
      telemetry.fuelCostPerKm !== null ? `${formatIDR(telemetry.fuelCostPerKm)} / km` : "Rp — / km";
    elFuelMeta.textContent = `${formatLiters(telemetry.totalFuelLiters)} • ${fuelPerKmText}`;
  }

  if (elMaintTotal) elMaintTotal.textContent = formatIDR(telemetry.totalMaintenanceCost);
  if (elMaintMeta) {
    elMaintMeta.textContent =
      telemetry.maintCostPerKm !== null
        ? `${formatIDR(telemetry.maintCostPerKm)} / km`
        : "Rp — / km";
  }

  const serviceRows = componentRules.length
    ? summarizeRuleServiceReminders({
        rules: componentRules,
        maintenanceLogs,
        fuelLogs,
        vehicle,
        runningOdo: telemetry.currentOdometer,
        initialOdo: Number(vehicle?.initial_odometer_km ?? 0),
        todayIso: getLocalTodayIso()
      })
    : legacyServiceRows(summarizeServiceReminders(maintenanceLogs, telemetry.currentOdometer));

  renderServiceReminders(vehicle, maintenanceLogs, serviceRows, isAdmin);
  renderMaintenanceForecast({
    vehicle,
    fuelLogs,
    maintenanceLogs,
    serviceRows,
    telemetry
  });
  renderMonthlyChart(summarizeMonthlySpend(fuelLogs, maintenanceLogs, 6));
  renderEfficiencyTrend(vehicle, telemetry);
  renderOperationalCostBreakdown(telemetry);
  renderFuelBrandBreakdown(fuelLogs);
  renderRecentActivity(fuelLogs, maintenanceLogs);
  renderTrips({ trips, fuelLogs, telemetry });

  return { telemetry };
}
