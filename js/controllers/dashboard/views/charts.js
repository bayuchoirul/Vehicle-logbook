import { formatDateID } from "../../../utils/date.js";
import { escapeHtml, qs } from "../../../utils/dom.js";
import {
  formatIDR,
  formatLiters,
  formatNumber,
  summarizeFuelBrandBreakdown
} from "../../../utils/metrics.js";

/**
 * Spend chart, efficiency trend and fuel brand mix.
 *
 * @module controllers/dashboard/views/charts
 */

/**
 * @param {import("../../../types.js").MonthlySpendBucket[]} buckets
 */
export function renderMonthlyChart(buckets) {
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
            <div class="bg-sky-500 transition-all" style="width: ${fuelPct}%" title="BBM: ${escapeHtml(
              formatIDR(b.fuel)
            )}"></div>
            <div class="bg-amber-500 transition-all" style="width: ${maintPct}%" title="Servis: ${escapeHtml(
              formatIDR(b.maintenance)
            )}"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

/**
 * @param {import("../../../types.js").Vehicle | null} vehicle
 * @param {import("../../../types.js").VehicleTelemetrySummary} telemetry
 */
export function renderEfficiencyTrend(vehicle, telemetry) {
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
              <span class="text-slate-400">(${formatNumber(pt.distance_km, 0)} km / ${formatLiters(
                pt.liters_used
              )})</span>
            </span>
            <span class="shrink-0 font-bold tabular-nums ${
              isBest ? "text-emerald-700" : "text-slate-900"
            }">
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

/**
 * @param {import("../../../types.js").FuelLog[]} fuelLogs
 */
export function renderFuelBrandBreakdown(fuelLogs) {
  const container = qs("#fuel-brand-breakdown");
  if (!container) return;

  const rows = summarizeFuelBrandBreakdown(fuelLogs);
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
            ${row.fillCount}x isi • ${formatLiters(row.totalLiters)} • Rata-rata ${escapeHtml(
              formatIDR(row.avgPricePerLiter)
            )}/L
          </p>
        </div>
        <p class="shrink-0 text-sm font-bold text-slate-900 tabular-nums">${escapeHtml(
          formatIDR(row.totalCost)
        )}</p>
      </div>
    `
    )
    .join("");
}
